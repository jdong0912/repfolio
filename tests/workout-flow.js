import assert from 'node:assert/strict';
import { pack } from '../app/archive.js';
import { fixture } from './fixture.js';

export async function workoutFlow({
  browser, options, open, openBackup, exportBackup, saved, pick, disconnect, connect,
}) {
  const context = await browser.newContext(options);
  const button = (p, name) => p.getByRole('button', { name, exact: true }).last();
  const click = (p, name) => button(p, name).click();
  const field = (p, name) => p.getByLabel(name, { exact: true }).last();
  const row = (p, id) => p.locator('dialog[open] .row[data-equipment-id="' + id + '"]');
  const editor = (p) => p.locator('#records-view.workout-open');
  const ready = (p) => p.locator('.workout-save-mark').getByText('已保存', { exact: true }).waitFor();
  const noDialog = async (p) => {
    try {
      await p.locator('dialog[open]').first().waitFor({ state: 'hidden' });
    } catch (error) {
      const openMessages = await p.locator('dialog[open] .error').allTextContents();
      throw new Error('Workout dialog still open: ' + JSON.stringify(openMessages), { cause: error });
    }
  };
  try {
    const p = await open(context);
    const seed = fixture();
    seed.data.actions.push({ id: 'body', name: '俯卧撑', muscle_tags: ['chest'] });
    seed.data.equipment.push({ id: 'cs', name: 'Cable Station', brand: 'A', cable_station: true });
    seed.data.gym_equipment.push({ equipment_id: 'cs', gym_id: 'g' });
    seed.data.cable_notes = [{ equipment_id: 'cs', definition_id: 'cable-face-pull', notes: '面拉用法备注' }];
    const seedBytes = Buffer.from(await (await pack(seed)).arrayBuffer());
    await openBackup(p);
    await pick(p, seedBytes);
    await click(p, '确认导入');
    await saved(p);
    await click(p, '记录');
    await click(p, '新建训练');
    await editor(p).waitFor();
    await ready(p);
    assert.equal(await editor(p).locator('.workout-time').textContent(), '00:00');
    await click(p, '编辑训练名称');
    await field(p, '训练名称').fill('上肢记录');
    await click(p, '保存');
    await noDialog(p);
    await click(p, '编辑日期与健身房');
    await field(p, '日期').fill('2026-12-01');
    await field(p, '健身房').selectOption('g');
    await click(p, '保存');
    await noDialog(p);

    await click(p, '添加动作');
    await click(p, '部位');
    await click(p, '背');
    await click(p, '健身房');
    await click(p, '测试馆 · 北区');
    await click(p, '品牌');
    await click(p, 'A');
    await field(p, '搜索品牌、器械或动作').fill('测试器械0 对握');
    assert.equal(await p.locator('dialog[open] .workout-choice').count(), 1);
    await row(p, 'e0').click();
    await p.getByRole('checkbox', { name: '对握', exact: true }).check();
    await click(p, '清空搜索和筛选');
    await field(p, '搜索品牌、器械或动作').fill('面拉');
    await row(p, 'cs').click();
    await p.getByRole('checkbox', { name: '面拉', exact: true }).check();
    await field(p, '搜索品牌、器械或动作').fill('俯卧撑');
    await row(p, '').click();
    await p.getByRole('checkbox', { name: '俯卧撑', exact: true }).check();
    await click(p, '添加 3 个动作');
    await noDialog(p);
    const actions = editor(p).locator('.workout-movement');
    assert.equal(await actions.count(), 3);
    const first = actions.first();
    await first.getByLabel('重量单位', { exact: true }).selectOption('lb');
    await ready(p);
    await first.getByLabel('第 1 组重量', { exact: true }).fill('45');
    await first.getByLabel('第 1 组次数', { exact: true }).fill('8');
    await ready(p);
    await click(first, '第 1 组完成');
    await ready(p);
    assert.equal(await button(first, '第 1 组完成').getAttribute('aria-pressed'), 'true');
    await click(first, '第 1 组选项');
    await click(p, '标为热身组');
    await ready(p);
    await click(first, '＋ 新增一组');
    await ready(p);
    assert.equal(await first.getByLabel('第 2 组重量', { exact: true }).inputValue(), '45');
    assert.equal(await button(first, '第 2 组完成').getAttribute('aria-pressed'), 'false');
    await click(first, '第 2 组选项');
    await click(p, '删除这组');
    await ready(p);
    assert.equal(await first.locator('.workout-set[data-set-id]').count(), 1);
    await first.getByLabel('重量单位', { exact: true }).selectOption('kg');
    await ready(p);
    await click(first, '＋ 新增一组');
    await ready(p);
    assert.equal(await first.getByLabel('第 1 组重量', { exact: true }).inputValue(), '45');
    assert.equal(await first.getByLabel('第 2 组重量', { exact: true }).inputValue(), '45');
    assert.equal(await first.getByLabel('第 2 组次数', { exact: true }).inputValue(), '8');
    assert.equal(await first.locator('.workout-set[data-set-id]').nth(1).locator('.weight small').textContent(), 'lb');
    assert.equal(await button(first, '第 2 组完成').getAttribute('aria-pressed'), 'false');
    await click(first, '第 1 组选项');
    assert.equal(await p.getByRole('button', { name: /改用/ }).count(), 0);
    await click(p, '取消');
    await click(first, '第 2 组选项');
    await click(p, '改用 kg（清空重量）');
    await ready(p);
    assert.equal(await first.getByLabel('第 2 组重量', { exact: true }).inputValue(), '');
    assert.equal(await first.getByLabel('第 2 组次数', { exact: true }).inputValue(), '8');
    assert.equal(await first.locator('.workout-set[data-set-id]').nth(1).locator('.weight small').textContent(), 'kg');
    assert.equal(await first.getByLabel('第 1 组重量', { exact: true }).inputValue(), '45');
    await click(first, '查看A 测试器械0 · 对握的详情');
    await p.getByText('另一个动作', { exact: true }).last().waitFor();
    await p.getByText('还没有已完成的历史组。', { exact: true }).waitFor();
    await click(p, '关闭');

    const body = actions.filter({ hasText: '俯卧撑' });
    await body.locator('.row').click();
    await field(body, '第 1 组次数').fill('10');
    await ready(p);
    await click(body, '第 1 组完成');
    await ready(p);
    assert.equal(await button(body, '第 1 组完成').getAttribute('aria-pressed'), 'true');
    await click(body, '俯卧撑动作选项');
    await click(p, '调整动作顺序');
    await click(body, '上移动作');
    await ready(p);
    assert.equal((await actions.nth(1).innerText()).includes('俯卧撑'), true);
    await click(p, '完成排序');

    // Fail an in-flight numeric write only after a picker confirmation is
    // queued behind it. The sheet must recover, and the editor must keep the
    // value so retry does not drop it or add the uncommitted selection.
    await p.evaluate(() => {
      const open = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (...args) {
        if (args[0] !== 'repfolio') return open.apply(this, args);
        IDBFactory.prototype.open = open;
        const request = { error: new DOMException('test storage failure', 'QuotaExceededError') };
        window.failWorkoutWrite = () => request.onerror();
        return request;
      };
    });
    await body.getByLabel('第 1 组次数', { exact: true }).fill('11');
    await click(p, '添加动作');
    await field(p, '搜索品牌、器械或动作').fill('测试器械1');
    await row(p, 'e1').click();
    await p.getByRole('checkbox', { name: '正握', exact: true }).check();
    await click(p, '添加 1 个动作');
    await p.locator('dialog[aria-busy="true"]').waitFor();
    await p.evaluate(() => window.failWorkoutWrite());
    await p.getByText(/有编辑未保存/).waitFor();
    await click(p, '取消');
    await noDialog(p);
    await p.getByText('未保存', { exact: true }).waitFor();
    assert.equal(await body.getByLabel('第 1 组次数', { exact: true }).inputValue(), '11');
    await click(p, '重试保存');
    await ready(p);
    assert.equal(await body.locator('.workout-set[data-set-id]').count(), 1);
    assert.equal(await actions.count(), 3);
    await click(p, '开始训练计时');
    await ready(p);
    await click(p, '返回训练记录');
    await disconnect(context);
    await p.reload();
    await p.locator('#open-records:enabled').waitFor();
    await click(p, '记录');
    await p.locator('.workout-record').filter({ hasText: '上肢记录' }).click();
    await editor(p).waitFor();
    await p.locator('.workout-time').filter({ hasNotText: '00:00' }).waitFor();
    await click(p, '停止训练计时');
    await ready(p);
    await p.reload();
    await p.locator('#open-records:enabled').waitFor();
    await click(p, '记录');
    await p.locator('.workout-record').filter({ hasText: '上肢记录' }).click();
    await button(p, '开始训练计时').waitFor();
    await click(p, '返回训练记录');

    // A second workout uses precisely the same variation and reads only checked historical sets.
    await click(p, '新建训练');
    await editor(p).waitFor();
    await click(p, '添加动作');
    await field(p, '搜索品牌、器械或动作').fill('对握');
    await row(p, 'e0').click();
    await p.getByRole('checkbox', { name: '对握', exact: true }).check();
    await click(p, '添加 1 个动作');
    await noDialog(p);
    await click(p, '查看A 测试器械0 · 对握的详情');
    assert.equal(await p.locator('.workout-history-set').count(), 1);
    await p.getByText('45 lb × 8', { exact: true }).waitFor();
    await p.getByText('测试馆', { exact: true }).last().waitFor();
    await click(p, '关闭');

    // This session was created later but is being backfilled to a date before
    // the checked reference set: edited local date must win over insertion.
    await click(p, '编辑日期与健身房');
    await field(p, '日期').fill('2026-11-30');
    await click(p, '保存');
    await noDialog(p);
    await click(p, '查看A 测试器械0 · 对握的详情');
    assert.equal(await p.locator('.workout-history-set').count(), 0);
    await p.getByText('还没有已完成的历史组。', { exact: true }).waitFor();
    await click(p, '关闭');
    await click(p, '编辑日期与健身房');
    await field(p, '日期').fill('2026-12-01');
    await click(p, '保存');
    await noDialog(p);
    await click(p, '查看A 测试器械0 · 对握的详情');
    assert.equal(await p.locator('.workout-history-set').count(), 1);
    await p.getByText('45 lb × 8', { exact: true }).waitFor();
    await click(p, '关闭');
    await click(p, 'A 测试器械0动作选项');
    await click(p, '移除动作');
    await editor(p).getByText('还没有动作', { exact: true }).waitFor();
    await noDialog(p);
    await click(p, '训练选项');
    await click(p, '删除这次训练');
    await p.getByRole('heading', { name: '确认删除训练', exact: true }).waitFor();
    await click(p, '取消');
    await editor(p).waitFor();
    await click(p, '训练选项');
    await click(p, '删除这次训练');
    await click(p, '删除训练');
    await noDialog(p);
    await p.getByRole('heading', { name: '训练记录', exact: true }).waitFor();
    assert.equal(await p.locator('.workout-record').count(), 1);

    const exported = await exportBackup(p);
    assert.equal(exported.snapshot.data.workouts.length, 1);
    const record = exported.snapshot.data.workouts[0];
    assert.equal(record.date, '2026-12-01');
    assert.equal(record.gym_id, 'g');
    assert.equal(record.running_since, null);
    assert.equal(record.actions[0].sets[0].warmup, true);
    assert.equal(record.actions[0].sets[0].unit, 'lb');
    assert.equal(record.actions[0].sets[1].unit, 'kg');
    assert(record.elapsed_ms >= 1000);
    assert.equal(record.actions[1].sets[0].reps, 11);
    await click(p, '抹掉全部数据');
    await click(p, '继续');
    await click(p, '抹掉全部数据');
    await noDialog(p);
    await openBackup(p);
    await pick(p, exported.bytes);
    await click(p, '确认导入');
    await saved(p);
    await click(p, '记录');
    assert.equal(await p.locator('.workout-record').count(), 1);
    await p.locator('.workout-record').filter({ hasText: '上肢记录' }).click();
    await editor(p).waitFor();
    assert.equal(await actions.count(), 3);
    assert.equal(await first.getByLabel('第 1 组重量', { exact: true }).inputValue(), '45');
    await first.locator('.thumb img').evaluate((img) => img.decode());

    // Two real same-origin readers: a stale workout edit must not alter the
    // newer revision, must keep the unsaved draft visible, and must not merge.
    await connect(context);
    const stale = await open(context);
    await click(stale, '记录');
    await stale.locator('.workout-record').filter({ hasText: '上肢记录' }).click();
    await stale.getByLabel('第 1 组重量', { exact: true }).fill('46');
    await ready(stale);
    await first.getByLabel('第 1 组重量', { exact: true }).fill('49');
    await p.getByText('未保存', { exact: true }).waitFor();
    await p.getByText(/资料已在其他窗口更新/).waitFor();
    assert.equal(await first.getByLabel('第 1 组重量', { exact: true }).inputValue(), '49');
    await stale.reload();
    await stale.locator('#open-records:enabled').waitFor();
    await click(stale, '记录');
    await stale.locator('.workout-record').filter({ hasText: '上肢记录' }).click();
    assert.equal(await stale.getByLabel('第 1 组重量', { exact: true }).inputValue(), '46');
    await stale.close();
  } finally {
    await connect(context);
    await context.close();
  }
}
