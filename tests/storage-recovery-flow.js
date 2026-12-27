import { openSettings } from './settings-navigation.js';
import { testDevice } from './test-device.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { genericCableStation } from '../app/cable-catalog.js';
import { version } from '../app/model.js';
import { fixture } from './fixture.js';
import { pack } from '../app/archive.js';

const lost = 'Connection to Indexed Database server lost. Refresh the page to try again';
const noOpen = /无法打开本机资料/;
const noSave = /保存失败/;
const stockError = /操作失败/;

async function installFaults(page) {
  await page.evaluate((lostMessage) => {
    const fault = window.__repfolioRecoveryTest = {
      mode: 'none', opens: 0, transactions: 0, frames: [],
    };
    const open = indexedDB.open;
    Object.getPrototypeOf(indexedDB).open = function (...args) {
      if (args[0] !== 'repfolio' || fault.mode === 'none') return Reflect.apply(open, this, args);
      fault.opens++;
      if (!['recover', 'denied', 'frame-abort', 'frame-timeout', 'no-upgrade', 'other-open'].includes(fault.mode)) {
        return Reflect.apply(open, this, args);
      }
      const req = { error: new DOMException(fault.mode === 'other-open' ? 'Unrelated failure: ' + lostMessage : lostMessage, 'UnknownError') };
      queueMicrotask(() => req.onerror?.());
      return req;
    };
    function instrumentTransaction(proto, isFrame) {
      const original = proto.transaction;
      proto.transaction = function (...args) {
        if (args[1] !== 'readwrite' || fault.mode === 'none') return Reflect.apply(original, this, args);
        fault.transactions++;
        if (fault.mode === 'tx-throw') throw new DOMException(lostMessage, 'UnknownError');
        const tx = Reflect.apply(original, this, args);
        if (fault.mode === 'tx-abort' || (isFrame && fault.mode === 'frame-abort')) {
          queueMicrotask(() => tx.abort());
        }
        if (fault.mode === 'ambiguous') {
          // Simulate lost commit acknowledgement: bytes commit, but only the
          // app's failure callback runs. A blind write would be a replay.
          Object.defineProperty(tx, 'oncomplete', { configurable: true, writable: true });
          tx.addEventListener('complete', () => tx.onabort?.({ target: tx }), { once: true });
        }
        return tx;
      };
    }
    instrumentTransaction(IDBDatabase.prototype, false);
    const insert = Element.prototype.append;
    Element.prototype.append = function (...nodes) {
      Reflect.apply(insert, this, nodes);
      for (const frame of nodes.filter((node) => node instanceof HTMLIFrameElement)) {
        const win = frame.contentWindow;
        fault.frames.push({
          hidden: frame.hidden && frame.inert && frame.getClientRects().length === 0,
          unfocused: document.activeElement !== frame,
          inherited: win.origin === window.origin,
          offlineBlank: win.location.href === 'about:blank',
        });
        if (fault.mode === 'denied') {
          win.IDBFactory.prototype.open = () => { throw new DOMException('Local mode denied', 'SecurityError'); };
        } else if (fault.mode === 'frame-timeout') {
          win.IDBFactory.prototype.open = () => ({});
        }
        instrumentTransaction(win.IDBDatabase.prototype, true);
      }
    };
  }, lost);
}
async function breakPrimaryOnReload(page) {
  await page.addInitScript((lostMessage) => {
    if (window !== window.top) return;
    IDBFactory.prototype.open = () => {
      const req = { error: new DOMException(lostMessage, 'UnknownError') };
      queueMicrotask(() => req.onerror?.());
      return req;
    };
  }, lost);
  await page.reload();
}
async function mode(page, modeName) {
  await page.evaluate((value) => Object.assign(window.__repfolioRecoveryTest,
    { mode: value, opens: 0, transactions: 0, frames: [] }), modeName);
}
async function expectAttempts(page, opens, transactions, frames) {
  assert.deepEqual(await page.evaluate(() => {
    const { opens, transactions, frames } = window.__repfolioRecoveryTest;
    return { opens, transactions, frames, activeFrames: document.querySelectorAll('iframe').length };
  }), {
    opens, transactions, activeFrames: 0,
    frames: Array.from({ length: frames }, () =>
      ({ hidden: true, unfocused: true, inherited: true, offlineBlank: true })),
  });
}
async function digestMedia(snapshot) {
  return Promise.all([...snapshot.media].sort(([a], [b]) => a.localeCompare(b)).map(async ([key, blob]) =>
    [key, blob.type, createHash('sha256').update(Buffer.from(await blob.arrayBuffer())).digest('hex')]));
}
export async function storageRecoveryFlow({ browser, options, open, openBackup, exportBackup, pick, saved, disconnect, connect }) {
  const context = await testDevice(browser, { ...options, viewport: { width: 320, height: 568 } });
  const page = await open(context);
  const click = (p, title) => p.getByRole('button', { name: title, exact: true }).last().click();
  const rows = () => page.locator('#rows .row');
  const editor = () => page.getByRole('dialog', { name: '新建器械', exact: true });
  const input = (label) => editor().getByLabel(label, { exact: true }).filter({ visible: true });
  const pressSave = () => click(editor(), '保存');
  async function draft(name) {
    await page.locator('#library-view:not([hidden]) #add').click();
    await page.locator('dialog[open] .create-type').filter({ hasText: /^器械$/ }).tap();
    await input('器械名称').fill(name);
    await input('主力部位').selectOption('chest');
  }
  async function stillDraft(name, error) {
    await editor().getByText(error).waitFor();
    assert.equal(await input('器械名称').inputValue(), name);
    assert.equal(await input('主力部位').inputValue(), 'chest');
    assert.equal(await editor().getByRole('button', {name:'保存',exact:true}).isEnabled(), true);
  }
  try {
    await openBackup(page);
    await pick(page, Buffer.from(await (await pack(fixture())).arrayBuffer()));
    await click(page, '确认导入');
    await saved(page);
    const prior = (await exportBackup(page)).snapshot;
    await disconnect(context);
    await installFaults(page);
    await mode(page, 'recover');
    await draft('恢复控制器械');
    const photo = await readFile('dist/icon-192.png');
    await editor().locator('input[name=equipmentPhoto]:visible').setInputFiles({
      name: 'recovery-test.png', mimeType: 'image/png', buffer: photo,
    });
    await editor().locator('.equipment-photo-panel .preview img').waitFor();
    await pressSave();
    await saved(page);
    await expectAttempts(page, 1, 1, 1);
    assert.equal(await rows().getByText('恢复控制器械', { exact: true }).count(), 1);
    const afterRecovery=(await exportBackup(page)).snapshot;
    const withoutExtra=structuredClone(afterRecovery.data);
    const extra=withoutExtra.equipment.find((e) => e.name === '恢复控制器械');
    withoutExtra.equipment=withoutExtra.equipment.filter((e) => e.id !== extra.id);
    withoutExtra.actions=withoutExtra.actions.filter((a) => a.equipment_id !== extra.id);
    assert.deepEqual(withoutExtra, prior.data);
    const priorMedia=new Map(afterRecovery.media);
    assert.deepEqual(Buffer.from(await priorMedia.get(extra.image).arrayBuffer()), photo);
    priorMedia.delete(extra.image);
    assert.deepEqual(await digestMedia({media:priorMedia}), await digestMedia(prior));

    for (const [which, error, frames, transactions] of [
      ['denied', noOpen, 1, 0],
      ['frame-timeout', noOpen, 1, 0],
      ['other-open', noOpen, 0, 0],
      ['tx-throw', stockError, 0, 1],
      ['tx-abort', noSave, 0, 1],
      ['frame-abort', noSave, 1, 1],
    ]) {
      await mode(page, which);
      await draft('失败不写入');
      await pressSave();
      await stillDraft('失败不写入', error);
      await expectAttempts(page, 1, transactions, frames);
      await click(editor(), '取消');
      await saved(page);
      assert.equal(await rows().getByText('失败不写入', { exact: true }).count(), 0);
    }

    await mode(page, 'ambiguous');
    await draft('未知确认不重复');
    await pressSave();
    await stillDraft('未知确认不重复', noSave);
    await expectAttempts(page, 1, 1, 0);
    // Explicit reattempt with the still-stale revision must never duplicate.
    await mode(page, 'recover');
    await pressSave();
    await stillDraft('未知确认不重复', /资料已在其他窗口更新/);
    await expectAttempts(page, 1, 1, 1);
    await click(editor(), '取消');
    await saved(page);
    await breakPrimaryOnReload(page);
    await click(page.locator('nav'), '动作');
    await page.waitForSelector('#search:enabled');
    assert.equal(await page.locator('iframe').count(), 0);
    assert.equal(await rows().getByText('未知确认不重复', { exact: true }).count(), 1);
    assert.equal(await rows().getByText('恢复控制器械', { exact: true }).count(), 1);
    assert.equal(await rows().getByText('失败不写入', { exact: true }).count(), 0);
    assert.deepEqual(await digestMedia((await exportBackup(page)).snapshot), await digestMedia(afterRecovery));

    // A real in-app wipe creates a durable empty current record. Unlike a
    // blank schema following storage loss, it must recover and allow restore.
    await openSettings(page);
    await click(page,'抹掉全部数据');
    await click(page.getByRole('dialog',{name:'抹掉全部数据',exact:true}),'继续');
    await page.getByRole('dialog',{name:'确认抹掉全部数据'}).getByRole('textbox').fill('抹掉全部数据');
    await click(page.getByRole('dialog',{name:'确认抹掉全部数据',exact:true}),'抹掉全部数据');
    await saved(page);
    await page.reload();
    await click(page.locator('nav'), '动作');
    await page.waitForSelector('#search:enabled');
    assert.equal(await rows().count(),1);
    await rows().getByText(genericCableStation.name, { exact: true }).waitFor();
    await openBackup(page);
    assert.equal(await page.getByLabel('导入 ZIP',{exact:true}).isEnabled(),true);
    await pick(page, Buffer.from(await (await pack(fixture())).arrayBuffer()));
    await click(page,'确认导入');
    await saved(page);
    const restored=(await exportBackup(page)).snapshot;
    assert.deepEqual(restored.data,prior.data);
    assert.deepEqual(await digestMedia(restored),await digestMedia(prior));
  } finally {
    await connect(context);
    await context.close();
  }

  const cleanContext=await testDevice(browser, options);
  try {
    const clean=await open(cleanContext);
    // A freshly opened schema has no current marker. Ordinary first-run still
    // exposes import; recovery alone cannot decide it was genuinely empty.
    await openBackup(clean);
    assert.equal(await clean.getByLabel('导入 ZIP',{exact:true}).isEnabled(),true);
    await click(clean,'关闭');
    await click(clean.locator('nav'),'动作');
    await installFaults(clean);
    await mode(clean,'recover');
    await clean.locator('#add').click();
    await clean.locator('dialog[open] .create-type').filter({ hasText: /^器械$/ }).tap();
    const blank=clean.getByRole('dialog',{name:'新建器械',exact:true});
    await blank.getByLabel('器械名称',{exact:true}).filter({visible:true}).fill('空壳没有持久记录');
    await blank.getByLabel('主力部位',{exact:true}).selectOption('chest');
    await click(blank,'保存');
    await blank.getByText(noOpen).waitFor();
    assert.equal(await blank.getByLabel('器械名称',{exact:true}).filter({visible:true}).inputValue(),'空壳没有持久记录');
    await expectAttempts(clean,1,1,1);
    assert.equal(await clean.locator('#rows .row').count(),1);
    await click(blank,'取消');
    await saved(clean);
    await mode(clean,'none');
    await clean.evaluate(() => new Promise((resolve,reject) => {
      const req=indexedDB.deleteDatabase('repfolio');
      req.onsuccess=resolve;
      req.onerror=() => reject(req.error);
      req.onblocked=() => reject(new Error('Synthetic empty DB is unexpectedly blocked'));
    }));
    await mode(clean,'no-upgrade');
    await clean.locator('#library-view:not([hidden]) #add').click();
    await clean.locator('dialog[open] .create-type').filter({ hasText: /^器械$/ }).tap();
    const form=clean.getByRole('dialog',{name:'新建器械',exact:true});
    await form.getByLabel('器械名称',{exact:true}).filter({visible:true}).fill('不能创建替代库');
    await form.getByLabel('主力部位',{exact:true}).selectOption('chest');
    await click(form,'保存');
    await form.getByText(noOpen).waitFor();
    await expectAttempts(clean,1,0,1);
    await mode(clean,'none');
    assert.equal(await clean.evaluate(() => new Promise((resolve,reject) => {
      const req=indexedDB.open('repfolio');
      req.onupgradeneeded=(e) => {
        const version=e.oldVersion;
        req.transaction.abort();
        req.onerror=() => resolve(version);
      };
      req.onsuccess=() => { req.result.close(); resolve(-1); };
      req.onerror=() => reject(req.error);
    })),0,'the fallback must never create a second or replacement DB');
    await click(form,'取消');
    await saved(clean);
    // Create only the normal versioned schema once more, then force loss on
    // page startup. A recovered blank schema must not expose UI as first run.
    await clean.reload();
    await clean.locator('#records-view .workout-calendar').waitFor();
    await breakPrimaryOnReload(clean);
    await clean.getByText(/无法读取资料。/).waitFor();
    assert.equal(await clean.locator('#search').isEnabled(),false);
    assert.equal(await clean.locator('#open-plans').isEnabled(),false);
    assert.equal(await clean.locator('#inbox-open').isEnabled(),false);
    assert.equal(await clean.locator('#open-settings:enabled').count(),0);
    assert.equal(await clean.getByLabel('导入 ZIP',{exact:true}).count(),0);
    assert.equal(await clean.locator('iframe').count(),0);
  } finally {
    await cleanContext.close();
  }

  // A known older data version must be left intact until both confirmations.
  // Check in the actual client that a concurrent write invalidates the modal.
  const olderContext = await testDevice(browser, options);
  try {
    const older = await open(olderContext);
    const inspect = (revision, dataVersion = version - 1) => older.evaluate(
      ([next, oldVersion]) => new Promise((resolve, reject) => {
        const req = indexedDB.open('repfolio', 2);
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction(['state', 'media'], next === null ? 'readonly' : 'readwrite');
          const state = tx.objectStore('state'), media = tx.objectStore('media');
          if (next !== null) {
            state.put({ revision: next, data: { version: oldVersion, sentinel: 'old-data' } }, 'current');
            media.put({ bytes: new Uint8Array([9, 8, 7]).buffer, type: 'image/png' }, 'media/old.png');
          }
          const current = state.get('current'), photo = media.get('media/old.png');
          tx.oncomplete = () => { db.close(); resolve({ current: current.result, hasPhoto: !!photo.result }); };
          tx.onabort = () => { db.close(); reject(tx.error); };
        };
      }), [revision, dataVersion]);
    const initial = await inspect(4);
    await older.reload();
    await older.getByText(/新版 Repfolio 不能读取旧版资料/).waitFor();
    assert.deepEqual(await inspect(null), initial);
    const first = () => older.getByRole('dialog', { name:'抹掉旧版资料', exact:true });
    const second = () => older.getByRole('dialog', { name:'确认抹掉旧版资料', exact:true });
    await click(older, '抹掉旧版资料');
    await click(first(), '继续');
    await click(second(), '取消');
    assert.deepEqual(await inspect(null), initial);
    await click(first(), '继续');
    const concurrent = await inspect(5);
    assert.equal(await second().getByRole('button',{name:'抹掉旧版资料',exact:true}).isEnabled(),false);
    await second().getByRole('textbox').fill('抹掉旧版资料');
    await click(second(), '抹掉旧版资料');
    await second().getByText(/资料已在其他窗口更新/).waitFor();
    assert.deepEqual(await inspect(null), concurrent);
    await older.reload();
    await click(older, '抹掉旧版资料');
    await click(first(), '继续');
    assert.equal(await second().getByRole('button',{name:'抹掉旧版资料',exact:true}).isEnabled(),false);
    await second().getByRole('textbox').fill('抹掉旧版资料');
    await click(second(), '抹掉旧版资料');
    await older.locator('#records-view .workout-calendar').waitFor();
    assert.deepEqual(await inspect(null), {
      current: { revision: 6, data: { version, equipment: [], actions: [], gyms: [], gym_equipment: [] } },
      hasPhoto: false,
    });
    await openBackup(older);
    assert.equal(await older.getByLabel('导入 ZIP',{exact:true}).isEnabled(),true);
    const future = await inspect(7, version + 1);
    await older.reload();
    await older.getByText(/无法读取资料。/).waitFor();
    assert.equal(await older.getByRole('button', { name:'抹掉旧版资料', exact:true }).count(), 0);
    assert.deepEqual(await inspect(null), future);
  } finally {
    await olderContext.close();
  }
}
