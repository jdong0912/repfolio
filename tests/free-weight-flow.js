import assert from 'node:assert/strict';
import { pack } from '../app/archive.js';
import { testDevice } from './test-device.js';
import { freeWeightFixture } from './free-weight-fixture.js';

const exact = (scope, name) => scope.getByRole('button', { name, exact: true }).last();
const dialog = (p) => p.locator('dialog[open]').last();
const labels = (root) => root.locator('.row .title').allTextContents();
const type = async (scope, p, name) => {
  await scope.getByRole('button', { name: /^类型(?:，|$)/ }).tap();
  await exact(dialog(p), name).tap();
};

export async function freeWeightFlow({ browser, options, open, openBackup, exportBackup, pick, saved }) {
  const context = await testDevice(browser, { ...options, viewport: { width: 390, height: 844 } });
  const source = freeWeightFixture();
  const p = await open(context);
  const library = p.locator('#rows');
  const filters = p.locator('#filters');
  const search = p.locator('#search');
  try {
    await openBackup(p);
    await pick(p, Buffer.from(await (await pack(source)).arrayBuffer()));
    await exact(p, '确认导入').tap();
    await saved(p);
    if (!(await library.isVisible())) await exact(p, '动作库').tap();

    const headings = () => library.locator('.catalog-group-heading').allTextContents();
    const ordered = ['器械', '绳索', '哑铃', '杠铃', '史密斯', '其他'];
    assert.deepEqual(await headings(), ordered);
    for (const width of [320, 390]) {
      await p.setViewportSize({ width, height: 700 });
      const categories = {
        '哑铃': ['哑铃双臂卧推'],
        '杠铃': ['杠铃推举', 'EZ 杆弯举'],
        '史密斯': ['史密斯卧推'],
        '绳索': ['Atlantis Cable Station', 'Generic Cable Station'],
        '器械': ['A 测试器械0', 'B 测试器械1'],
        '其他': ['俯卧撑', '地雷杆斜推', '山羊挺身'],
      };
      for (const [name, want] of Object.entries(categories)) {
        await type(filters, p, name);
        assert.deepEqual((await labels(library)).sort(), want.sort(), name);
        assert.deepEqual(await headings(), [name]);
        const selected = filters.getByRole('button', { name: '类型，' + name, exact: true });
        assert.equal(await selected.locator('.clip').evaluate((node) => node.scrollWidth <= node.clientWidth), true);
      }
      assert.equal(await p.locator('#content').evaluate((node) => node.scrollWidth), width);
    }
    await type(filters, p, '全部类型');
    assert.deepEqual(await headings(), ordered);
    await type(filters, p, '哑铃');
    await search.fill('卧推');
    await library.locator('[data-action-ids="fw-db"]').tap();
    await dialog(p).getByRole('heading', { name: '哑铃双臂卧推', exact: true }).waitFor();
    assert.equal(await dialog(p).getByText('合成备注', { exact: true }).isVisible(), true);
    assert.equal(await exact(dialog(p), '编辑器械').count(), 0);
    await exact(dialog(p), '关闭').tap();

    await exact(p, '训练').tap();
    await exact(p, '新建训练').tap();
    await exact(p, '力量训练').tap();
    await exact(p, '添加动作').tap();
    const picker = p.locator('.workout-picker');
    await type(picker, p, '哑铃');
    const row = picker.locator('[data-action-ids="fw-db"]');
    assert.equal(await row.getAttribute('aria-pressed'), 'false');
    await row.tap();
    assert.equal(await row.getAttribute('aria-pressed'), 'true');
    assert.equal(await picker.locator('input[type=checkbox]').count(), 0);
    await exact(p, '添加 1 个动作').tap();
    await p.locator('.workout-movement').getByText('哑铃双臂卧推', { exact: true }).waitFor();
    await exact(p, '返回训练记录').tap();
    const { snapshot } = await exportBackup(p);
    const movement = snapshot.data.workouts[0].actions[0];
    assert.equal(movement.action_id, 'fw-db');
    assert.equal(movement.equipment_id, null);
    assert.equal(movement.use, '');
    assert.deepEqual(snapshot.data.equipment, source.data.equipment);
  } finally {
    await context.close();
  }
}
