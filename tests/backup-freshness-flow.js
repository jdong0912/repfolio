import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pack, unpack } from '../app/archive.js';
import { createWorkout } from '../app/workout-model.js';
import { fixture } from './fixture.js';
import { testDevice } from './test-device.js';
import { selectWorkoutDate } from './workout-calendar-flow.js';

const button = (p, name) => p.getByRole('button', {name,exact:true}).last();
const frames = p => p.locator('dialog[open]');
const link = p => p.getByRole('link',{name:'保存备份文件',exact:true});
const input = (p,name) => frames(p).last().getByLabel(name,{exact:true});
function state(p) {
  return p.evaluate(async () => {
    const {data,revision,media} = await (await import('/storage.js')).load();
    return {data,revision,media:[...media.keys()].sort()};
  });
}
// Inspect rendered grouping rather than screenshots alone. Both the border
// and generated contents must belong to their owning action at every width.
async function assertBackupLayout(p, generation, shot) {
  const layout = await p.locator('dialog.backup-sheet[open]').evaluate(dialog => {
    const [full, analysis] = dialog.querySelectorAll('.backup-export-group');
    const imports = dialog.querySelector('.backup-import-group');
    const [fullButton, analysisButton] = [full, analysis].map(group=>group.querySelector('button'));
    const explanation = analysis.querySelector('.hint');
    const importField = imports.querySelector('.field');
    const box = node => node.getBoundingClientRect();
    const link = dialog.querySelector('.backup-result a[download]');
    return {
      borders:[full,analysis,fullButton,analysisButton].map(node=>getComputedStyle(node).borderBottomWidth),
      explanationGap:box(explanation).top-box(analysisButton).bottom,
      explanationInside:box(explanation).bottom<box(analysis).bottom,
      importFollows:box(importField).top-box(analysis).bottom,
      resultOwner:link ? (full.contains(link)?'zip':analysis.contains(link)?'json':'none') : null,
      explanationLinked:analysisButton.getAttribute('aria-describedby')===explanation.id,
      fits:dialog.scrollWidth<=dialog.clientWidth+1,
    };
  });
  assert.deepEqual(layout.borders,['1px','1px','0px','0px']);
  assert(layout.explanationGap>=0 && layout.explanationGap<=8);
  assert(layout.explanationInside && layout.importFollows>=10);
  assert.equal(layout.resultOwner,generation);
  assert(layout.explanationLinked && layout.fits);
  if (process.env.REPFOLIO_BACKUP_LAYOUT_SHOTS && shot)
    await p.screenshot({path:process.env.REPFOLIO_BACKUP_LAYOUT_SHOTS + '/' + shot + '.png'});
}

async function readDownload(p, generate = true) {
  if (generate) await button(p,'生成完整备份').tap();
  await link(p).waitFor();
  const download = p.waitForEvent('download');
  await link(p).click();
  const bytes = await readFile(await (await download).path());
  return {bytes, snapshot:await unpack(new Blob([bytes]), async () => {})};
}
async function assertExportMatches({snapshot},{data,media}) {
  assert.deepEqual(snapshot.data, data, 'ZIP must contain the committed state, not the exporting tab’s old memory');
  assert.deepEqual([...snapshot.media.keys()].sort(), media, 'all images come from that same revision');
}
async function restore(p, openBackup, pick, saved, bytes) {
  await openBackup(p);
  await pick(p, bytes);
  await button(p,'确认导入').tap();
  await saved(p);
}
function fixtureGymShape() {
  const bundle = fixture();
  bundle.data.gyms.push({id:'garden',name:'Garden Gym',city:'Shenzhen'});
  bundle.data.gyms[0].cover_image = 'media/gym.png';
  bundle.data.workouts = [
    {...createWorkout(new Date(100)),date:'2028-02-03',name:'Synthetic Strength',gym_id:'g',gym_name:'测试馆'},
    {...createWorkout(new Date(200)),date:'2028-02-04',name:'Synthetic Strength 2',gym_id:'garden',gym_name:'Garden Gym'},
  ];
  bundle.data.cardio = [{id:'synthetic-stairs',type:'stairs',date:'2028-02-03',created_at:100,duration_s:900,floors:40}];
  return bundle;
}
// Observe a real request's entry into the native IndexedDB scheduler. For
// ordered race tests only, overlapping read requests keep that transaction
// alive until the other page has queued its own overlapping transaction.
async function probeTransaction(p, mode, hold = false) {
  await p.evaluate(({mode,hold}) => {
    const prototype = IDBDatabase.prototype;
    const openTransaction = prototype.transaction;
    window.backupTestTransaction = { hold, seen:false };
    prototype.transaction = function (...args) {
      const tx = openTransaction.apply(this,args);
      if ((args[1] ?? 'readonly') === mode && Array.isArray(args[0]) &&
          args[0].includes('state') && args[0].includes('media')) {
        prototype.transaction = openTransaction;
        const probe = window.backupTestTransaction;
        probe.seen = true;
        probe.tx = tx;
        if (probe.hold) {
          const store = tx.objectStore('state');
          function tick() {
            if (probe.hold) store.get('current').onsuccess = tick;
          }
          tick();
        }
      }
      return tx;
    };
  },{mode,hold});
}
const expectTransaction = p => p.waitForFunction(() => window.backupTestTransaction?.seen);
async function endProbe(p, abort = false) {
  await p.evaluate(abort => {
    const probe = window.backupTestTransaction;
    if (!probe) return;
    probe.hold = false;
    if (abort) probe.tx?.abort();
  },abort);
}
const nextGeneration = p => button(p,'生成完整备份').tap();
const summary = p => p.getByText(/^本次备份：/);
const gym = (p,id='g') => p.locator('.gym-row[data-gym-id="' + id + '"]');

