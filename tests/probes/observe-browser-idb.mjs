import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

// Probe branch only. Alter test observation, never app source, assets, or assertions.
const path = 'tests/browser.js';
let source = readFileSync(path, 'utf8');
function insert(marker, code) {
  assert.equal(source.split(marker).length, 2, 'expected one identical probe anchor');
  source = source.replace(marker, code + marker);
}
insert('let networkDown = false;', `const probeEvents = [];
const probeAt = performance.now();
function probe(label, extra) {
  if (probeEvents.length === 40) probeEvents.shift();
  probeEvents.push([Math.round(performance.now() - probeAt), label, extra ?? null]);
}
browser.on('disconnected', () => probe('source browser disconnected'));
`);
insert("  await p.goto(base);\n  await p.waitForSelector('body[data-offline=ready]');", `  p.on('crash', () => probe('open() page crashed'));
  await p.addInitScript(() => {
    const entries = [];
    Object.defineProperty(window, '__rafIdbFailures', { value: entries });
    const original = IDBFactory.prototype.open;
    const knownErrors = ['UnknownError', 'InvalidStateError', 'SecurityError', 'AbortError',
      'VersionError', 'QuotaExceededError', 'NotReadableError', 'NotAllowedError'];
    IDBFactory.prototype.open = function (...args) {
      const started = performance.now();
      const record = (error, kind) => {
        if (entries.length === 12) entries.shift();
        const message = error?.message || '';
        const category = /connection.+server.+lost|server.+disconnect/i.test(message) ? 'connection-lost'
          : /quota|space/i.test(message) ? 'quota-or-space'
          : /permission|denied|not allowed/i.test(message) ? 'access'
          : /internal|unknown/i.test(message) ? 'internal' : 'other';
        entries.push({
          ms: Math.round(performance.now() - started), error: error
            ? (knownErrors.includes(error.name) ? error.name : 'other') : null, kind, category,
        });
      };
      let request;
      try {
        request = Reflect.apply(original, this, args);
      } catch (error) {
        record(error, 'sync-throw');
        throw error;
      }
      request.addEventListener('error', () => record(request.error, 'request-error'), { once: true });
      request.addEventListener('blocked', () => record(null, 'blocked'), { once: true });
      return request;
    };
  });
`);
insert("  networkDown = false;\n  const peer = await open(context);", `  probe('prior offline lifecycle writes and backup checks complete');
`);
insert("  const fresh = await restoreBrowser.newContext(options);", `  probe('peer open; restore browser launched');
  restoreBrowser.on('disconnected', () => probe('restore browser disconnected'));
  p.on('close', () => probe('source page closed'));
  peer.on('close', () => probe('peer page closed'));
  peer.on('crash', () => probe('peer page crashed'));
`);
insert("  const clean = await open(fresh);\n  await openBackup(clean);\n  assert.equal(await input(clean, '导入 ZIP').isEnabled(), true);\n  await pick(clean, bytes.subarray(0, 125));", `  probe('independent restore context created');
`);
insert("  await disconnect(context);\n  await peer.close();", `  probe('independent restore/export completed; source disconnect requested');
`);
insert("  await observedBrowserStep(p, 'save additional machine after closing same-profile tab', async () => {", `  probe('source origin offline and peer.close resolved');
`);
insert("  } catch (error) {\n    const state = await page.evaluate(() => ({", `    // The source test remains the only assertion and error authority.
`);
insert("    console.error('Browser checkpoint:', step, JSON.stringify(state));", `    const idb = await page.evaluate(() => window.__rafIdbFailures).catch(() => null);
    console.error('Probe events:', JSON.stringify({ idb, events: probeEvents }));
`);
// Track last native page crash or disconnect even for failures before the inner checkpoint.
insert("} finally {\n  await browser.close();\n  server.close();", `} catch (error) {
  console.error('Probe uncaught milestone/events:', JSON.stringify(probeEvents));
  throw error;
`);
insert("  await p.locator('#rows').getByText('额外器械', { exact: true }).click();\n  assert.equal(await p.locator('dialog[open]').getByRole('button',{name:'备份与恢复',exact:true}).count(),0);", `  // Once the original checkpoint is already red, gather diagnostics only.
`);
const marker = "    await p.locator('#rows').getByText('额外器械', { exact: true }).waitFor();\\n  });\\n";
const exactMarker = marker.replaceAll('\\n', '\n');
assert.equal(source.split(exactMarker).length, 2, 'expected one recovery anchor');
source=source.replace(exactMarker,`    await p.locator('#rows').getByText('额外器械', { exact: true }).waitFor();
  }).catch(async (original) => {
    const idb=await p.evaluate(() => window.__rafIdbFailures).catch(() => []);
    if (!idb?.some((item) => item.category === 'connection-lost')) throw original;
    const editor=p.getByRole('dialog', {name:'新建器械',exact:true});
    const sameName=(await editor.getByLabel('器械名称',{exact:true}).inputValue().catch(() => null)) === '额外器械';
    const sameMuscle=(await editor.getByLabel('主力部位',{exact:true}).inputValue().catch(() => null)) === 'chest';
    const mode=process.env.PROBE_RECOVERY_MODE || 'reload';
    let worker='not-tested', restored=false, compare='not-reloaded', duplicates=null;
    if (mode === 'iframe') {
      try {
        const sampled=await p.evaluate(() => new Promise((resolve) => {
          const frame=document.createElement('iframe');
          frame.hidden=true;
          frame.inert=true;
          frame.setAttribute('title','Synthetic local database probe');
          function finish(text,data,media,hidden) {
            clearTimeout(watchdog);
            frame.remove();
            resolve({text,data,media,hidden});
          }
          const watchdog=setTimeout(()=>finish('unavailable'),5000);
          document.body.append(frame);
          const invisible=frame.getClientRects().length===0 && !frame.contains(document.activeElement);
          let req;
          try { req=frame.contentWindow.indexedDB.open('repfolio',2); }
          catch { finish('exception'); return; }
          req.onupgradeneeded=()=>{req.transaction.abort();finish('would-upgrade');};
          req.onerror=()=>finish(/connection.+server.+lost/i.test(req.error?.message||'')?'connection-lost':'open-error');
          req.onblocked=()=>finish('blocked');
          req.onsuccess=()=>{
            const db=req.result;
            try {
              const tx=db.transaction(['state','media']);
              const current=tx.objectStore('state').get('current');
              const media=[];
              tx.objectStore('media').openCursor().onsuccess=({target})=>{
                const cursor=target.result;
                if(!cursor)return;
                media.push([cursor.key,cursor.value.type,Array.from(new Uint8Array(cursor.value.bytes))]);
                cursor.continue();
              };
              tx.onabort=()=>{db.close();finish('read-abort');};
              tx.oncomplete=()=>{db.close();finish('read-complete',current.result?.data,media,invisible);};
            } catch { db.close();finish('read-failed'); }
          };
        }));
        worker=sampled.text;
        if (sampled.text === 'read-complete') {
          assert.deepEqual(sampled.data,cleared.snapshot.data);
          assert.equal(sampled.hidden,true);
          const expected=[];
          for (const [key,blob] of cleared.snapshot.media) {
            expected.push([key,blob.type,Array.from(new Uint8Array(await blob.arrayBuffer()))]);
          }
          assert.deepEqual(sampled.media.sort(),expected.sort());
          worker='same-db-data-and-asset-bytes; hidden';
        }
      } catch {
        worker='iframe-origin-or-data-check-failed';
      }
    }
    if (mode === 'worker') {
      worker=await p.evaluate(() => new Promise((resolve) => {
        // Same durable origin/DB. Do not write, create or upgrade any store.
        const source=[
          'try {',
          ' const req = indexedDB.open("repfolio", 2);',
          ' req.onupgradeneeded = () => { req.transaction.abort(); postMessage("would-upgrade"); };',
          ' req.onerror = () => postMessage(/connection.+server.+lost/i.test(req.error?.message||"") ? "connection-lost" : "open-error");',
          ' req.onblocked = () => postMessage("blocked");',
          ' req.onsuccess = () => {',
          '   const db=req.result; const tx=db.transaction("state"); const g=tx.objectStore("state").get("current");',
          '   tx.oncomplete=()=>{db.close();postMessage(g.result?.data?.equipment?.length ? "same-db-readable" : "no-record");};',
          '   tx.onabort=()=>{db.close();postMessage("read-abort");};',
          ' };',
          '} catch { postMessage("exception"); }',
        ].join(String.fromCharCode(10));
        const url=URL.createObjectURL(new Blob([source], {type:'text/javascript'}));
        let w;
        function done(message) {
          clearTimeout(watchdog);
          w?.terminate();
          URL.revokeObjectURL(url);
          resolve(message);
        }
        const watchdog=setTimeout(() => done('unavailable'), 5000);
        try { w=new Worker(url); } catch { done('worker-start-error'); return; }
        w.onmessage=({data})=>done(data);
        w.onerror=()=>done('worker-runtime-error');
      })).catch(() => 'worker-evaluation-error');
    }
    try {
      await p.reload();
      await p.waitForSelector('#search:enabled');
      restored=true;
      duplicates=await p.locator('#rows').getByText('额外器械',{exact:true}).count();
      const snapshot=(await exportBackup(p)).snapshot;
      const digests=async (value) => Promise.all([...value.media].sort(([a],[b])=>a.localeCompare(b)).map(
        async ([key, blob])=>[key,blob.type,createHash('sha256').update(Buffer.from(await blob.arrayBuffer())).digest('hex')]
      ));
      assert.deepEqual(snapshot.data,cleared.snapshot.data);
      assert.deepEqual(await digests(snapshot),await digests(cleared.snapshot));
      assert.equal(duplicates,0);
      compare='prior-data-and-asset-bytes-intact';
    } catch {
      compare=restored ? 'snapshot-did-not-match' : 'offline-reload-failed';
    }
    console.error('Probe no-write recovery:', JSON.stringify({sameName,sameMuscle,mode,worker,restored,compare,duplicates}));
    throw original;
  });
`);
writeFileSync(path, source);
