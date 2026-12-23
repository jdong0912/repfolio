import assert from 'node:assert/strict';
import { testDevice } from './test-device.js';

export async function planFlow({browser,options,open,openBackup,pick,saved,exportBackup,disconnect,connect}) {
  // Cross-engine touch entry, offline reopening and an actual empty-device ZIP restore.
  const width=Number(process.env.PLAN_TOUCH_WIDTH) || (browser.browserType().name()==='webkit'?320:390);
  const ctx=await testDevice(browser,{...options,viewport:{width,height:844}});
  let fresh;
  try {
    const p=await open(ctx), btn=(page,name)=>page.getByRole('button',{name,exact:true}).last();
    const tap=(name)=>btn(p,name).tap();
    const f=(name)=>p.getByLabel(name,{exact:true}).last();
    await p.locator('#open-plans').tap(); await tap('场馆方案');
    assert.equal(await p.locator('#plans-view button').count(),2);
    await tap('训练思路'); await tap('创建训练思路');
    await f('思路名称').fill('合成循环');await f('循环天数').fill('9');await tap('保存');await saved(p);
    await tap('＋ 添加训练日');await f('训练日名称').fill('力量 + 心肺');await tap('保存');await saved(p);
    await tap('＋ 添加训练项');await f('训练项名称').fill('合成孤立');
    await tap('＋ 添加备选方向');
    await p.getByLabel('方向名称',{exact:true}).nth(0).fill('合成方向甲');
    await p.getByLabel('方向名称',{exact:true}).nth(1).fill('合成方向乙');
    await p.getByLabel('主力部位',{exact:true}).nth(0).selectOption('quads');
    await p.getByLabel('主力部位',{exact:true}).nth(1).selectOption('hamstrings');
    await f('正式组').fill('3');await f('热身组').fill('2');
    assert(await p.locator('dialog:modal').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    await tap('保存'); await saved(p);
    await tap('＋ 添加训练项');await tap('有氧');await f('训练项名称').fill('合成心肺');await f('时长（分钟）').fill('18');
    await tap('保存');await saved(p);
    await tap('排序');await tap('合成心肺 上移');await tap('保存排序');await saved(p);
    assert.match(await p.locator('#plans-view .plan-row').first().innerText(),/合成心肺/);
    await p.locator('#plans-view .plan-row').last().tap();await f('正式组').fill('17');await tap('取消');await saved(p);
    assert.match(await p.locator('.plan-capacity').innerText(),/3 正式组/);
    if(process.env.PLAN_TOUCH_SHOTS)await p.screenshot({path:process.env.PLAN_TOUCH_SHOTS+'/'+browser.browserType().name()+'-'+width+'.png'});
    await disconnect(ctx);
    try { await p.reload();await p.locator('#open-plans:enabled').tap();await p.getByRole('button',{name:/力量 \+ 心肺.*18 分钟/}).tap();
      assert.match(await p.locator('.plan-capacity').innerText(),/共 3 组（择一）/);
    } finally {await connect(ctx);}
    await openBackup(p);assert(await p.locator('input[type=file]').isDisabled());await tap('关闭');
    const {bytes,snapshot}=await exportBackup(p);const idea=snapshot.data.training_ideas[0];
    assert.equal(idea.days[0].items[1].work_sets,3);assert.equal(idea.days[0].items[1].warmup_sets,2);
    fresh=await testDevice(browser,options);const q=await open(fresh);
    await openBackup(q);await pick(q,bytes);await btn(q,'确认导入').tap();await saved(q);
    await q.locator('#open-plans').tap();await q.getByRole('button',{name:/力量 \+ 心肺/}).tap();
    assert.deepEqual((await exportBackup(q)).snapshot.data,snapshot.data);
    await p.locator('#open-plans').tap();await tap('编辑训练日');await tap('删除训练日');await tap('取消');await tap('取消');await saved(p);
    await tap('编辑训练日');await tap('删除训练日');await tap('删除训练日');await saved(p);
    assert.equal((await exportBackup(p)).snapshot.data.training_ideas[0].days.length,0);
    console.log('Plans: mixed items, shared alternatives, mobile editing, cancellation, reorder, offline and ZIP UI restore',width);
  } finally {await fresh?.close();await ctx.close();}
}
