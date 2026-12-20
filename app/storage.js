import { empty, migrate, validate, references, check } from './model.js';

const DB = 'repfolio';
const VERSION = 2;
const conflict = '资料已在其他窗口更新，请重新打开后再试';
const failed = '保存失败，请检查可用空间或浏览器存储权限';
function connect() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, VERSION);
    req.onupgradeneeded = ({ oldVersion }) => {
      // v1 records are migrated on read. Never replace existing stores on upgrade.
      if (oldVersion === 0) req.result.createObjectStore('state');
      if (oldVersion < 2) req.result.createObjectStore('media');
    };
    req.onerror = () => reject(new Error('无法打开本机资料，请检查版本和存储权限'));
    req.onblocked = () => reject(new Error('请先关闭其他 Repfolio 窗口再重试'));
    req.onsuccess = () => {
      req.result.onversionchange = () => req.result.close();
      resolve(req.result);
    };
  });
}

export async function load() {
  const db = await connect();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['state', 'media']);
    const current = tx.objectStore('state').get('current');
    const media = new Map();
    tx.objectStore('media').openCursor().onsuccess = ({ target }) => {
      const cursor = target.result;
      if (!cursor) return;
      media.set(cursor.key, new Blob([cursor.value.bytes], { type: cursor.value.type }));
      cursor.continue();
    };
    tx.onabort = () => reject(new Error('无法读取本机资料，请重新打开'));
    tx.oncomplete = () => {
      try {
        const record =
          current.result === undefined ? { revision: 0, data: empty() } : current.result;
        const data = migrate(record.data);
        check(Number.isSafeInteger(record.revision) && record.revision >= 0);
        validate(data, media);
        resolve({ ...record, data, media });
      } catch (e) {
        reject(e);
      }
    };
    db.close();
  });
}

// Never await file reads mid-transaction. A revision check prevents lost writes across windows.
export async function save(previous, next) {
  validate(next.data, next.media);
  const updates = [];
  for (const [key, file] of next.media) {
    if (file !== previous.media.get(key)) {
      updates.push([key, { bytes: await file.arrayBuffer(), type: file.type }]);
    }
  }
  const { media, ...record } = next;
  return write(previous.revision, record, media, (state, assets) => {
    for (const key of previous.media.keys()) if (!media.has(key)) assets.delete(key);
    for (const [key, value] of updates) assets.put(value, key);
  });
}

export function erase(previous) {
  return write(previous.revision, { data: empty() }, new Map(), (state, assets) => {
    state.clear();
    assets.clear();
  });
}

async function write(revision, record, media, writeStores) {
  check(Number.isSafeInteger(revision + 1));
  const next = { ...record, revision: revision + 1 };
  const db = await connect();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['state', 'media'], 'readwrite');
    const state = tx.objectStore('state');
    const assets = tx.objectStore('media');
    let reason = failed;
    tx.onabort = () => reject(new Error(reason));
    tx.oncomplete = () => resolve({ ...next, media });
    state.get('current').onsuccess = ({ target }) => {
      if ((target.result === undefined ? 0 : target.result.revision) !== revision) {
        reason = conflict;
        tx.abort();
        return;
      }
      writeStores(state, assets);
      state.put(next, 'current');
    };
    db.close();
  });
}

export function edit(previous, mutate) {
  const data = structuredClone(previous.data),
    media = new Map(previous.media);
  mutate(data, media);
  const used = references(data);
  for (const key of media.keys()) if (!used.has(key)) media.delete(key);
  return save(previous, { ...previous, data, media });
}
