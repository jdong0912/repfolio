import { empty, validate, references, check, version } from './model.js';
import { momentMime } from './moment-model.js';
import { deferOriginal, mediaBlob } from './photos.js';

const DB = 'repfolio';
const VERSION = 2;
const conflict = '资料已在其他窗口更新，请重新打开后再试';
const failed = '保存失败，请检查可用空间或浏览器存储权限';
const unavailable = '无法打开本机资料，请检查版本和存储权限';
const lost = 'Connection to Indexed Database server lost. Refresh the page to try again';
function connect(factory, allowUpgrade, timeout = 0) {
  return new Promise((resolve, reject) => {
    const req = factory.open(DB, VERSION);
    let abandoned = false;
    const deadline = timeout && setTimeout(() => fail(new Error(unavailable)), timeout);
    function fail(error) {
      abandoned = true;
      clearTimeout(deadline);
      reject(error);
    }
    req.onupgradeneeded = ({ oldVersion }) => {
      if (!allowUpgrade || abandoned) {
        req.transaction.abort();
        return;
      }
      // Keep old container stores untouched so reset remains an explicit choice.
      if (oldVersion === 0) req.result.createObjectStore('state');
      if (oldVersion < 2) req.result.createObjectStore('media');
    };
    req.onerror = () => fail(new Error(unavailable, { cause: req.error }));
    req.onblocked = () => fail(new Error('请先关闭其他 Repfolio 窗口再重试'));
    req.onsuccess = () => {
      clearTimeout(deadline);
      if (abandoned) {
        req.result.close();
        return;
      }
      req.result.onversionchange = () => req.result.close();
      resolve(req.result);
    };
  });
}

async function openExistingAfterConnectionLoss() {
  // A WebKit document can retain a stale IndexedDB connection after the
  // network process is replaced. An initial about:blank document inherits
  // this exact origin/storage partition without a network request or reload.
  const frame = document.createElement('iframe');
  frame.hidden = frame.inert = true;
  frame.tabIndex = -1;
  try {
    document.body.append(frame);
    const fresh = frame.contentWindow;
    if (!fresh || fresh.origin !== window.origin || fresh.origin === 'null') {
      throw new Error(unavailable);
    }
    // A stuck recovery open must not keep the editor locked indefinitely.
    // The deadline is cleared before any caller transaction can begin.
    const db = await connect(fresh.indexedDB, false, 3000);
    return { db, release: () => frame.remove() };
  } catch (error) {
    frame.remove();
    throw error?.constructor === Error ? error : new Error(unavailable, { cause: error });
  }
}

async function usingDatabase(operation, allowUpgrade = true) {
  let db;
  let release;
  try {
    db = await connect(indexedDB, allowUpgrade);
  } catch (error) {
    const cause = error?.cause ?? error;
    if (cause?.name !== 'UnknownError' || cause.message !== lost) {
      throw error;
    }
    ({ db, release } = await openExistingAfterConnectionLoss());
  }
  // Recovery is only around open(), never around validation, mutation,
  // revision checks, or a possibly committed transaction.
  try {
    return await operation(db, Boolean(release));
  } finally {
    try { db.close(); } finally { release?.(); }
  }
}

export class IncompatibleLocalData extends Error {
  constructor(revision, dataVersion) {
    super('本机资料为旧版格式');
    this.revision = revision;
    this.dataVersion = dataVersion;
  }
}

