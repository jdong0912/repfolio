import assert from 'node:assert/strict';
import { pack } from '../app/archive.js';
import { query } from '../app/query.js';
import { createWorkout, createWorkoutSet, workoutAction } from '../app/workout-model.js';
import { fixture } from './fixture.js';
import { selectWorkoutDate } from './workout-calendar-flow.js';

export async function workoutOrphanFlow({ browser, options, open, openBackup, exportBackup, saved, pick }) {
  const archives = fixture(1);
  const row = query(archives.data).find(item => item.equipment?.id === 'e0');
  const older = workoutAction(row, row.actions[0]);
  older.sets.push({ ...createWorkoutSet(older), weight: 45, reps: 10, done: true });
  const orphan = {
    kind: 'historical_orphan', id: 'archive-only', name: '旧器械记录',
    source_label: '旧馆夹胸（原称）',
    sets: [
      { id: 'orphan-set1', weight: 35, reps: 13, unit: 'lb', warmup: true, done: true },
      { id: 'orphan-set2', weight: null, reps: 6, unit: 'kg', warmup: false, done: false },
    ],
  };
  const recent = workoutAction(row, row.actions[0]);
  archives.data.workouts = [
    { ...createWorkout(new Date(2026, 11, 1)), name: '导入的历史训练', actions: [older, orphan] },
    { ...createWorkout(new Date(2026, 11, 2)), name: '较新的训练', actions: [recent] },
  ];
  const input = Buffer.from(await (await pack(archives)).arrayBuffer());
  const button = (p, name) => p.getByRole('button', { name, exact: true }).last();
  async function restore(p, bytes) {
    await openBackup(p);
    await pick(p, bytes);
    await button(p, '确认导入').click();
    await saved(p);
  }
  async function openWorkout(p, date, title, enterTab = true) {
    if (enterTab) await button(p, '训练').click();
    await selectWorkoutDate(p, date);
    await p.locator('.workout-record').filter({ hasText: title }).click();
  }
  async function checkOrphanRow(p) {
    const movement = p.locator('[data-workout-action="archive-only"]');
    await movement.getByRole('button', { name: /旧器械记录/ }).first().click();
    await movement.getByText('35 lb × 13 次', { exact: true }).waitFor();
    await movement.getByText('6 次', { exact: true }).waitFor();
    await movement.getByText('来源名称：旧馆夹胸（原称）', { exact: true }).waitFor();
    await movement.getByText('热身', { exact: true }).waitFor();
    await movement.getByText('未完成', { exact: true }).waitFor();
    assert.match(await movement.locator('.thumb img').getAttribute('src'), /icon-other[^/]*\.svg$/);
    await movement.locator('.thumb img').evaluate(img => img.decode());
    assert.equal(await movement.getByRole('button', { name: /详情|新增一组/ }).count(), 0);
  }
  const context = await browser.newContext(options);
  let exported;
  try {
    const p = await open(context);
    await restore(p, input);
    await openWorkout(p, '2026-12-01', '导入的历史训练');
    assert.equal(await p.locator('[data-workout-action]').count(), 2);
    await checkOrphanRow(p);
    await button(p, '添加动作').click();
    assert.equal(await p.locator('dialog[open]').getByText('旧器械记录', { exact: true }).count(), 0);
    await button(p, '取消').click();
    await button(p, '返回训练记录').click();
    await openWorkout(p, '2026-12-02', '较新的训练', false);
    await p.locator('[data-workout-action]').getByRole('button', { name: /的详情$/ }).click();
    const details = p.locator('dialog.workout-details[open]');
    await details.getByText('45 kg × 10', { exact: true }).waitFor();
    assert.equal(await details.getByText(/35 lb|旧器械记录/).count(), 0);
    await button(p, '关闭').click();
    await button(p, '返回训练记录').click();
    exported = await exportBackup(p);
    assert.deepEqual(exported.snapshot.data.workouts, archives.data.workouts);
  } finally {
    await context.close();
  }
  const second = await browser.newContext(options);
  try {
    const p = await open(second);
    await restore(p, exported.bytes);
    await openWorkout(p, '2026-12-01', '导入的历史训练');
    await checkOrphanRow(p);
  } finally {
    await second.close();
  }
}
