import { openSettings } from './settings-navigation.js';
import assert from 'node:assert/strict';

export async function colorRuleFlow({p, ctx, width, browser, openColors, act, twinDate, selectWorkoutDate, catalogRevision}) {
  const btn = (page, text) => page.getByRole('button', {name:text, exact:true}).last();
  const rules = p.getByRole('dialog',{name:'日历颜色规则',exact:true});
  const open = async page => { await openSettings(page); await btn(page,'日历颜色规则').tap(); };
  const add = async (pattern, color) => {
    await btn(p,'＋ 添加规则').tap();
    await p.getByLabel('训练名称',{exact:true}).fill(pattern);
    await btn(p,color).tap();
    await btn(p,'保存').tap();
    await p.getByRole('dialog',{name:'添加规则',exact:true}).waitFor({state:'detached'});
  };
  const chip = () => p.locator('[data-date="'+twinDate+'"] .workout-day-session')
    .evaluateAll(nodes => nodes.map(n => n.dataset.workoutColor));
  await open(p);
  await add('UP*','藤紫');
  await add(' Upper ','湖青');
  assert.equal(await rules.locator('.calendar-rule-open').first().innerText(),'UP*');
  assert.equal(await rules.evaluate(e => e.scrollWidth <= e.clientWidth+1),true);
  if (process.env.REPFOLIO_CALENDAR_SCREENSHOTS) await p.screenshot({path:
    process.env.REPFOLIO_CALENDAR_SCREENSHOTS + '/rules-' + browser.browserType().name() + '-' + width + '.png'});
  await btn(p,'关闭').tap(); await p.locator('#settings-back').tap(); await selectWorkoutDate(p,twinDate);
  assert.deepEqual(await chip(),['rose','blue']); // manual blue is not the automatic fallback
  await openColors(0); await act('跟随规则');
  assert.deepEqual(await chip(),['violet','blue']);
  const before = await catalogRevision(p);
  await open(p); await btn(p,'关闭').tap(); await p.locator('#settings-back').tap(); await selectWorkoutDate(p,twinDate);
  assert.equal(await catalogRevision(p),before,'viewing rules and applying them must not write records');
  // Selecting the currently inherited violet must still pin it explicitly.
  await openColors(0); await act('藤紫');
  await open(p);
  const grip = btn(p,'调整 Upper 的顺序');
  if (width === 320) {
    await grip.tap(); await btn(p,'向上移').tap();
  } else {
    const from = await grip.boundingBox(), to = await rules.locator('.calendar-rule-open').first().boundingBox();
    await p.mouse.move(from.x+from.width/2,from.y+from.height/2); await p.mouse.down();
    await p.mouse.move(from.x+from.width/2,to.y+3,{steps:8}); await p.mouse.up();
  }
  await rules.locator('li:first-child button[aria-label="Upper，湖青"]').waitFor();
  await btn(p,'关闭').tap(); await p.locator('#settings-back').tap(); await selectWorkoutDate(p,twinDate);
  assert.deepEqual(await chip(),['violet','blue'],'both manual colors survive reversing two matching rules');
  await openColors(0); await act('跟随规则');
  assert.deepEqual(await chip(),['aqua','blue'],'switching back immediately picks the new first rule');
  await open(p);
  // Both browser engines also prove edits and deletes through the real sheet controls.
  await btn(p,'UP*，藤紫').tap(); await p.getByLabel('训练名称',{exact:true}).fill('Pu*');
  await btn(p,'保存').tap(); await btn(p,'Pu*，藤紫').waitFor();
  await add('temp','麦黄'); await btn(p,'temp，麦黄').tap();
  await btn(p,'删除规则').tap(); await btn(p,'删除规则').tap();
  await btn(p,'temp，麦黄').waitFor({state:'detached'});
  if (width === 390) {
    // A stale tab cannot replace newer rules; old preferences/workouts remain intact.
    const stale = await ctx.newPage();
    try {
      await stale.goto(p.url()); await stale.locator('#records-view .workout-calendar').waitFor();
      await open(stale); await btn(stale,'＋ 添加规则').tap();
      await stale.getByLabel('训练名称',{exact:true}).fill('stale');
      await btn(p,'Pu*，藤紫').tap(); await p.getByLabel('训练名称',{exact:true}).fill('Push*');
      await btn(p,'保存').tap(); await btn(p,'Push*，藤紫').waitFor();
      await btn(stale,'保存').tap();
      await stale.getByText('资料已在其他窗口更新，请重新打开后再试').waitFor();
    } finally { await stale.close(); }
  }
  const expected = await rules.locator('li').evaluateAll(items => items.map(r => ({
    id:r.dataset.id, pattern:r.firstElementChild.textContent, color:r.querySelector('[data-workout-color]').dataset.workoutColor
  })));
  assert.deepEqual(expected.map(r => r.pattern),['Upper', width === 390 ? 'Push*' : 'Pu*']);
  await btn(p,'关闭').tap(); await p.locator('#settings-back').tap(); await selectWorkoutDate(p,twinDate);
  assert.deepEqual(await chip(),['aqua','blue']);
  return expected;
}
