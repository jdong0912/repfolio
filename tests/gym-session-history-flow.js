import assert from 'node:assert/strict';
import { fixture } from './fixture.js';
import { testDevice } from './test-device.js';
import { pack } from '../app/archive.js';
import { createWorkout, workoutAction, createWorkoutSet } from '../app/workout-model.js';
import { createCardio } from '../app/cardio-model.js';

export async function gymSessionHistoryFlow({browser, options, open, openBackup, pick, saved, disconnect, connect}) {
  const ctx = await testDevice(browser, {...options, viewport:{width:390,height:710}});
  try {
    const p = await open(ctx);
    const seed = fixture();
    seed.data.gyms.push({id:'b',name:'测试馆',city:'另一座城市'},{id:'empty',name:'没有记录'});
    // Same names and stale snapshots deliberately disagree with the actual gym IDs.
    seed.data.training_plans = [['p2','g'], ['other','b'], ['p1','g'], ['unbound',null], ['deleted','former']]
      .map(([id,gym_id]) => ({id,gym_id,name:id,gym_name:gym_id===null?'':'测试馆',items:[]}));
    const base = {gym_id:'g',gym_name:'旧馆名'};
    const d = '2028-01-13';
    const strength = (name, date, extra) => ({...createWorkout(new Date(100)),...base,name,date,...extra});
    const first = strength('合成晨训',d,{elapsed_ms:2580000});
    const a = workoutAction({equipment:seed.data.equipment[0],label:'合成器械'},seed.data.actions[0]);
    a.sets = [false,true,false].map((warmup,i) => ({...createWorkoutSet(a),weight:10,reps:8,warmup,done:i<2}));
    first.actions.push(a);
    seed.data.workouts = [first,strength('合成晚训',d,{created_at:200}),
      strength('同名另馆',d,{gym_id:'b',gym_name:'测试馆'}),strength('未绑定',d,{gym_id:null,gym_name:''})];
    for (let i=1;i<=12;i++) seed.data.workouts.push(strength('合成训练 '+i,'2028-01-'+String(i).padStart(2,'0')));
    seed.data.cardio = [{...createCardio('run',new Date(300)),...base,date:'2028-01-14',duration_s:900}];
    await openBackup(p); await pick(p,Buffer.from(await (await pack(seed)).arrayBuffer()));
    const btn = name => p.getByRole('button',{name,exact:true});
    await btn('确认导入').tap(); await saved(p);
    await disconnect(ctx);
    await p.reload();
    await p.locator('#open-gyms').tap();
    const detail = p.locator('dialog.gym-detail[open]');
    const history = p.locator('.gym-history');
    const row = name => history.locator('.workout-record').filter({has:p.getByText(name,{exact:true})});
    const enter = async (id, count) => {
      await p.locator('.gym-row[data-gym-id="'+id+'"]').tap();
      await btn('训练历史 · ' + count).tap(); await history.waitFor();
      assert.equal(await history.locator('.workout-record').count(),count);
    };
    const openGym = id => p.locator('.gym-row[data-gym-id="'+id+'"]').tap();
    const planRows = detail.locator('.venue-plan-row');
    const planIds = () => planRows.evaluateAll(rows=>rows.map(r=>r.dataset.id));
    await openGym('empty'); await btn('训练方案 · 0').tap();
    await detail.getByText('还没有绑定到这家健身房的训练方案').waitFor();
    await btn('返回').tap(); await btn('关闭').tap();
    await openGym('g'); await btn('训练方案 · 2').tap();
    assert.deepEqual(await planIds(), ['p2','p1']);
    await planRows.last().tap();
    await p.getByRole('heading',{name:'p1',exact:true}).waitFor();
    await btn('方案操作').tap(); await btn('编辑方案').tap(); await p.locator('[name=plan-name]').fill('改名的方案');
    await btn('保存').tap(); await p.getByRole('heading',{name:'改名的方案',exact:true}).waitFor();
    await btn('‹ 场馆方案').tap();
    assert.deepEqual(await planIds(), ['p2','p1']);
    assert(await planRows.last().getByText('改名的方案').isVisible());
    assert(await planRows.last().evaluate(row=>row===document.activeElement));
    await btn('返回').tap(); await btn('训练方案 · 2').waitFor(); await btn('关闭').tap();
    await openGym('b'); await btn('训练方案 · 1').tap(); assert.deepEqual(await planIds(), ['other']);
    await planRows.first().tap();
    await btn('方案操作').tap(); await btn('删除训练方案').tap();
    await p.locator('dialog[open]').last().getByRole('button',{name:'删除训练方案',exact:true}).tap();
    await detail.getByText('还没有绑定到这家健身房的训练方案').waitFor();
    await btn('返回').tap(); await btn('训练方案 · 0').waitFor(); await btn('关闭').tap();
    await enter('empty',0);
    await history.getByText('还没有关联到这家健身房的训练记录。').waitFor();
    await btn('返回').tap(); await btn('关闭').tap();
    await btn('城市').tap();
    await p.getByRole('checkbox',{name:'北区',exact:true}).locator('xpath=..').tap();
    await btn('完成').tap();
    await enter('g',15);
    assert.equal(await history.locator('.workout-record').count(),15);
    assert.deepEqual((await history.locator('time').evaluateAll(ts=>ts.map(t=>t.dateTime))).slice(0,3),
      ['2028-01-14','2028-01-13','2028-01-12']);
    assert.deepEqual((await history.locator('.workout-record-name').allTextContents()).slice(0,3),['跑步','合成晚训','合成晨训']);
    assert.equal(await row('合成晨训').locator('.workout-record-facts').innerText(),'正式 1 组 · 热身 1 组 · 43 分钟');
    for (const width of [390,320]) {
      await p.setViewportSize({width,height:710});
      assert(await history.evaluate(n => n.scrollWidth <= n.clientWidth+1));
      if(process.env.GYM_HISTORY_SHOTS) await p.screenshot({path:process.env.GYM_HISTORY_SHOTS+'/'+browser.browserType().name()+'-'+width+'.png'});
    }
    await row('跑步').tap(); await p.locator('.cardio-page h1').getByText('跑步').waitFor();
    await btn('‹ 训练历史').tap();
    await row('合成训练 2').scrollIntoViewIfNeeded();
    const oldScroll = await detail.evaluate(n=>n.scrollTop); assert(oldScroll>0);
    await row('合成训练 2').tap();
    await p.getByRole('heading',{name:'合成训练 2',exact:true}).waitFor();
    await btn('编辑训练名称').tap();
    await p.locator('input[name="workout-name"]').fill('已改名');
    await btn('保存').tap();
    await p.getByRole('heading',{name:'已改名',exact:true}).waitFor();
    await btn('返回场馆训练历史').tap();
    await row('已改名').waitFor();
    assert.equal(await p.locator('dialog[open]').count(),1);
    assert(Math.abs((await detail.evaluate(n=>n.scrollTop))-oldScroll)<4);
    await row('已改名').tap(); await btn('编辑日期与健身房').tap();
    await p.locator('[name="workout-gym"]').selectOption('b');
    await btn('保存').tap();
    await p.locator('dialog[open]').waitFor({state:'hidden'});
    await btn('返回场馆训练历史').tap();
    await history.waitFor(); assert.equal(await row('已改名').count(),0);
    await btn('返回').tap(); await btn('训练历史 · 14').waitFor(); await btn('关闭').tap();
    assert.deepEqual(await p.locator('.gym-row').evaluateAll(rs=>rs.map(r=>r.dataset.gymId)),['g']);
    await btn('清除城市').tap();
    await enter('b',2); assert.equal(await row('已改名').count(),1);
    await row('已改名').tap(); await btn('训练选项').tap();
    await btn('删除这次训练').tap(); await btn('删除训练').tap();
    await history.waitFor(); assert.equal(await history.locator('.workout-record').count(),1);
    await btn('返回').tap(); await btn('训练历史 · 1').waitFor(); await btn('关闭').tap();
    await p.locator('#open-records').tap(); await p.locator('.workout-calendar').waitFor();
    // Native navigation never permits leaving an unsaved cardio form for gyms.
    await btn('新建训练').tap(); await btn('手动记录有氧').tap(); await btn('划船').tap();
    await p.locator('.cardio-form [name=minutes]').fill('17');
    assert.equal(await p.locator('#open-gyms').isVisible(),false);
    assert.equal(await p.locator('.cardio-form [name=minutes]').inputValue(),'17');
    console.log('Gym history: offline entry, same-name IDs, mixed dates, sets, 320/390, drill-down, return and reassignment passed');
  } finally { await connect(ctx); await ctx.close(); }
}
