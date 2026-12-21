import { frozenCatalog, catalogZIP } from './frozen-catalog.js';
import { testDevice } from './test-device.js';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { version } from '../app/model.js';

const frozen = new URL('./historical/', import.meta.url);
export async function cableFlow({ browser, options, base, open, openBackup, exportBackup, pick, saved,
  persistedCatalogVersion, disconnect, connect }) {
  const small = { ...options, viewport: { width: 320, height: 568 } };
  const context = await testDevice(browser, small);
  const old = JSON.parse(await readFile(new URL('production-bce4fe6.expected.json', frozen), 'utf8'));
  const fixture = await frozenCatalog(new URL('production-bce4fe6-backup.zip.b64', frozen));
  const btn = (target, name) => target.getByRole('button', { name, exact: true }).last();
  const tap = (target, name) => btn(target, name).tap();
  const mark = (p, name) => p.locator('#rows .row').filter({ hasText: name });
  const panel = (p) => p.locator('dialog[open]').last();
  const input = (p, name) => panel(p).getByLabel(name, { exact: true }).filter({ visible: true });
  const use = (p, name) => panel(p).locator('.equipment-use').filter({ hasText: name });
  const close = (p) => tap(panel(p), '关闭');
  const groups = ['高位下拉', '坐姿划船', '肩部', '胸部'];
  const expectGroups = async (p, count) => {
    const station = panel(p);
    await station.locator('.cable-directory').waitFor();
    const countInDom = await station.locator('.equipment-use').count();
    assert.equal(countInDom, count);
    assert.equal(await station.locator('.equipment-use:not([hidden])').count(), count);
    assert.deepEqual(await station.locator('.cable-group-title').allTextContents(), count === 15 ? groups : [...groups, '其他']);
    assert.equal(await station.getByText('默认', { exact: true }).count(), 0);
    assert.equal(await station.locator('details.cable-section, input[type=checkbox]').count(), 0);
    assert.equal(await station.locator('.cable-directory').evaluate((node) =>
      node.lastElementChild.textContent === '添加动作'), true);
  };
  const wipe = async (p) => {
    if (await p.locator('#open-more').isVisible()) await tap(p, '更多');
    await tap(p.locator('#more-view'), '抹掉全部数据');
    await tap(panel(p), '继续');
    await tap(panel(p), '抹掉全部数据');
    await saved(p);
    await tap(p, '动作库');
  };
  const restore = async (p, bytes) => {
    await openBackup(p);
    assert.equal(await input(p, '导入 ZIP').isEnabled(), true);
    await pick(p, bytes);
    await tap(panel(p), '确认导入');
    await saved(p);
  };
  const addType = async (p) => {
    await tap(p, '新建');
    await panel(p).locator('.create-type').filter({ hasText: /^Cable$/ }).tap();
    assert.equal(await panel(p).getByRole('radio', { name: 'Cable', exact: true }).isChecked(), true);
  };
  const create = async (p, { brand = '', name = 'Cable Station', photo = false } = {}) => {
    await addType(p);
    assert.equal(await input(p, '器械名称').inputValue(), 'Cable Station');
    assert.equal(await panel(p).locator('select:visible').count(), 0);
    await input(p, '器械名称').fill(name);
    if (brand) await input(p, '品牌').fill(brand);
    if (photo) {
      await input(p, '选择图片').setInputFiles('dist/icon-192.png');
      await panel(p).locator('.equipment-photo-panel img').waitFor();
    }
    await tap(panel(p), '保存');
    await saved(p);
  };
  const addShared = async (p, name) => {
    await tap(panel(p), '添加动作');
    assert.equal(await p.locator('dialog[open]').count(), 1);
    await input(p, '用法名称').fill(name);
    await input(p, '主力部位').selectOption('shoulders');
    await tap(panel(p), '加入目录');
    await panel(p).getByRole('heading', { name: name + ' 肩', exact: true }).waitFor();
  };
  const note = async (p, action, label, value) => {
    await tap(use(p, action), label);
    assert.equal(await p.locator('dialog[open]').count(), 1);
    await input(p, '动作备注').fill(value);
    await tap(use(p, action), '保存');
    await use(p, action).getByText(value, { exact: true }).waitFor();
  };
  try {
    let p = await open(context);
    await restore(p, await catalogZIP(fixture));
    assert.deepEqual((await exportBackup(p)).snapshot.data, fixture.data);
    await p.locator('#rows [data-equipment-id="e0"]').tap();
    assert.equal(await panel(p).locator('.cable-directory').count(), 0);
    assert.equal(await btn(panel(p), '＋ 添加用法').isVisible(), true);
    await close(p);

    await wipe(p);
    await restore(p, await catalogZIP({ ...fixture, manifest: { kind: 'seed' } }));
    assert.deepEqual((await exportBackup(p)).snapshot.data, fixture.data);
    await wipe(p);
    await create(p);
    await mark(p, 'Cable Station').tap();
    await expectGroups(p, 15);
    await addShared(p, '离线自建动作');
    await expectGroups(p, 16);
    await tap(panel(p), '删除器械');
    await tap(panel(p), '确认删除器械');
    await saved(p);
    await openBackup(p);
    assert.equal(await input(p, '导入 ZIP').isEnabled(), false);
    await close(p);
    await tap(p, '动作库');

    await create(p, { brand: 'A', photo: true });
    await addType(p);
    await input(p, '器械名称').fill('次设备');
    await panel(p).locator('.create-type').filter({ hasText: /^其他$/ }).tap();
    await input(p, '动作名称').fill('未保存徒手草稿');
    await panel(p).locator('.create-type').filter({ hasText: /^Cable$/ }).tap();
    assert.equal(await input(p, '器械名称').inputValue(), '次设备');
    await tap(panel(p), '保存');
    await saved(p);
    await mark(p, 'A Cable Station').tap();
    await expectGroups(p, 16);
    assert.equal(await panel(p).locator('.equipment-hero img').count(), 1);
    await note(p, '面拉', '添加备注', 'A 台肩部备注');
    await tap(use(p, '面拉'), '编辑备注');
    await input(p, '动作备注').fill('不应保存');
    await tap(use(p, '面拉'), '取消');
    assert.equal(await use(p, '面拉').getByText('A 台肩部备注', { exact: true }).count(), 1);
    await close(p);

    await mark(p, '次设备').tap();
    await expectGroups(p, 16);
    assert.equal(await use(p, '面拉').getByText('A 台肩部备注', { exact: true }).count(), 0);
    await note(p, '面拉', '添加备注', 'B 台独立备注');
    await close(p);
    await p.getByRole('button', { name: '部位', exact: true }).tap();
    await tap(panel(p), '肩');
    await p.locator('#search').fill('面拉');
    assert.equal(await p.locator('#rows .row').count(), 2);
    for (const row of await p.locator('#rows .row').all()) assert.equal(await row.locator('.sub').innerText(), '面拉');
    await p.locator('#search').fill('');
    await tap(p, '全部清除');

    await p.close();
    await disconnect(context);
    p = await open(context);
    await mark(p, 'A Cable Station').tap();
    await expectGroups(p, 16);
    assert.equal(await use(p, '面拉').getByText('A 台肩部备注', { exact: true }).count(), 1);
    await close(p);
    await connect(context);
    const { bytes, snapshot } = await exportBackup(p);
    assert.equal(snapshot.data.actions.length, 0);
    assert.equal(snapshot.data.equipment.length, 2);
    assert.equal(snapshot.data.equipment.every((row) => row.type === 'cable' && !Object.hasOwn(row, 'default_action_id')), true);
    assert.equal(snapshot.data.cable_definitions.length, 1);
    assert.equal(snapshot.data.cable_notes.length, 2);
    assert.equal(snapshot.media.size, 1);
    await wipe(p);
    await restore(p, bytes);
    assert.deepEqual((await exportBackup(p)).snapshot.data, snapshot.data);
    await mark(p, '次设备').tap();
    assert.equal(await use(p, '面拉').getByText('B 台独立备注', { exact: true }).count(), 1);
    assert.equal(await use(p, '面拉').getByText('A 台肩部备注', { exact: true }).count(), 0);
    await close(p);
  } finally {
    await connect(context);
    await context.close();
  }

  const installed = await testDevice(browser, small);
  try {
    const carrier = await installed.newPage();
    await carrier.goto(base + 'legacy');
    await carrier.evaluate(({ catalog, bytes }) => new Promise((resolve, reject) => {
      const request = indexedDB.open('repfolio', 2);
      request.onupgradeneeded = () => {
        const db = request.result;
        db.createObjectStore('state');
        db.createObjectStore('media');
      };
      request.onerror = reject;
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction(['state', 'media'], 'readwrite');
        tx.objectStore('state').put({ revision: 7, data: catalog }, 'current');
        tx.objectStore('media').put({
          type: 'image/png', bytes: Uint8Array.from(bytes).buffer,
        }, 'media/sample.png');
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = reject;
      };
    }), { catalog: old, bytes: [...await readFile('dist/icon-192.png')] });
    await carrier.close();
    const p = await open(installed);
    assert.equal(await persistedCatalogVersion(p), version);
    assert.deepEqual((await exportBackup(p)).snapshot.data, fixture.data);
    assert.equal(await persistedCatalogVersion(p), version);
    await p.locator('#rows [data-equipment-id="e0"]').tap();
    await tap(panel(p), '编辑器械');
    await input(p, '器械名称').fill('旧设备仍可编辑');
    await tap(panel(p), '保存');
    await panel(p).getByRole('heading', { name: 'A 旧设备仍可编辑', exact: true }).waitFor();
    assert.equal(await persistedCatalogVersion(p), version);
    await close(p);
    const { snapshot } = await exportBackup(p);
    assert.deepEqual(snapshot.data.actions, fixture.data.actions);
    assert.deepEqual(snapshot.data.gym_equipment, old.gym_equipment);
    assert.equal(snapshot.media.size, 1);
  } finally {
    await installed.close();
  }
}
