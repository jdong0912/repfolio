import assert from 'node:assert/strict';
import { pack } from '../app/archive.js';
import { fixture } from './fixture.js';
import { testDevice } from './test-device.js';

// Synthetic old-v8 library, including existing plans, unknown fields and media.
export async function venuePlanFlow({browser,options,open,openBackup,pick,saved,exportBackup,disconnect,connect}) {
  const width=Number(process.env.VENUE_PLAN_TOUCH_WIDTH)||(browser.browserType().name()==='webkit'?320:390);
  const context=await testDevice(browser,{...options,viewport:{width,height:844}});
  let fresh;
  const source=fixture(4);
  source.data.equipment[1].name='测试器械1·长名称与排序手柄边距检查';
  source.data.gyms.push({id:'g2',name:'远端馆',city:'南区'});
  source.data.gym_equipment.push({equipment_id:'e2',gym_id:'g2'});
  source.data.equipment.push({id:'cs',type:'cable',name:'Cable Station',brand:'合成'});
  source.data.gym_equipment.push({equipment_id:'cs',gym_id:'g'});
  source.data.actions.push({id:'solo',name:'俯卧撑',type:'other',equipment_id:null,muscle_tags:['chest']});
  source.data.training_ideas=[{id:'idea',name:'既有思路',days:[{id:'day',name:'既有日',items:[]}],future:'keep'}];
  source.data.workouts=[{id:'prior-workout',name:'既有训练',date:'2026-01-01',created_at:1,gym_id:'g',gym_name:'测试馆',elapsed_ms:1000,running_since:null,actions:[{id:'entry',equipment_id:'e0',action_id:'a0',cable_definition_id:null,type:'equipment',name:'A 测试器械0',use:'正握',image:'media/sample.png',unit:'kg',sets:[{id:'set',weight:60,reps:8,unit:'kg',warmup:false,done:true}]}]}];
  source.data.cardio=[{id:'prior-cardio',type:'hiit',date:'2026-01-01',created_at:2,duration_s:1800}];
  const oldBytes=Buffer.from(await (await pack(source)).arrayBuffer());
  try {
    const p=await open(context);
    let page=p;
    const panel=()=>page.locator('dialog[open]').last();
    const btn=(name,scope=page)=>scope.getByRole('button',{name,exact:true}).last();
    const tap=(name,scope=page)=>btn(name,scope).tap();
    const f=(name)=>panel().getByLabel(name,{exact:true}).last();
    const screen=()=>page.locator('#plans-view');
    async function plans(){
      await page.locator('#open-plans:enabled').tap();
      await tap('方案',screen());
    }
    async function restored(bytes){
      await openBackup(page);await pick(page,bytes);await tap('确认导入',panel());await saved(page);
    }
    const read=()=>page.evaluate(()=>new Promise((resolve,reject)=>{
      const req=indexedDB.open('repfolio');req.onerror=()=>reject(req.error);
      req.onsuccess=()=>{const db=req.result,tx=db.transaction('state');
        const get=tx.objectStore('state').get('current');tx.oncomplete=()=>{db.close();resolve(get.result);};
        tx.onabort=()=>reject(tx.error);};
    }));
    const data=async()=>(await read()).data;
    const drafts=async()=>(await data()).training_plans??[];
    const byName=async(name)=>(await drafts()).find(x=>x.name===name);
    const fit=async()=>{
      const prior=page.viewportSize();
      for(const w of [320,390,430]){
        await page.setViewportSize({width:w,height:844});
        assert(await page.evaluate(()=>{
          const el=[...document.querySelectorAll('dialog[open]')].at(-1)||document.querySelector('#plans-view');
          return el.scrollWidth<=el.clientWidth+1&&document.documentElement.scrollWidth<=innerWidth+1;
        }),'plan overflow at '+w);
      }
      await page.setViewportSize(prior);
    };
    async function create(name,gym){
      await tap('新建训练方案',screen());
      await f('方案名称').fill(name);
      if(gym){ await tap('健身房',panel());await tap(gym,panel()); }
      await tap('创建方案',panel());await saved(page);
    }
    const goBack=async()=>{
      const back=screen().locator('.plan-back');
      await back.first().tap();
    };
    const choose=async(eid,uses)=>{
      const row=panel().locator('.row[data-equipment-id="'+eid+'"]');
      await row.waitFor();await row.tap();
      for(const use of uses) await panel().getByRole('checkbox',{name:use,exact:true}).check();
    };
    const row=()=>panel().locator('.row[data-equipment-id]');
    await restored(oldBytes);await plans();
    await tap('新建训练方案',screen());
    assert.equal(await f('方案名称').inputValue(),'');
    await tap('取消',panel());await saved(page);
    assert.deepEqual(await data(),source.data);
    await create('无馆空方案');
    assert.equal((await byName('无馆空方案')).gym_id,null);
    assert.deepEqual((await byName('无馆空方案')).items,[]);
    await tap('＋ 添加训练项',screen());await tap('取消',panel());
    // New-item cancellation must leave the original empty plan intact.
    if(await panel().count()) await tap('取消',panel());
    await saved(page);assert.deepEqual((await byName('无馆空方案')).items,[]);
    await goBack();
    assert.match(await screen().innerText(),/未指定健身房/);
    await tap('新建训练方案',screen());await f('方案名称').fill('无馆空方案');
    assert.match(await panel().innerText(),/同一健身房已有同名方案/);
    assert(await btn('创建方案',panel()).isEnabled());
    await tap('取消',panel());await saved(page);
    assert.equal((await drafts()).length,1);
    const longName='合成很长的场馆专属训练方案'.repeat(8);
    await create(longName,'测试馆 · 北区');
    await fit();
    const shot=async(name)=>{if(process.env.VENUE_PLAN_TOUCH_SHOTS)await page.screenshot({path:process.env.VENUE_PLAN_TOUCH_SHOTS+'/'+browser.browserType().name()+'-'+width+'-'+name+'.png'});};
    let venue=(await byName(longName));assert.equal(venue.gym_id,'g');
    await tap('＋ 添加训练项',screen());
    assert.equal(await row().filter({hasText:'测试器械2'}).count(),0,'other gym machine cannot be chosen');
    assert.equal(await row().filter({hasText:'俯卧撑'}).count(),1,'standalone action belongs to scoped picker');
    assert.equal(await row().filter({hasText:'Generic Cable Station'}).count(),0,'generic cable station not tied to gym');
    await choose('e0',['正握','对握']);await shot('picker');
    await tap('添加 2 个候选',panel());
    assert.equal(await f('热身组').inputValue(),'0');
    assert.equal(await f('正式组').inputValue(),'1');
    await f('热身组').fill('2');await f('正式组').fill('3');await fit();await shot('editor');
    await tap('保存',panel());await saved(page);
    venue=await byName(longName);let [item]=venue.items;
    assert.deepEqual([item.warmup_sets,item.work_sets],[2,3]);assert.equal(item.candidates.length,2);
    const itemId=item.id, [first,second]=item.candidates;
    assert.deepEqual([first.action_id,second.action_id],['a0','b']);
    const detailRows=()=>screen().locator('.venue-item-row');
    await detailRows().first().tap();assert.match(await panel().innerText(),/编辑第 1 项/);
    await tap('＋ 添加候选动作',panel());
    await panel().locator('.row[data-equipment-id=e0]').tap();
    for(const name of ['正握','对握']){
      const check=panel().getByRole('checkbox',{name:new RegExp(name)});assert.equal(await check.isDisabled(),true);
    }
    await tap('取消',panel());
    await f('正式组').fill('7');
    await tap('移除候选动作 2',panel());
    await tap('取消',panel());await tap('放弃修改',panel());await saved(page);
    assert.deepEqual((await byName(longName)).items,[item]);
    await detailRows().first().tap();
    await tap('移除候选动作 2',panel());await tap('移除候选动作 1',panel());
    await tap('保存',panel());
    assert.match(await panel().innerText(),/至少保留一个候选动作/);
    assert.deepEqual((await byName(longName)).items,[item]);
    await tap('取消',panel());await tap('放弃修改',panel());await saved(page);
    await detailRows().first().tap();
    await tap('移除候选动作 2',panel());await tap('＋ 添加候选动作',panel());
    await choose('cs',['面拉']);await tap('添加 1 个候选',panel());
    await tap('保存',panel());await saved(page);
    const changed=(await byName(longName)).items[0];assert.equal(changed.id,itemId);
    assert.deepEqual(changed.candidates[0],first);assert.equal(changed.candidates[1].equipment_id,'cs');
    assert(changed.candidates[1].cable_definition_id);
    await tap('＋ 添加训练项',screen());await choose('e1',['正握']);
    await panel().locator('.row[data-equipment-id=""]').filter({hasText:'俯卧撑'}).tap();
    await tap('添加 2 个候选',panel());await f('正式组').fill('2');await tap('保存',panel());await saved(page);
    let before=(await byName(longName)).items;
    assert.deepEqual(before[1].candidates.map(c=>c.action_id),['a1','solo']);
    await tap('排序',screen());
    const sorted=()=>panel().locator('.venue-sort-row');
    const ordinals=()=>sorted().locator('.venue-sort-ordinal').allTextContents();
    const identities=()=>sorted().locator('.venue-candidate-copy > small:first-of-type').allTextContents();
    assert.deepEqual(await ordinals(),['01','02']);
    assert.deepEqual(await sorted().locator('.venue-candidate-copy > strong').allTextContents(),['正握','正握']);
    assert.deepEqual(await identities(),['A 测试器械0','B '+source.data.equipment[1].name]);
    assert.deepEqual(await sorted().locator('.venue-sort-more').allTextContents(),['另有 1 个候选','另有 1 个候选']);
    const grips=await sorted().locator('.gym-sort-grip').evaluateAll(nodes=>nodes.map(e=>e.getAttribute('aria-label')));
    assert.match(grips[0],/第 1 项.*正握.*测试器械0/);assert.match(grips[1],/第 2 项.*正握.*测试器械1/);
    await fit();await shot('sort');
    await panel().locator('.gym-sort-grip').first().press('ArrowDown');
    await page.waitForFunction(()=>document.querySelector('dialog[open]')?.ariaBusy==='false');
    assert.deepEqual(await ordinals(),['01','02']);
    assert.deepEqual(await identities(),['B '+source.data.equipment[1].name,'A 测试器械0']);
    const afterGrips=await sorted().locator('.gym-sort-grip').evaluateAll(nodes=>nodes.map(e=>e.getAttribute('aria-label')));
    assert.match(afterGrips[0],/第 1 项.*测试器械1/);assert.match(afterGrips[1],/第 2 项.*测试器械0/);
    await tap('完成',panel());await saved(page);
    assert.deepEqual((await byName(longName)).items,before.toReversed());
    await shot('detail');await goBack();await shot('list');await screen().locator('.venue-plan-row').filter({hasText:longName}).tap();
    if(process.env.VENUE_PLAN_TOUCH_SHOTS){
      await tap('方案操作',screen());await tap('编辑方案',panel());await f('方案名称').fill('推 · 胸优先');await tap('保存',panel());await saved(page);
      await shot('normal-detail');await detailRows().last().tap();await shot('normal-existing-editor');
      await tap('＋ 添加候选动作',panel());await shot('normal-picker');await tap('取消',panel());await tap('取消',panel());await saved(page);
      await goBack();await shot('normal-list');await screen().locator('.venue-plan-row').filter({hasText:'推 · 胸优先'}).tap();
      await tap('方案操作',screen());await tap('编辑方案',panel());await f('方案名称').fill(longName);await tap('保存',panel());await saved(page);
    }
    // The previous data, old IDs, future fields and original bytes must survive.
    const savedPlan=await exportBackup(page);const {training_plans,...other}=savedPlan.snapshot.data;
    assert.deepEqual(other,source.data);
    assert.deepEqual(await savedPlan.snapshot.media.get('media/sample.png').arrayBuffer(),await source.media.get('media/sample.png').arrayBuffer());
    assert.equal(savedPlan.snapshot.manifest.counts.training_plans,2);
    await disconnect(context);
    try{await page.reload();await page.locator('#open-plans:enabled').waitFor();await plans();
      await screen().locator('.venue-plan-row').filter({hasText:longName}).tap();await fit();
      assert.deepEqual((await byName(longName)).items,before.toReversed());
    }finally{await connect(context);}
    fresh=await testDevice(browser,{...options,viewport:{width,height:844}});
    page=await open(fresh);await restored(savedPlan.bytes);await plans();
    await screen().locator('.venue-plan-row').filter({hasText:longName}).tap();
    assert.deepEqual(await drafts(),training_plans);
    await tap('方案操作',screen());await tap('编辑方案',panel());
    await tap('健身房',panel());await tap('未指定健身房',panel());await tap('保存',panel());
    if(await panel().count()&&await btn('确认',panel()).isVisible())await tap('确认',panel());
    await saved(page);
    assert.equal((await byName(longName)).gym_id,null);
    assert.deepEqual((await byName(longName)).items,before.toReversed());
    await tap('＋ 添加训练项',screen());assert.equal(await row().filter({hasText:'测试器械2'}).count(),1);
    await tap('取消',panel());if(await panel().count())await tap('取消',panel());await saved(page);
    await detailRows().first().tap();await tap('删除训练项',panel());
    await tap('取消',panel());await tap('取消',panel());await saved(page);
    assert.deepEqual((await byName(longName)).items,before.toReversed());
    await detailRows().first().tap();await tap('删除训练项',panel());await tap('删除训练项',panel());await saved(page);
    assert.deepEqual((await byName(longName)).items,[before[0]]);
    await tap('方案操作',screen());await tap('删除训练方案',panel());
    await tap('取消',panel());if(await panel().count())await tap('关闭',panel());await saved(page);
    assert(await byName(longName));
    await tap('方案操作',screen());await tap('删除训练方案',panel());await tap('删除训练方案',panel());await saved(page);
    assert.equal(await byName(longName),undefined);assert.equal((await drafts()).length,1);
    const final=await exportBackup(page);
    const {training_plans: remaining,...unchanged}=final.snapshot.data;
    assert.deepEqual(unchanged,source.data);assert.equal(remaining[0].name,'无馆空方案');
    assert.deepEqual(await final.snapshot.media.get('media/sample.png').arrayBuffer(),await source.media.get('media/sample.png').arrayBuffer());
    // A different app surface (or an older v8 reader) can unlink/remove a
    // catalog owner without knowing about plans. Exercise actual persisted
    // catalog mutations with the same storage and model APIs, then reopen UI.
    page=p;
    const originalPlans=await drafts();
    async function catalogChange(kind,id){
      await page.evaluate(async({kind,id})=>{
        const {load,edit}=await import('/storage.js');
        const {remove,linkEquipment}=await import('/model.js');
        await edit(await load(),d=>{
          if(kind==='unlink')linkEquipment(d,'g',new Set(['e1','e3','cs']));
          else remove(d,kind,id);
        });
      },{kind,id});
      await page.reload();await page.locator('#open-plans:enabled').waitFor();
      await plans();await screen().locator('.venue-plan-row').filter({hasText:longName}).tap();
      assert.deepEqual(await drafts(),originalPlans,'catalog mutations never cascade to plan data');
    }
    await catalogChange('unlink','e0');
    assert.match(await screen().innerText(),/不再属于本馆|未关联|不属于/);
    await catalogChange('equipment','e0');
    assert.match(await screen().innerText(),/不可用|已删除/);
    await catalogChange('gyms','g');
    assert.match(await screen().innerText(),/已删除|不可用/);
    // Preserved stale candidate remains visible and editable, even after removal.
    await detailRows().last().tap();
    assert.match(await panel().innerText(),/不可用|已删除/);
    await tap('移除候选动作 1',panel());await tap('保存',panel());await saved(page);
    assert.equal((await byName(longName)).items.at(-1).candidates.length,1);
    console.log('Venue plans: scoped and standalone candidates, shared sets, draft cancellation, reorder, deletion, offline and ZIP restore',width);
  }finally{await fresh?.close();await context.close();}
}