async function readSnapshot(allowUpgrade, deferOriginals = false) {
  const before = await usingDatabase((db, recovering) => new Promise((resolve, reject) => {
    // One transaction pins the catalog/records and all media payloads to one
    // committed revision, even when another tab writes or deletes in parallel.
    const tx = db.transaction(['state', 'media'], 'readonly');
    const current = tx.objectStore('state').get('current');
    const media = new Map();
    const originals = new Set();
    // This request completes before the cursor's first success. Every actual
    // media value is still read in this same transaction. The recovery frame
    // uses the established eager path, independent of its lifetime.
    if (deferOriginals && !recovering) current.onsuccess = () => {
      const moments = current.result?.data?.moments;
      if (Array.isArray(moments)) for (const group of moments) {
        if (Array.isArray(group?.items)) for (const item of group.items) {
          if (typeof item?.path === 'string' && item.path.startsWith('moments/')) originals.add(item.path);
        }
      }
    };
    tx.objectStore('media').openCursor().onsuccess = ({ target }) => {
      const cursor = target.result;
      if (!cursor) return;
      // ArrayBuffer data is detached from the on-disk record. A snapshot
      // survives a later delete in a different window and recovery-iframe teardown.
      const { bytes, type } = cursor.value;
      media.set(cursor.key, originals.has(cursor.key) && bytes instanceof ArrayBuffer &&
        typeof type === 'string' && type === momentMime(cursor.key)
        ? deferOriginal(bytes, type) : new Blob([bytes], {type}));
      cursor.continue();
    };
    tx.onabort = () => reject(new Error('无法读取本机资料，请重新打开'));
    tx.oncomplete = () => {
      try {
        if (recovering && current.result === undefined) throw new Error(unavailable);
        const record =
          current.result === undefined ? { revision: 0, data: empty() } : current.result;
        check(Number.isSafeInteger(record.revision) && record.revision >= 0);
        resolve({ ...record, media });
      } catch (e) {
        reject(e);
      }
    };
  }), allowUpgrade);
  const { data, media, revision } = before;
  if (Number.isInteger(data?.version) && data.version >= 1 && data.version < version)
    throw new IncompatibleLocalData(revision, data.version);
  validate(data, media);
  return before;
}

export const load = () => readSnapshot(true);
export const loadInitialSnapshot = () => readSnapshot(true, true);

// A capacity sheet only needs to know whether its already-loaded media map
// belongs to the latest commit. This probe must not read the media store or
// initialize a missing database. Failure is an unavailable estimate, never a
// reason to reset or alter the stored library.
export async function readCapacityRevision(){
  const db=await connect(indexedDB,false,2000);
  try {
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('state','readonly'), req=tx.objectStore('state').get('current');
      tx.onabort=()=>reject(new Error(unavailable));
      tx.oncomplete=()=>{
        try {
          const revision=req.result===undefined?0:req.result.revision;
          check(Number.isSafeInteger(revision)&&revision>=0);
          resolve(revision);
        }catch(e){reject(e);}
      };
    });
  }finally{db.close();}
}


export async function loadBackupSnapshot(minimumRevision) {
  // Backups may read, but must not initialize a vanished database. A fresh,
  // previously initialized empty library is valid; a rollback is not.
  const snapshot = await readSnapshot(false);
  check(snapshot.revision >= minimumRevision, '未读到此前已保存的资料。请重新打开后再试。');
  return snapshot;
}

// Analysis is intentionally independent of the media store, including its
// health. Read one committed state record, never initialize a missing DB.
export async function loadAnalysisSnapshot(minimumRevision) {
  return usingDatabase((db, recovering) => new Promise((resolve, reject) => {
    const tx = db.transaction('state', 'readonly');
    const req = tx.objectStore('state').get('current');
    tx.onabort = () => reject(new Error(unavailable));
    tx.oncomplete = () => {
      try {
        if (recovering && req.result === undefined) throw new Error(unavailable);
        const record = req.result === undefined ? {revision: 0, data: empty()} : req.result;
        check(Number.isSafeInteger(record.revision) && record.revision >= 0);
        check(record.revision >= minimumRevision, '未读到此前已保存的资料。请重新打开后再试。');
        check(record.data?.version === version, '本机资料版本不兼容，无法导出训练数据');
        resolve({revision: record.revision, data: record.data});
      } catch (error) { reject(error); }
    };
  }), false);
}

