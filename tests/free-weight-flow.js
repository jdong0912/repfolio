import assert from 'node:assert/strict';
import { pack } from '../app/archive.js';
import { testDevice } from './test-device.js';
import { freeWeightFixture } from './free-weight-fixture.js';

const names = ['fw-db', 'fw-bar', 'fw-ez', 'fw-land'];
const bench = 'equipment-back-extension-bench';
const bodyweightHeading = (scope) => scope.getByRole('heading', { name: '其他动作', exact: true });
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
    await group(library(p)).waitFor();
    const filters = p.locator('#filters');
    const flatNames = ['fw-db', ...names];
    assert.deepEqual(await ids(library(p)), ['e0', 'e1', ...flatNames, '', bench]);
    const chooseType = async (category) => {
      await filters.getByRole('button', { name: /^类型(?:，|$)/ }).tap();
      await exact(dialog(p), category).tap();
    };
    for (const width of [320, 390]) {
      await p.setViewportSize({ width, height: width === 320 ? 545 : 844 });
      await chooseType('固定器械');
      assert.deepEqual(await ids(library(p)), ['e0', 'e1']);
      await chooseType('自由重量');
      assert.deepEqual(await ids(library(p)), flatNames);
      await chooseType('其他动作');
      assert.deepEqual(await ids(library(p)), ['', bench]);
      const typeButton = filters.getByRole('button', { name: '类型，其他动作', exact: true });
      assert.equal(await typeButton.locator('.clip').evaluate((node) => node.scrollWidth <= node.clientWidth), true);
      const positions = await filters.locator(':scope > div').evaluateAll((nodes) => nodes.map((x) => x.getBoundingClientRect().top));
      assert.equal(new Set(positions).size, 1, 'all four filters stay on one row');
      assert.equal(await p.locator('#content').evaluate((node) => node.scrollWidth), width);
      await chooseType('全部类型');
    }
    await chooseType('自由重量');
    await searchLibrary(p).fill('哑铃肘伸展');
    assert.deepEqual(await ids(library(p)), ['fw-db']);
    assert.equal(await row(library(p), 'fw-db').getAttribute('data-action-ids'), 'fw-db-ext');
    await exact(filters, '清除类型').tap();
    await searchLibrary(p).fill('自由重量');
    assert.deepEqual(await ids(library(p)), flatNames);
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

    await p.setViewportSize({ width: 320, height: 545 });
    await searchLibrary(p).fill('其他动作');
    assert.deepEqual(await ids(library(p)), ['', bench]);
    assert.equal(await bodyweightHeading(library(p)).count(), 1);
    assert.equal(await group(library(p)).count(), 0);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 320);
    if (process.env.REPFOLIO_BODYWEIGHT_SCREENSHOTS) {
      await p.getByText('资料已导入', { exact: true }).waitFor({ state: 'hidden' });
      await searchLibrary(p).blur();
      await p.screenshot({ path: process.env.REPFOLIO_BODYWEIGHT_SCREENSHOTS + '/' + browser.browserType().name() + '-library-320.png' });
    }
    await row(library(p), '').tap();
    await dialog(p).getByRole('heading', { name: '地面俯卧撑', exact: true }).waitFor();
    await exact(dialog(p), '关闭').tap();
    await saved(p);
    await p.setViewportSize({ width: 390, height: 844 });
    await searchLibrary(p).fill('山羊挺身');
    assert.deepEqual(await ids(library(p)), ['e1', bench]);
    assert.equal(await bodyweightHeading(library(p)).count(), 1);
    for (const [text, expected] of [
      ['哑铃', ['e0', 'fw-db', 'fw-db']], ['杠铃', ['fw-bar']], ['EZ杆', ['fw-ez']], ['地雷杆', ['fw-land']],
    ]) {
      await searchLibrary(p).fill(text);
      assert.deepEqual(await ids(library(p)), expected);
      assert.equal(await group(library(p)).count(), 1);
    }
    await searchLibrary(p).fill('自由重量');
    await chooseType('自由重量');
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
    await dialog(p).getByRole('heading', { name: 'A 哑铃双臂卧推', exact: true }).waitFor();
    assert.equal(await dialog(p).getByRole('heading', { name: /^肘伸展/ }).count(), 0);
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
    assert.deepEqual(await ids(library(p)), ['e0', 'e0']);
    assert.equal(await group(library(p)).count(), 1);
    await row(library(p), 'e0').first().tap();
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
    await dialog(p).getByText('动作', { exact: true }).tap();
    assert.equal(await label(dialog(p), '器械归类').isVisible(), false);
    await dialog(p).getByText('器械', { exact: true }).tap();
    assert.equal(await label(dialog(p), '器械归类').isVisible(), true);
    await exact(dialog(p), '取消').tap();
    await saved(p);

    await exact(p, '健身房').tap();
    await p.locator('#gyms-view .row[data-gym-id="g"]').tap();
    assert.deepEqual(await ids(dialog(p)), ['e0', 'e1', 'fw-db', 'fw-ez', bench]);
    assert.equal(await group(dialog(p)).count(), 1);
    assert.equal(await bodyweightHeading(dialog(p)).count(), 1);
    assert.equal(await row(dialog(p), '').count(), 0, 'a standalone action is not gym equipment');
    await exact(dialog(p), '关闭').tap();
    await saved(p);

    await exact(p, '训练').tap();
    await exact(p, '新建训练').tap();
    await exact(p, '力量训练').tap();
    await exact(p, '添加动作').tap();
    const picker = p.getByRole('dialog', { name: '添加动作', exact: true });
    const pickerSearch = label(picker, '搜索品牌、器械或动作');
    await pickerSearch.fill('自由重量');
    assert.deepEqual(await ids(picker), flatNames);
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
    await exact(picker, '类型').tap();
    await exact(dialog(p), '自由重量').tap();
    const movement = row(picker, 'fw-db');
    assert.match(await movement.innerText(), /哑铃肘伸展/);
    await movement.tap();
    assert.equal(await movement.getAttribute('aria-pressed'), 'true');
    assert.equal(await picker.getByRole('checkbox').count(), 0);
    await movement.tap();
    assert.equal(await exact(picker, '添加动作').isDisabled(), true);
    await movement.tap();
    await exact(picker, '添加 1 个动作').tap();
    await saved(p);
    await p.locator('.workout-movement').getByText('肘伸展', { exact: true }).waitFor();
    await exact(p, '添加动作').tap();
    await pickerSearch.fill('其他动作');
    assert.deepEqual(await ids(picker), ['', bench]);
    assert.equal(await bodyweightHeading(picker).count(), 1);
    if (process.env.REPFOLIO_BODYWEIGHT_SCREENSHOTS) {
      await pickerSearch.blur();
      await p.screenshot({ path: process.env.REPFOLIO_BODYWEIGHT_SCREENSHOTS + '/' + browser.browserType().name() + '-picker-390.png' });
    }
    await exact(picker, '健身房').tap();
    await exact(dialog(p), '测试馆 · 北区').tap();
    await exact(picker, '品牌').tap();
    await exact(dialog(p), 'A').tap();
    await exact(picker, '部位').tap();
    await exact(dialog(p), '胸').tap();
    assert.equal(await bodyweightHeading(picker).count(), 0);
    await exact(picker, '清除部位').tap();
    assert.deepEqual(await ids(picker), [bench]);
    await row(picker, bench).tap();
    await picker.getByRole('checkbox', { name: '后链伸展', exact: true }).check();
    await exact(picker, '清除品牌').tap();
    await exact(picker, '清除健身房').tap();
    assert.deepEqual(await ids(picker), ['', bench]);
    await row(picker, '').tap();
    await picker.getByRole('checkbox', { name: '地面俯卧撑', exact: true }).check();
    await exact(picker, '添加 2 个动作').tap();
    await saved(p);
    await exact(p, '返回训练记录').tap();
    exported = await exportBackup(p);
    assert.deepEqual(exported.snapshot.data.equipment, source.data.equipment);
    assert.deepEqual(exported.snapshot.data.actions, source.data.actions);
    assert.deepEqual(exported.snapshot.data.gym_equipment, source.data.gym_equipment);
    assert.deepEqual(exported.snapshot.data.workouts[0].actions.map((m) => [m.equipment_id, m.action_id]), [
      ['fw-db', 'fw-db-ext'], [bench, 'action-back-extension-bench-default'], [null, 'solo-push'],
    ]);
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
    assert.deepEqual(await ids(library(p)), ['fw-db', ...names]);
    await searchLibrary(p).fill('其他动作');
    assert.deepEqual(await ids(library(p)), ['', bench]);
    const after = await exportBackup(p);
    assert.deepEqual(after.snapshot.data, exported.snapshot.data);
    assert.deepEqual([...after.snapshot.media.keys()], [...exported.snapshot.media.keys()]);
  } finally {
    await restored.close();
  }
}
