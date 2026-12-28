import { openSettings } from './settings-navigation.js';
import { frozenCatalog, catalogZIP } from './frozen-catalog.js';
import { testDevice } from './test-device.js';
import { unpack } from '../app/archive.js';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const frozen = new URL('./historical/', import.meta.url);
export async function cableFlow({ browser, options, base, open, openBackup, exportBackup, pick, saved,
  persistedCatalogVersion, disconnect, connect }) {
  const small = { ...options, viewport: { width: 320, height: 568 } };
  const context = await testDevice(browser, small);
  const fixture = await frozenCatalog(new URL('production-bce4fe6-backup.zip.b64', frozen));
  const btn = (target, name) => target.getByRole('button', { name, exact: true }).last();
  const tap = (target, name) => btn(target, name).tap();
  const mark = (p, name) => p.locator('#rows .row').filter({ hasText: name });
  const panel = (p) => p.locator('dialog[open]').last();
  const input = (p, name) => panel(p).getByLabel(name, { exact: true }).filter({ visible: true });
  const use = (p, name) => panel(p).locator('.equipment-use').filter({ hasText: name });
  const close = (p) => tap(panel(p), '关闭');
  const groups = ['胸', '肩', '背', '二头', '三头'];
  const defaultBackActions = [
    '正握宽距高位下拉', '反手窄距高位下拉', '对握窄距高位下拉', '对握宽距高位下拉',
    '窄距对握坐姿划船', '宽距对握坐姿划船', '窄距正握坐姿划船', '宽距正握坐姿划船', '单臂坐姿划船',
  ];
  const partSection = (p, part) => panel(p).locator('.cable-section').filter({
    has: p.getByRole('heading', { name: part, exact: true, level: 3 }),
  });
  const partActions = (p, part) => partSection(p, part).getByRole('heading', { level: 4 }).allTextContents();
  const expectGroups = async (p, count, extraGroups = []) => {
    const station = panel(p);
    await station.locator('.cable-directory').waitFor();
    const countInDom = await station.locator('.equipment-use').count();
    assert.equal(countInDom, count);
    assert.equal(await station.locator('.equipment-use:not([hidden])').count(), count);
    assert.deepEqual(await station.locator('.cable-group-title').allTextContents(), [...groups, ...extraGroups]);
    assert.equal(await station.locator('.use-context').count(), 0, 'ordinary action rows have no repeated part label');
    assert.deepEqual((await partActions(p, '背')).slice(0, 9), defaultBackActions);
    assert.equal(await station.locator('.cable-group-title').evaluateAll(nodes => nodes.every(n => n.tagName === 'H3')), true);
    assert.equal(await station.getByText('默认', { exact: true }).count(), 0);
    assert.equal(await station.locator('details.cable-section, input[type=checkbox]').count(), 0);
    assert.equal(await station.locator('.cable-directory').evaluate((node) =>
      node.lastElementChild.textContent === '添加动作'), true);
  };
  const wipe = async (p) => {
    await openSettings(p);
    await tap(p.locator('#settings-view'), '抹掉全部数据');
    await tap(panel(p), '继续');
    await panel(p).getByRole('textbox').fill('抹掉全部数据');
    await tap(panel(p), '抹掉全部数据');
    await saved(p);
    await tap(p.locator('nav'), '动作');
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
    await panel(p).locator('.create-type').filter({ hasText: /^绳索$/ }).tap();
    assert.equal(await panel(p).getByRole('radio', { name: '绳索', exact: true }).isChecked(), true);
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
  const addShared = async (p, name, part = 'shoulders') => {
    await tap(panel(p), '添加动作');
    assert.equal(await p.locator('dialog[open]').count(), 1);
    await input(p, '用法名称').fill(name);
    await input(p, '主力部位').selectOption(part);
    await tap(panel(p), '加入目录');
    await panel(p).getByRole('heading', { name, exact: true, level: 4 }).waitFor();
  };
  const note = async (p, action, value) => {
    await tap(use(p, action), '编辑动作');
    assert.equal(await p.locator('dialog[open]').count(), 1);
    await input(p, '通用备注').fill(value);
    await tap(use(p, action), '保存');
    await use(p, action).getByText(value, { exact: true }).waitFor();
  };
  try {
    let p = await open(context);
    const oldZip = Buffer.from(await readFile(new URL('catalog-v8-cable-overlap.zip.b64', frozen), 'utf8'), 'base64');
    const old = await unpack(new Blob([oldZip]), async () => {});
    const image = 'media/synthetic-cable.png';
    const originalBytes = new Uint8Array(await old.media.get(image).arrayBuffer());
    await restore(p, oldZip);
    assert.deepEqual((await exportBackup(p)).snapshot.data, old.data);
    await wipe(p);

    // Recreate exactly what an installed pre-promotion v8 app left on disk, not
    // a freshly imported new snapshot. Boot must not write (or migrate) it.
    await p.evaluate(({ data, image, bytes }) => new Promise((resolve, reject) => {
      const req = indexedDB.open('repfolio', 2);
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction(['state', 'media'], 'readwrite');
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => { db.close(); reject(tx.error); };
        tx.objectStore('state').put({ data, revision: 41 }, 'current');
        tx.objectStore('media').put({ bytes: Uint8Array.from(bytes).buffer, type: 'image/png' }, image);
      };
    }), { data: old.data, image, bytes: [...originalBytes] });
    await p.reload();
    await p.locator('#open-library').tap();
    await mark(p, '合成绳索 A').waitFor();
    const reopened = (await exportBackup(p)).snapshot;
    assert.deepEqual(reopened.data, old.data);
    assert.equal(await p.evaluate(() => new Promise((resolve, reject) => {
      const req = indexedDB.open('repfolio', 2);
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction('state');
        const row = tx.objectStore('state').get('current');
        tx.oncomplete = () => { db.close(); resolve(row.result.revision); };
        tx.onabort = () => { db.close(); reject(tx.error); };
      };
    })), 41);
    assert.deepEqual(new Uint8Array(await reopened.media.get(image).arrayBuffer()), originalBytes);
    const under = (page, group, heading) => panel(page).locator('.cable-section').filter({
      has: page.getByRole('heading', { name: group, exact: true }),
    }).locator('.equipment-use').filter({ has: page.getByRole('heading', { name: heading, exact: true }) });
    await mark(p, '合成绳索 A').tap();
    assert.equal(await under(p, '二头', 'Bayesian Curl').count(), 1);
    assert.equal(await under(p, '背', '合成旧冲突动作').count(), 1);
    assert.equal(await panel(p).getByRole('heading', { name: '直杆弯举', exact: true }).count(), 0);
    const oldUse = under(p, '三头', '臂屈伸 自建');
    const stockUse = under(p, '三头', '臂屈伸');
    assert.equal(await oldUse.getByText('合成旧同名备注', { exact: true }).count(), 1);
    assert.equal(await stockUse.getByText('合成旧同名备注', { exact: true }).count(), 0);
    await tap(oldUse, '查看臂屈伸（自建）的历史与备注');
    await panel(p).getByText('合成旧同名备注', { exact: true }).waitFor();
    assert((await panel(p).locator('.history-result').allTextContents()).some(text => /^21\s/.test(text)));
    await tap(panel(p), '返回');
    await tap(stockUse, '查看臂屈伸的历史与备注');
    await panel(p).getByText('还没有已完成的历史组。', { exact: true }).waitFor();
    await tap(panel(p), '返回');
    await tap(oldUse, '编辑动作');
    await input(p, '通用备注').fill('');
    await input(p, '本器械备注').fill('自建专用：4 格');
    assert.equal(await oldUse.locator('input[type=file]').count(), 0);
    await tap(oldUse, '保存');
    await oldUse.getByRole('button', { name: '编辑动作' }).waitFor();
    assert.equal(await oldUse.getByText('自建专用：4 格', {exact:true}).count(),1);
    assert.equal(await stockUse.getByText('自建专用：4 格', {exact:true}).count(),0);
    await close(p);
    const edited = (await exportBackup(p)).snapshot;
    assert.deepEqual(edited.data.cable_definitions, old.data.cable_definitions);
    assert.deepEqual(edited.data.workouts, old.data.workouts);
    assert.deepEqual(edited.data.cable_metadata.find(m=>m.definition_id==='synthetic-cable-triceps'),
      { definition_id:'synthetic-cable-triceps', notes:'', image });
    assert.deepEqual(new Uint8Array(await edited.media.get(image).arrayBuffer()), originalBytes);

    await tap(p, '训练');
    await tap(p, '新建训练');
    await tap(p, '自由力量训练');
    await tap(p, '添加动作');
    await input(p, '搜索品牌、器械或动作').fill('臂屈伸');
    await panel(p).locator('[data-picker-group="machine:synthetic-cable-a"]').tap();
    assert.equal(await panel(p).getByRole('checkbox', { name: '臂屈伸', exact: true }).count(), 1);
    assert.equal(await panel(p).getByRole('checkbox', { name: '臂屈伸 自建', exact: true }).count(), 1);
    assert.equal(await panel(p).getByRole('checkbox', { name: '过头臂屈伸', exact: true }).count(), 1);
    await panel(p).getByRole('checkbox', { name: '臂屈伸', exact: true }).check();
    await panel(p).getByRole('checkbox', { name: '臂屈伸 自建', exact: true }).check();
    await tap(panel(p), '添加 2 个动作');
    await saved(p);
    await tap(p, '返回训练记录');
    const selected = (await exportBackup(p)).snapshot.data.workouts.find((w) => w.name === '训练');
    assert.deepEqual(selected.actions.map((a) => [a.equipment_id, a.cable_definition_id, a.use]).sort(), [
      ['synthetic-cable-a', 'cable-custom-triceps-extension', '臂屈伸'],
      ['synthetic-cable-a', 'synthetic-cable-triceps', '臂屈伸'],
    ]);
    await wipe(p);
    const firstZip = Buffer.from(await readFile(new URL('catalog-v8-first.zip.b64', frozen), 'utf8'), 'base64');
    const first = JSON.parse(await readFile(new URL('catalog-v8-first.expected.json', frozen), 'utf8'));
    assert.equal(createHash('sha256').update(firstZip).digest('hex'), first.sha256);
    await restore(p, firstZip);
    const again = (await exportBackup(p)).snapshot;
    assert.deepEqual(again.data, first.data, 'independent frozen v8 full backup restores all fields and identities');
    assert.equal(createHash('sha256').update(Buffer.from(await again.media.get('media/sample.png').arrayBuffer())).digest('hex'), first.mediaSha256);
    await wipe(p);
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
    // The app's virtual station projects useful programs on an empty device without blocking restores.
    await mark(p, 'Generic Cable Station').tap();
    await expectGroups(p, 21);
    await tap(use(p,'面拉'),'编辑动作');
    assert.equal(await input(p,'本器械备注').count(),0);
    assert.equal(await input(p,'通用备注').count(),1);
    await tap(use(p,'面拉'),'取消');
    assert.equal(await btn(panel(p), '删除器械').count(), 0);
    assert.equal(await btn(panel(p), '编辑器械').count(), 0);
    await close(p);
    await openBackup(p);
    assert.equal(await input(p, '导入 ZIP').isEnabled(), true);
    await close(p);
    await tap(p.locator('nav'), '动作');
    await create(p);
    await p.locator('#rows .row').filter({has: p.getByText('Cable Station', {exact:true})}).tap();
    await expectGroups(p, 21);
    await addShared(p, '离线自建动作');
    await expectGroups(p, 22);
    await tap(panel(p), '删除器械');
    await tap(panel(p), '确认删除器械');
    await saved(p);
    await openBackup(p);
    assert.equal(await input(p, '导入 ZIP').isEnabled(), false);
    await close(p);
    await tap(p.locator('nav'), '动作');

    await create(p, { brand: 'A', photo: true });
    await addType(p);
    await input(p, '器械名称').fill('次设备');
    await panel(p).locator('.create-type').filter({ hasText: /^其他$/ }).tap();
    await input(p, '动作名称').fill('未保存徒手草稿');
    await panel(p).locator('.create-type').filter({ hasText: /^绳索$/ }).tap();
    assert.equal(await input(p, '器械名称').inputValue(), '次设备');
    await tap(panel(p), '保存');
    await saved(p);
    await mark(p, 'A Cable Station').tap();
    await expectGroups(p, 22);
    assert.equal(await panel(p).locator('.equipment-hero img').count(), 1);
    await note(p, '面拉', 'A 台肩部备注');
    await tap(use(p, '面拉'), '编辑动作');
    assert.equal(await input(p,'本器械备注').inputValue(),'');
    await input(p,'本器械备注').fill('旧草稿');
    await input(p, '通用备注').fill('不应保存');
    await tap(use(p, '面拉'), '取消');
    assert.equal(await use(p, '面拉').getByText('A 台肩部备注', { exact: true }).count(), 1);
    await tap(use(p,'面拉'),'编辑动作');
    assert.equal(await input(p,'本器械备注').inputValue(),'');
    await input(p,'本器械备注').fill('A：7 格');
    await tap(use(p,'面拉'),'保存');
    await use(p,'面拉').getByText('A：7 格',{exact:true}).waitFor();
    await addShared(p, '合成直臂下压', 'back');
    await addShared(p, '合成站姿转体', 'core');
    await expectGroups(p, 24, ['核心']);
    assert.deepEqual(await partActions(p, '背'), [...defaultBackActions, '合成直臂下压']);
    assert.deepEqual(await partActions(p, '核心'), ['合成站姿转体']);
    await close(p);

    await mark(p, '次设备').tap();
    await expectGroups(p, 24, ['核心']);
    assert.deepEqual(await partActions(p, '背'), [...defaultBackActions, '合成直臂下压']);
    assert.deepEqual(await partActions(p, '核心'), ['合成站姿转体']);
    if (process.env.REPFOLIO_CABLE_PART_SHOTS && browser.browserType().name() === 'chromium') {
      for (const width of [320,390]) {
        await p.setViewportSize({ width, height: 844 });
        await partSection(p, '胸').locator('.cable-group-title')
          .evaluate(heading => heading.scrollIntoView({ block:'start' }));
        await p.screenshot({path: process.env.REPFOLIO_CABLE_PART_SHOTS + '/repfolio-cable-parts-' + width + '.png'});
        if (width === 390) {
          await partSection(p, '核心').evaluate(section => section.scrollIntoView({ block:'end' }));
          await p.screenshot({path: process.env.REPFOLIO_CABLE_PART_SHOTS + '/repfolio-cable-parts-custom-390.png'});
        }
      }
      await p.setViewportSize(small.viewport);
    }
    assert.equal(await use(p, '面拉').getByText('A 台肩部备注', { exact: true }).count(), 1);
    await tap(use(p,'面拉'),'编辑动作');
    assert.equal(await input(p,'本器械备注').inputValue(),'','a second real, unbranded station is independent');
    await input(p,'本器械备注').fill('B：3 格');
    await input(p,'通用备注').fill('B 台更新的共享备注');
    await tap(use(p,'面拉'),'保存');
    await use(p,'面拉').getByText('B：3 格',{exact:true}).waitFor();
    await close(p);
    await p.getByRole('button', { name: '部位', exact: true }).tap();
    await tap(panel(p), '肩');
    await p.locator('#search').fill('面拉');
    assert.equal(await p.locator('#rows .row').count(), 3);
    for (const row of await p.locator('#rows .row').all()) assert.equal(await row.locator('.sub').innerText(), '面拉');
    await p.locator('#search').fill('');
    await tap(p, '全部清除');

    await p.close();
    await disconnect(context);
    p = await open(context);
    await mark(p, 'A Cable Station').tap();
    await expectGroups(p, 24, ['核心']);
    assert.equal(await use(p, '面拉').getByText('B 台更新的共享备注', { exact: true }).count(), 1);
    await close(p);
    await connect(context);
    const { bytes, snapshot } = await exportBackup(p);
    assert.deepEqual(snapshot.data.cable_station_notes.map(n=>n.notes),['A：7 格','B：3 格']);
    assert.equal(snapshot.data.actions.length, 0);
    assert.equal(snapshot.data.equipment.length, 2);
    assert.equal(snapshot.data.equipment.every((row) => row.type === 'cable' && !Object.hasOwn(row, 'default_action_id')), true);
    assert.equal(snapshot.data.cable_definitions.length, 3);
    assert.deepEqual(snapshot.data.cable_definitions.map(({name,part}) => [name,part]), [
      ['离线自建动作','shoulders'], ['合成直臂下压','back'], ['合成站姿转体','core'],
    ]);
    assert(snapshot.data.cable_definitions.every(def => !Object.hasOwn(def,'isPreset') && !Object.hasOwn(def,'group')));
    assert.equal(snapshot.data.cable_metadata.length, 1);
    assert.equal(snapshot.media.size, 1);
    await wipe(p);
    await restore(p, bytes);
    assert.deepEqual((await exportBackup(p)).snapshot.data, snapshot.data);
    await mark(p, '次设备').tap();
    await expectGroups(p, 24, ['核心']);
    assert.deepEqual(await partActions(p, '核心'), ['合成站姿转体']);
    console.log('Cable parts: stable order, shared custom creation and notes, legacy exact history, unchanged restore (' + browser.browserType().name() + ')');
    assert.equal(await use(p, '面拉').getByText('B 台更新的共享备注', { exact: true }).count(), 1);
    assert.equal(await use(p, '面拉').getByText('A 台肩部备注', { exact: true }).count(), 0);
    await tap(use(p,'面拉'),'编辑动作');
    await tap(use(p,'面拉'),'清空本器械备注');
    assert.equal(await input(p,'通用备注').inputValue(),'B 台更新的共享备注');
    await tap(use(p,'面拉'),'保存');
    await use(p,'面拉').getByRole('button',{name:'编辑动作'}).waitFor();
    await close(p);
  } finally {
    await connect(context);
    await context.close();
  }

}