// The committed media record must own just the payload bytes, not a slice
// whose external File backing may disappear or cause the browser to clone the
// entire source ZIP once per member. Detach only one bounded member at a time.
export async function save(previous, next) {
  validate(next.data,next.media);
  const updates=[];
  for(const [key,file] of next.media) if(file!==previous.media.get(key)) updates.push([key,file]);
  const {media: inputMedia,...record}=next, media=new Map(inputMedia);
  return write(previous.revision,record,media,(state,assets,finish)=>{
    const tx=state.transaction;
    for(const key of previous.media.keys()) if(!media.has(key)) assets.delete(key);
    let at=0, aborted=false;
    tx.addEventListener('abort',()=>{aborted=true;},{once:true});
    const abort=()=>{aborted=true;try{tx.abort();}catch{/* Already inactive. */}};
    function guarded(fn){return ()=>{if(!aborted)try{fn();}catch{abort();}};}
    function advance(){
      if(at===updates.length){finish();return;}
      const [key,asset]=updates[at++], file=mediaBlob(asset);
      let bytes, error, ready=false;
      const deadline=Date.now()+60000; // bounded read per media payload
      // A request chain keeps the single native transaction alive while one
      // file is asynchronously detached. Never stage partial rows elsewhere,
      // yield between transactions, or publish state before all puts succeed.
      Promise.resolve().then(()=>file.arrayBuffer()).then(value=>{bytes=value;ready=true;},e=>{error=e;ready=true;});
      function poll(){
        if(!ready){if(Date.now()>=deadline){abort();return;}state.getKey('current').onsuccess=guarded(poll);return;}
        if(error || !bytes || bytes.byteLength!==file.size){abort();return;}
        // Preserve the established ArrayBuffer record format. Native IndexedDB
        // Blob handles can retain external file backing or become unreadable
        // after a row is deleted, frame torn down, or in private WebKit contexts.
        const durable=new Blob([bytes],{type:file.type});
        const request=assets.put({bytes,type:file.type},key);
        bytes=null;
        request.onsuccess=guarded(()=>{
          media.set(key,durable);
          advance();
        });
      }
      guarded(poll)();
    }
    guarded(advance)();
  },version);
}

function clearStores(state, assets, finish) {
  state.clear();
  assets.clear();
  finish();
}

export function erase(previous) {
  return write(previous.revision, { data: empty() }, new Map(), clearStores, version);
}

export function eraseIncompatible(error) {
  check(error instanceof IncompatibleLocalData && error.dataVersion >= 1 && error.dataVersion < version);
  return write(error.revision, { data: empty() }, new Map(), clearStores, error.dataVersion);
}

async function write(revision, record, media, writeStores, previousVersion) {
  check(Number.isSafeInteger(revision + 1));
  const next = { ...record, revision: revision + 1 };
  return usingDatabase((db, recovering) => new Promise((resolve, reject) => {
    const tx = db.transaction(['state', 'media'], 'readwrite');
    const state = tx.objectStore('state');
    const assets = tx.objectStore('media');
    let reason = failed;
    tx.onabort = () => reject(new Error(reason));
    tx.oncomplete = () => resolve({ ...next, media });
    state.get('current').onsuccess = ({ target }) => {
      // A reopened schema without its current record is not a recovered library.
      // An intentional wipe leaves its own revisioned empty current record.
      if (recovering && target.result === undefined) {
        reason = unavailable;
        tx.abort();
        return;
      }
      if ((target.result === undefined ? 0 : target.result.revision) !== revision ||
          (target.result !== undefined ? target.result.data?.version !== previousVersion : previousVersion !== version)) {
        reason = conflict;
        tx.abort();
        return;
      }
      writeStores(state, assets, () => state.put(next, 'current'));
    };
  }));
}

export function edit(previous, mutate) {
  const data = structuredClone(previous.data),
    media = new Map(previous.media);
  mutate(data, media);
  const used = references(data);
  for (const key of media.keys()) if (!used.has(key)) media.delete(key);
  return save(previous, { ...previous, data, media });
}
