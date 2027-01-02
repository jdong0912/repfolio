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
    kind: 'historical_orphan', id: 'archive-only', name: '把手式蝴蝶机飞鸟',
    source_label: '旧馆夹胸（原称）',
    sets: [
      { id: 'orphan-set1', weight: 35.5, reps: 13, unit: 'lb', warmup: true, done: true },
      { id: 'orphan-set2', weight: null, reps: 6, unit: 'kg', warmup: false, done: false },
      { id: 'orphan-set3', weight: 0, reps: null, unit: 'kg', warmup: false, done: false },
    ],
  };
  const recent = workoutAction(row, row.actions[0]);
  const commonArchives = ['lb','kg',null].map((unit,i)=>({
    ...structuredClone(orphan), id:'uniform-'+i, name:'历史单位检查'+i,
    sets: orphan.sets.map(set=>({...set, weight:unit===null?null:set.weight,
      done:unit===null?false:set.done, unit:set.weight===null?(unit==='lb'?'kg':'lb'):(unit??set.unit)}))
  }));
  archives.data.workouts = [
    { ...createWorkout(new Date(2026, 11, 1)), name: '导入的历史训练', actions: [older, orphan] },
    { ...createWorkout(new Date(2026, 11, 2)), name: '较新的训练', actions: [recent,...commonArchives] },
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
  async function checkOrphanRow(p, width, screenshot = false) {
    const movement = p.locator('[data-workout-action="archive-only"]');
    const regular = p.locator('[data-workout-action="' + older.id + '"]');
    const theHeader = movement.locator('button.row');
    assert.equal(await theHeader.getAttribute('aria-expanded'), 'false');
    assert.equal(await movement.locator('.workout-movement-count').textContent(), '2 正式组 · 1 热身组');
    await regular.locator('button.row').tap();
    await theHeader.focus();
    await p.keyboard.press('Enter');
    assert.equal(await theHeader.getAttribute('aria-expanded'), 'true');
    assert.equal(await theHeader.evaluate(node => document.activeElement === node), true);
    const readonly = movement.getByRole('region', { name:'组记录（只读）' });
    assert.deepEqual(await readonly.locator('.workout-number-value').allTextContents(), ['35.5','13','—','6','0','—']);
    assert.deepEqual(await readonly.locator('.workout-recorded-unit').allTextContents(), ['lb','','kg']);
    assert.equal(await readonly.locator('.workout-unit-label').textContent(),'重量');
    assert(await readonly.locator('[data-set-id]').evaluateAll(rows=>rows.every(row=>{
      const cell=row.querySelector('.workout-number'), unit=cell.querySelector('.workout-recorded-unit');
      return getComputedStyle(row).gridTemplateColumns.split(' ').length===4&&
        (!unit.textContent||unit.getBoundingClientRect().right<=cell.getBoundingClientRect().right+1);
    })));
    assert.deepEqual(await readonly.locator('.workout-rank-chip').allTextContents(), ['热身','01','02']);
    assert.deepEqual(await readonly.locator('.workout-archive-status').allTextContents(), ['已完成','未完成','未完成']);
    const staticFill = await readonly.locator('.workout-set:not(.is-done) .workout-number').first()
      .evaluate(node => getComputedStyle(node, '::before').backgroundColor);
    assert.equal(staticFill, 'rgba(0, 0, 0, 0)');
    assert.equal(await readonly.locator('input,select,button,textarea,[tabindex],[contenteditable]').count(), 0);
    assert.equal(await p.getByText(/来源名称|旧馆夹胸（原称）/).count(), 0);
    assert.match(await movement.locator('.thumb img').getAttribute('src'), /icon-other[^/]*\.svg$/);
    await movement.locator('.thumb img').evaluate(img => img.decode());
    assert.equal(await movement.getByRole('button', { name: /详情|新增一组/ }).count(), 0);
    const positions = async (selector) => selector.evaluateAll(ns => ns.map(n => {
      const b = n.getBoundingClientRect(); return Math.round(b.left + b.width / 2);
    }));
    for (const selector of ['.thumb','.title','.arrow','.workout-action-header > :last-child',
      '[data-set-id] .workout-number','[data-set-id] .workout-set-check']) {
      const a = await positions(regular.locator(selector)), b = await positions(movement.locator(selector));
      assert(a.length > 0);
      assert.deepEqual(a,b.slice(0,a.length),selector+' keeps the same columns at '+width);
    }
    assert.equal(await p.locator('#content').evaluate(n=>n.scrollWidth<=n.clientWidth+1), true);
    if(screenshot && process.env.REPFOLIO_ORPHAN_SHOTS) {
      await regular.scrollIntoViewIfNeeded();
      await p.locator('#message:empty').waitFor({ state:'attached' });
      await p.screenshot({path:process.env.REPFOLIO_ORPHAN_SHOTS+'/orphan-strength-'+browser.browserType().name()+'-'+width+'.png'});
    }
    await movement.getByRole('button',{name:'删除动作',exact:true}).tap();
    await p.getByRole('heading',{name:'确认移除动作'}).waitFor();
    await button(p,'取消').tap();
    assert.equal(await movement.count(),1);
    assert.equal(await theHeader.getAttribute('aria-expanded'),'true');
  }
  for (const width of [320,440]) {
    const device = { ...options,viewport:{width,height:844} };
    const context = await browser.newContext(device);
    let exported;
    try {
      const p = await open(context);
      await restore(p, input);
      await openWorkout(p, '2026-12-01', '导入的历史训练');
      assert.equal(await p.locator('[data-workout-action]').count(), 2);
      await checkOrphanRow(p,width,true);
      await button(p, '添加动作').click();
      assert.equal(await p.locator('dialog[open]').getByText('把手式蝴蝶机飞鸟', { exact: true }).count(), 0);
      await button(p, '取消').click();
      await button(p, '返回训练记录').click();
      await openWorkout(p, '2026-12-02', '较新的训练', false);
      await p.locator('[data-workout-action]').getByRole('button', { name: /的详情$/ }).click();
      const details = p.locator('dialog.workout-details[open]');
      await details.getByText('45 kg × 10', { exact: true }).waitFor();
      assert.equal(await details.getByText(/35 lb|把手式蝴蝶机飞鸟/).count(), 0);
      await button(p, '关闭').click();
      for(const [i,unit] of ['lb','kg',null].entries()){
        const article=p.locator('[data-workout-action="uniform-'+i+'"]');
        await article.locator('button.row').tap();
        const read=article.getByRole('region',{name:'组记录（只读）'});
        assert.equal(await read.locator('.workout-unit-label').textContent(), unit?'重量（'+unit+'）':'重量');
        assert.deepEqual(await read.locator('.workout-recorded-unit').allTextContents(),['','','']);
        assert.deepEqual(await read.locator('.workout-number-value').allTextContents(),
          unit?['35.5','13','—','6','0','—']:['—','13','—','6','—','—']);
        await article.locator('button.row').tap();
      }
      await button(p, '返回训练记录').click();
      exported = await exportBackup(p);
      assert.deepEqual(exported.snapshot.data.workouts, archives.data.workouts);
    } finally {
      await context.close();
    }
    const second = await browser.newContext(device);
    try {
      const p = await open(second);
      await restore(p, exported.bytes);
      await openWorkout(p, '2026-12-01', '导入的历史训练');
      await checkOrphanRow(p,width);
      // This restored profile is disposable. Confirm the swipe route on an
      // entry that contains completed historical sets; no sibling is removed.
      const swipe=p.locator('[data-workout-action="archive-only"] .workout-action-swipe');
      await swipe.evaluate(n=>n.scrollTo({left:n.scrollWidth}));
      await p.waitForFunction(()=>!document.querySelector('[data-workout-action="archive-only"] .workout-swipe-delete')?.inert);
      await swipe.locator('.workout-swipe-delete').tap();
      await p.getByRole('heading',{name:'确认移除动作'}).waitFor();
      await button(p,'移除动作').tap();
      await p.locator('[data-workout-action="archive-only"]').waitFor({state:'detached'});
      const data=await p.evaluate(async()=> (await (await import('/storage.js')).load()).data);
      const expected=structuredClone(archives.data.workouts);
      expected[0].actions=expected[0].actions.filter(a=>a.id!=='archive-only');
      assert.deepEqual(data.workouts,expected);
    } finally {
      await second.close();
    }
  }
  console.log('orphan workout rows: aligned at 320/440, keyboard disclosure, read-only values, cancel removal, no visible source and unchanged backup round trip');
}