export async function backupFreshnessFlow({browser, options, open, openBackup, pick, saved}) {
  // One persistent browser profile with three genuinely distinct windows.
  const context = await testDevice(browser,options);
  let restored;
  try {
    const earlier = await open(context);
    const idle = await open(context);
    const writer = await open(context);
    await earlier.setViewportSize({width:440,height:956});
    await openBackup(earlier); // Open before anything is written in this origin.
    await assertBackupLayout(earlier,null,'440-initial');
    const seeded = fixtureGymShape();
    seeded.media.set('media/gym.png',new Blob([await readFile('dist/icon-512.png')],{type:'image/png'}));
    await restore(writer,openBackup,pick,saved,Buffer.from(await (await pack(seeded)).arrayBuffer()));
    const latest = await state(writer);
    assert.equal(latest.data.gyms.length,2);
    assert.equal(latest.data.workouts.length,2);
    assert.equal(latest.media.length,2);
    assert.equal((await state(earlier)).revision,latest.revision);
    await assertExportMatches(await readDownload(earlier),latest);
    await assertBackupLayout(earlier,'zip','440-complete');
    await idle.setViewportSize({width:320,height:740});
    await openBackup(idle); // Open after the write, but this tab booted stale.
    await assertExportMatches(await readDownload(idle),latest);
    await assertBackupLayout(idle,'zip','320-complete');
    await summary(idle).filter({hasText:'2 家健身房 · 3 次训练 · 2 张图片'}).waitFor();
    assert.equal((await state(earlier)).revision,latest.revision,'export never writes');

    // A stale tab must export current committed state only, not its in-memory
    // library. Instrument native IndexedDB during actual mobile UI export.
    await earlier.evaluate(() => {
      const real = IDBDatabase.prototype.transaction;
      window.analysisTransactions = [];
      IDBDatabase.prototype.transaction = function (...args) {
        window.analysisTransactions.push([args[0], args[1] ?? 'readonly']);
        return real.apply(this,args);
      };
      window.restoreAnalysisProbe = () => { IDBDatabase.prototype.transaction = real; };
    });
    await button(earlier,'导出训练数据').tap();
    const analysisLink = earlier.getByRole('link',{name:'保存训练数据文件',exact:true});
    await analysisLink.waitFor();
    await assertBackupLayout(earlier,'json','440-analysis');
    const analysisDownload = earlier.waitForEvent('download');
    await analysisLink.click();
    const analysisFile = await analysisDownload;
    assert(analysisFile.suggestedFilename().endsWith('.json'));
    const analysisBytes = await readFile(await analysisFile.path());
    const analysis = JSON.parse(analysisBytes);
    assert.equal(analysis.source.revision,latest.revision);
    assert.deepEqual(analysis.history.workouts.map(w=>w.id),latest.data.workouts.map(w=>w.id));
    assert.equal(analysis.history.cardio[0].floors,40);
    assert.equal(analysis.catalog.gyms.length,2);
    assert(!analysisBytes.toString().includes('media/'));
    const transactions = await earlier.evaluate(() => {
      window.restoreAnalysisProbe();
      return window.analysisTransactions;
    });
    assert(transactions.length > 0);
    assert(transactions.every(([stores,mode])=>stores==='state' && mode==='readonly'));
    assert.deepEqual(await state(writer),latest,'analysis export never writes');
    await assertExportMatches(await readDownload(earlier),latest);

    // While the same backup dialog remains open, replace a gym cover and
    // rename the gym using the actual editor in the writer tab.
    await writer.locator('#open-gyms').tap();
    await gym(writer).tap();
    await button(writer,'编辑健身房').tap();
    await input(writer,'健身房名称').fill('Synthetic new name');
    const replacement = await readFile('dist/apple-touch-icon.png');
    await input(writer,'封面照片（可选）').setInputFiles({
      name:'square-replacement.png', mimeType:'image/png', buffer:replacement,
    });
    await frames(writer).last().locator('.preview img').evaluate(node=>node.decode());

    await probeTransaction(writer,'readwrite',true);
    await button(writer,'保存').tap();
    await expectTransaction(writer);
    await probeTransaction(earlier,'readonly');
    await nextGeneration(earlier);
    // A subsequent pack cannot silently reuse the previously generated link
    // while this new read is intentionally queued behind a writer.
    await expectTransaction(earlier);
    assert.equal(await link(earlier).count(),0);
    await endProbe(writer);
    await saved(writer);
    const changed = await state(writer);
    const included = await readDownload(earlier,false);
    await assertExportMatches(included,changed);
    const cover = included.snapshot.data.gyms.find(({id})=>id==='g').cover_image;
    assert.notEqual(cover,'media/gym.png');
    assert.equal(included.snapshot.media.has('media/gym.png'),false);
    assert.deepEqual(Buffer.from(await included.snapshot.media.get(cover).arrayBuffer()),replacement);

    // In the opposite ordering, a deletion started after the read must not
    // remove that image or catalog row from an already-started snapshot.
    await gym(writer).tap();
    await button(writer,'删除健身房').tap();
    await probeTransaction(idle,'readonly',true);
    await nextGeneration(idle);
    await expectTransaction(idle);
    await probeTransaction(writer,'readwrite');
    await button(writer,'删除健身房').tap();
    await expectTransaction(writer);
    assert.equal(await link(idle).count(),0);
    await endProbe(idle);
    const beforeDeletion = await readDownload(idle,false);
    await assertExportMatches(beforeDeletion,changed);
    await saved(writer);
    const deleted = await state(writer);
    const afterDeletion = await readDownload(idle);
    await assertExportMatches(afterDeletion,deleted);
    assert.equal(afterDeletion.snapshot.data.gyms.some(({id})=>id==='g'),false);
    assert.equal(afterDeletion.snapshot.media.has(cover),false);

    // A newly failed read must never leave an old successful-looking link.
    await idle.evaluate(() => {
      const real = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function () {
        IDBFactory.prototype.open = real;
        const req = {error:new DOMException('synthetic export read failure', 'UnknownError')};
        queueMicrotask(() => req.onerror());
        return req;
      };
    });
    await nextGeneration(idle);
    await frames(idle).getByRole('alert').getByText('无法打开本机资料，请检查版本和存储权限',{exact:true}).waitFor();
    assert.equal(await link(idle).count(),0);
    assert.equal(await summary(idle).isVisible(),false);
    await assertBackupLayout(idle,null,'320-export-error');
    assert.equal((await state(writer)).revision,deleted.revision);
    await assertExportMatches(await readDownload(idle),deleted);

    // Earlier ZIPs remain internally consistent after later deletes, and the
    // normal restore path can rebuild every item and media file.
    restored = await testDevice(browser,options);
    const receiver = await open(restored);
    // The actual restore picker must reject analysis JSON even if renamed ZIP.
    await openBackup(receiver);
    await pick(receiver,analysisBytes);
    await frames(receiver).getByRole('alert').getByText(
      '备份无效、版本不兼容或图片损坏。未更改本机资料。',{exact:true}).waitFor();
    assert.equal((await state(receiver)).revision,0);
    await assertBackupLayout(receiver,null,'390-import-error');
    await pick(receiver,beforeDeletion.bytes);
    await button(receiver,'确认导入').tap();
    await saved(receiver);
    const rebuilt = await state(receiver);
    assert.deepEqual(rebuilt.data,changed.data);
    assert.deepEqual(rebuilt.media,changed.media);
    assert.deepEqual(Buffer.from(await beforeDeletion.snapshot.media.get(cover).arrayBuffer()),replacement);
    // A held/aborted real save through the workout editor may not be
    // presented as a complete backup, even if the durable previous revision
    // is readable. Once the user retries, export that committed edit.
    await writer.clock.setFixedTime(new Date('2028-02-03T12:00:00.000Z'));
    await writer.locator('#open-records').tap();
    await selectWorkoutDate(writer,'2028-02-03');
    await writer.getByRole('button',{name:/^Synthetic Strength，力量训练/}).tap();
    await probeTransaction(writer,'readwrite',true);
    await button(writer,'开始训练计时').tap();
    await expectTransaction(writer);
    await button(writer,'返回训练记录').tap();
    await openBackup(writer);
    await frames(writer).getByRole('heading',{name:'训练还未保存',exact:true}).waitFor();
    assert.equal(await link(writer).count(),0);
    await button(writer,'关闭').tap();
    await endProbe(writer,true);
    await writer.locator('#open-records').tap();
    await button(writer,'重试保存').waitFor();
    await openBackup(writer);
    await frames(writer).getByRole('heading',{name:'训练还未保存',exact:true}).waitFor();
    assert.equal(await link(writer).count(),0);
    await button(writer,'关闭').tap();
    await writer.locator('#open-records').tap();
    await button(writer,'重试保存').tap();
    await writer.waitForFunction(async () => {
      const {data} = await (await import('/storage.js')).load();
      return data.workouts.find(w=>w.name==='Synthetic Strength')?.running_since > 0;
    });
    const retried = await state(writer);
    assert(retried.data.workouts.find(w=>w.name==='Synthetic Strength').running_since > 0);
    await openBackup(writer);
    await assertExportMatches(await readDownload(writer),retried);

    // Simulate browser storage removal only in the disposable restored
    // profile. The stale open tab must not recreate an empty DB to export it.
    await openBackup(receiver);
    await readDownload(receiver);
    await receiver.evaluate(() => new Promise((resolve,reject) => {
      const req = indexedDB.open('repfolio',2);
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result, tx = db.transaction('media','readwrite');
        // Erase a referenced image directly in a disposable synthetic DB.
        tx.objectStore('media').delete('media/sample.png');
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => { db.close(); reject(tx.error); };
      };
    }));
    await button(receiver,'导出训练数据').tap();
    await receiver.getByRole('link',{name:'保存训练数据文件',exact:true}).waitFor();
    // Full ZIP still refuses to present the broken media collection.
    await nextGeneration(receiver);
    await frames(receiver).getByRole('alert').getByText('图片缺失或引用无效',{exact:true}).waitFor();
    assert.equal(await link(receiver).count(),0);
    await receiver.evaluate(() => new Promise((resolve,reject) => {
      const req = indexedDB.deleteDatabase('repfolio');
      req.onsuccess = resolve;
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('test storage unexpectedly still open'));
    }));
    await nextGeneration(receiver);
    await frames(receiver).getByRole('alert').getByText('无法打开本机资料，请检查版本和存储权限',{exact:true}).waitFor();
    assert.equal(await link(receiver).count(),0);
    assert.equal(await receiver.evaluate(async () =>
      (await indexedDB.databases()).some(db=>db.name==='repfolio')),false);
    await button(receiver,'导出训练数据').tap();
    await frames(receiver).getByRole('alert').getByText('无法打开本机资料，请检查版本和存储权限',{exact:true}).waitFor();
    assert.equal(await receiver.getByRole('link',{name:'保存训练数据文件',exact:true}).count(),0);
    console.log('Backup freshness: stale pages, read/write ordering, media, delete, read error, restore, pending/failed saves and missing DB passed (' +
      browser.browserType().name() + ')');
  } finally { await restored?.close(); await context.close(); }
}
