import assert from 'node:assert/strict';
import { pack } from '../app/archive.js';
import { testDevice } from './test-device.js';
import { freeWeightFixture } from './free-weight-fixture.js';

const names = ['fw-db', 'fw-bar', 'fw-ez', 'fw-land'];
const exact = (scope, name) => scope.getByRole('button', { name, exact: true }).last();
const label = (scope, name) => scope.getByLabel(name, { exact: true }).last();
const ids = (scope) => scope.locator('.row[data-equipment-id]').evaluateAll((rows) => rows.map((row) => row.dataset.equipmentId));
const row = (scope, id) => scope.locator('.row[data-equipment-id="' + id + '"]');
const group = (scope) => scope.getByRole('heading', { name: '自由重量', exact: true });
const library = (p) => p.locator('#rows');
const searchLibrary = (p) => p.locator('#search');
const dialog = (p) => p.locator('dialog[open]').last();

export async function freeWeightFlow({ browser, options, open, openBackup, exportBackup, pick, saved }) {
  const ctx = await testDevice(browser, { ...options, viewport: { width: 390, height: 844 } });
  const source = freeWeightFixture();
  let exported;
  try {
    const p = await open(ctx);
    await openBackup(p);
    await pick(p, Buffer.from(await (await pack(source)).arrayBuffer()));
    await exact(p, '确认导入').tap();
    await saved(p);
    if (await p.locator('#open-library').isVisible()) await exact(p, '动作库').tap();
    assert.deepEqual(await ids(library(p)), ['', 'e0', 'e1', ...names]);
    await group(library(p)).waitFor();
    await searchLibrary(p).fill('自由重量');
    assert.deepEqual(await ids(library(p)), names);
    if (process.env.REPFOLIO_FREE_WEIGHT_SCREENSHOTS) {
      await p.getByText('资料已导入', { exact: true }).waitFor({ state: 'hidden' });
      await searchLibrary(p).blur();
    }
    for (const width of [320, 390]) {
      await p.setViewportSize({ width, height: width === 320 ? 545 : 844 });
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), width);
      assert.equal(await group(library(p)).count(), 1);
      assert.equal(await group(library(p)).evaluate((heading) => heading.nextElementSibling.dataset.equipmentId), 'fw-db');
      if (process.env.REPFOLIO_FREE_WEIGHT_SCREENSHOTS)
        await p.screenshot({ path: process.env.REPFOLIO_FREE_WEIGHT_SCREENSHOTS + '/' + browser.browserType().name() + '-library-' + width + '.png' });
    }

    for (const [text, expected] of [
      ['哑铃', ['e0', 'fw-db']], ['杠铃', ['fw-bar']], ['EZ杆', ['fw-ez']], ['地雷杆', ['fw-land']],
    ]) {
      await searchLibrary(p).fill(text);
      assert.deepEqual(await ids(library(p)), expected);
      assert.equal(await group(library(p)).count(), 1);
    }
    await searchLibrary(p).fill('自由重量');
    const filters = p.locator('#filters');
    await exact(filters, '品牌').tap();
    assert.equal(await exact(dialog(p), '自由重量').count(), 0);
    await exact(dialog(p), 'B').tap();
    await exact(filters, '健身房').tap();
    await exact(dialog(p), '测试馆 · 北区').tap();
    await exact(filters, '部位').tap();
    await exact(dialog(p), '胸').tap();
    assert.equal(await p.getByRole('heading', { name: '没有匹配的动作', exact: true }).isVisible(), true);
    assert.equal(await group(library(p)).count(), 0);
    await exact(filters, '清除品牌').tap();
    assert.deepEqual(await ids(library(p)), ['fw-db']);
    assert.equal(await row(library(p), 'fw-db').getAttribute('data-action-ids'), 'fw-db-main');
    await row(library(p), 'fw-db').tap();
    await p.getByRole('heading', { name: /^双臂卧推/ }).waitFor();
    await p.getByRole('heading', { name: /^肘伸展/ }).waitFor();
    await dialog(p).locator('summary').tap();
    await dialog(p).getByText('归类 · 自由重量 · 哑铃', { exact: true }).waitFor();
    await exact(dialog(p), '关闭').tap();
    await saved(p);
    await p.locator('#summary button').tap();

    // Existing hardware can be grouped and ungrouped without changing its identity.
    await searchLibrary(p).fill('旧款哑铃训练器');
    assert.deepEqual(await ids(library(p)), ['e0']);
    assert.equal(await group(library(p)).count(), 0);
    await row(library(p), 'e0').tap();
    await exact(dialog(p), '编辑器械').tap();
    await label(dialog(p), '器械归类').selectOption('dumbbell');
    await exact(dialog(p), '保存').tap();
    await dialog(p).locator('.inline-equipment-editor').waitFor({ state: 'detached' });
    await exact(dialog(p), '关闭').tap();
    await saved(p);
    assert.deepEqual(await ids(library(p)), ['e0']);
    assert.equal(await group(library(p)).count(), 1);
    await row(library(p), 'e0').tap();
    await exact(dialog(p), '编辑器械').tap();
    await label(dialog(p), '器械归类').selectOption('');
    await exact(dialog(p), '保存').tap();
    await dialog(p).locator('.inline-equipment-editor').waitFor({ state: 'detached' });
    await exact(dialog(p), '关闭').tap();
    await saved(p);
    assert.equal(await group(library(p)).count(), 0);

    // The creation field is present only for normal equipment, not for a
    // Cable Station or a standalone action.
    await p.locator('#add').tap();
    assert.equal(await label(dialog(p), '器械归类').isVisible(), true);
    await dialog(p).getByText('Cable Station', { exact: true }).tap();
    assert.equal(await label(dialog(p), '器械归类').isVisible(), false);
    await dialog(p).getByText('无器械', { exact: true }).tap();
    assert.equal(await label(dialog(p), '器械归类').isVisible(), false);
    await dialog(p).getByText('器械', { exact: true }).tap();
    assert.equal(await label(dialog(p), '器械归类').isVisible(), true);
    await exact(dialog(p), '取消').tap();
    await saved(p);

    await exact(p, '健身房').tap();
    await p.locator('#gyms-view .row[data-gym-id="g"]').tap();
    assert.deepEqual(await ids(dialog(p)), ['e0', 'e1', 'fw-db', 'fw-ez']);
    assert.equal(await group(dialog(p)).count(), 1);
    await exact(dialog(p), '关闭').tap();
    await saved(p);

    await exact(p, '训练').tap();
    await exact(p, '新建训练').tap();
    await exact(p, '力量训练').tap();
    await exact(p, '添加动作').tap();
    const picker = p.getByRole('dialog', { name: '添加动作', exact: true });
    const pickerSearch = label(picker, '搜索品牌、器械或动作');
    await pickerSearch.fill('自由重量');
    assert.deepEqual(await ids(picker), names);
    await group(picker).waitFor();
    if (process.env.REPFOLIO_FREE_WEIGHT_SCREENSHOTS) {
      await pickerSearch.blur();
      await p.screenshot({ path: process.env.REPFOLIO_FREE_WEIGHT_SCREENSHOTS + '/' + browser.browserType().name() + '-picker-390.png' });
    }
    await pickerSearch.fill('不存在的器械');
    assert.equal(await group(picker).count(), 0);
    await pickerSearch.fill('自由重量');
    await exact(picker, '部位').tap();
    await exact(dialog(p), '三头').tap();
    assert.deepEqual(await ids(picker), ['fw-db']);
    await row(picker, 'fw-db').tap();
    await picker.getByRole('checkbox', { name: '肘伸展', exact: true }).check();
    await exact(picker, '添加 1 个动作').tap();
    await saved(p);
    await p.locator('.workout-movement').getByText('肘伸展', { exact: true }).waitFor();
    await exact(p, '返回训练记录').tap();
    exported = await exportBackup(p);
    assert.deepEqual(exported.snapshot.data.equipment, source.data.equipment);
    assert.deepEqual(exported.snapshot.data.actions, source.data.actions);
    assert.deepEqual(exported.snapshot.data.gym_equipment, source.data.gym_equipment);
    const [movement] = exported.snapshot.data.workouts[0].actions;
    assert.equal(movement.equipment_id, 'fw-db');
    assert.equal(movement.action_id, 'fw-db-ext');
  } finally {
    await ctx.close();
  }

  const restored = await testDevice(browser, { ...options, viewport: { width: 390, height: 844 } });
  try {
    const p = await open(restored);
    await openBackup(p);
    await pick(p, exported.bytes);
    await exact(p, '确认导入').tap();
    await saved(p);
    if (await p.locator('#open-library').isVisible()) await exact(p, '动作库').tap();
    await searchLibrary(p).fill('自由重量');
    assert.deepEqual(await ids(library(p)), names);
    const after = await exportBackup(p);
    assert.deepEqual(after.snapshot.data, exported.snapshot.data);
    assert.deepEqual([...after.snapshot.media.keys()], [...exported.snapshot.media.keys()]);
  } finally {
    await restored.close();
  }
}
