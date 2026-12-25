import assert from 'node:assert/strict';
import { launchFixture } from './plan-training-fixture.js';
import { pack } from '../app/archive.js';
import { testDevice } from './test-device.js';
import { localWorkoutDate } from '../app/workout-model.js';

export async function planTrainingFlow({browser,options,open,openBackup,pick,saved,exportBackup,disconnect,connect}) {
  const context=await testDevice(browser,{...options,viewport:{width:390,height:844}});
  const seed=launchFixture(),zip=Buffer.from(await (await pack(seed)).arrayBuffer());
  let fresh;
  try {
    const page=await open(context);
    const panel=()=>page.locator('dialog[open]').last();
    const preview=()=>page.locator('dialog.plan-training-picker[open]');
    const btn=(name,scope=page)=>scope.getByRole('button',{name,exact:true}).last();
    const tap=(name,scope=page)=>btn(name,scope).tap();
    const editor=()=>page.locator('#records-view.workout-open');
    const read=()=>page.evaluate(()=>new Promise((resolve,reject)=>{
      const q=indexedDB.open('repfolio');q.onerror=()=>reject(q.error);q.onsuccess=()=>{const db=q.result,tx=db.transaction('state'),get=tx.objectStore('state').get('current');
        tx.oncomplete=()=>{db.close();resolve(get.result);};tx.onabort=()=>reject(tx.error);};
    }));
    await openBackup(page);await pick(page,zip);await tap('确认导入',panel());await saved(page);
    const base=await read();
    const unchanged=async()=>assert.deepEqual(await read(),base,'canceled/blocked launch must not write');
    async function startPicker(){if(!await btn('新建训练').isVisible())await page.locator('#open-records').tap();await tap('新建训练');await tap('基于方案');await preview().waitFor();}
    const pickPlan=id=>preview().locator('[data-plan-id="'+id+'"]').tap();
    const choice=(row,id)=>preview().locator('.plan-training-item').nth(row).locator('input[value="'+id+'"]');
    const explicit=()=>choice(1,seed.data.training_plans[0].items[1].candidates[1].id);
    async function fit() {
      const prior=page.viewportSize();
      for(const width of [320,390,430]){
        await page.setViewportSize({width,height:844});
        assert(await preview().evaluate(p=>p.scrollWidth<=p.clientWidth+1&&p.querySelector('.workout-picker-list').scrollWidth<=p.querySelector('.workout-picker-list').clientWidth+1),'plan launch overflow '+width);
      }
      await page.setViewportSize(prior);
    }
    const shot=async n=>{if(process.env.PLAN_TRAINING_SHOTS)await page.screenshot({path:process.env.PLAN_TRAINING_SHOTS+'/'+browser.browserType().name()+'-'+n+'.png'});};
    await startPicker();await fit();await shot('plans');
    assert(await preview().locator('[data-plan-id=empty]').isDisabled());
    await pickPlan('long');
    const prior=page.viewportSize();
    for(const [width,height] of [[320,568],[320,844],[390,844],[430,844]]){
      await page.setViewportSize({width,height});
      const dims=await preview().evaluate(p=>{
        const list=p.querySelector('.workout-picker-list'),foot=p.querySelector('.workout-picker-footer');
        return {height:list.clientHeight,bottom:foot.getBoundingClientRect().bottom,viewport:innerHeight,
          contextInList:list.contains(p.querySelector('.plan-training-context')),
          scrolls:list.scrollHeight>list.clientHeight,horizontal:list.scrollWidth<=list.clientWidth+1};
      });
      assert(dims.contextInList&&dims.height>100&&dims.bottom<=dims.viewport+1&&(height!==568||dims.scrolls)&&dims.horizontal,'long launch context crowds or clips actions '+width+'x'+height+': '+JSON.stringify(dims));
      await preview().locator('.plan-training-item').scrollIntoViewIfNeeded();
      assert(await btn('创建训练',preview()).isEnabled());
      const box=await btn('创建训练',preview()).boundingBox();
      assert(box.y>=0&&box.y+box.height<=height+1);
    }
    await page.setViewportSize(prior);
    await tap('返回',preview());
    for(const id of ['or-unlinked','or-deleted']){
      await pickPlan(id);
      assert.equal(await preview().locator('input[type=radio]:checked').count(),0,'original OR must never be automatically selected');
      assert(await btn('创建训练',preview()).isDisabled());
      await preview().locator('input[type=radio]').first().check();
      assert(await btn('创建训练',preview()).isEnabled());
      await tap('返回',preview());
    }
    await pickPlan('unavailable');assert(await btn('创建训练',preview()).isDisabled());
    assert.match(await preview().innerText(),/没有可用候选动作/);await tap('返回',preview());
    await pickPlan('deleted-gym');assert(await btn('创建训练',preview()).isDisabled());
    await preview().getByRole('checkbox').check();assert(await btn('创建训练',preview()).isEnabled());
    await tap('返回',preview());await pickPlan('bound');await fit();
    const initialSize=page.viewportSize();
    for(const width of [320,390,430]){
      await page.setViewportSize({width,height:844});
      const geometry=await preview().locator('.plan-training-choice .thumb').evaluateAll(async thumbs=>{
        await Promise.all(thumbs.flatMap(t=>[...t.querySelectorAll('img')]).map(img=>img.decode()));
        return thumbs.map(t=>{
          const img=t.firstElementChild,a=t.getBoundingClientRect(),b=img.getBoundingClientRect();
          return {width:img.naturalWidth??0,height:img.naturalHeight??0,source:img.getAttribute('src')??'svg',
            fits:b.left>=a.left-1&&b.top>=a.top-1&&b.right<=a.right+1&&b.bottom<=a.bottom+1,
            centered:Math.abs((a.left+a.right)-(b.left+b.right))<=1&&Math.abs((a.top+a.bottom)-(b.top+b.bottom))<=1,
            contain:img.tagName.toLowerCase()==='svg'||getComputedStyle(img).objectFit==='contain'};
        });
      });
      assert(geometry.every(g=>g.fits&&g.centered&&g.contain),'thumbnail clipped or off-center at '+width+': '+JSON.stringify(geometry));
      assert(geometry.some(g=>g.width===24&&g.height===96)&&geometry.some(g=>g.width===96&&g.height===24)&&geometry.some(g=>g.source.endsWith('.svg')));
    }
    await page.setViewportSize(initialSize);await shot('preview');
    assert.equal(await preview().locator('input[type=radio]:checked').count(),4);
    assert.equal(await preview().locator('input[type=radio]:disabled').count(),1);
    assert(await btn('创建训练',preview()).isDisabled());
    await explicit().check();assert(await btn('创建训练',preview()).isEnabled());
    await tap('返回',preview());await tap('取消',preview());await preview().waitFor({state:'hidden'});await unchanged();

    await startPicker();await pickPlan('bound');await explicit().check();
    await btn('创建训练',preview()).evaluate(node=>{node.click();node.click();});
    await editor().waitFor();await shot('training');
    assert.match(await editor().innerText(),/Push/);assert.match(await editor().innerText(),/测试馆/);
    assert.equal(await editor().locator('.workout-time').innerText(),'00:00');
    assert(await btn('开始训练计时',editor()).isVisible());
    const built=await read();
    assert.equal(built.data.workouts.length,2,'double tap creates exactly one');
    assert.deepEqual(built.data.training_plans,seed.data.training_plans);
    assert.deepEqual(built.data.workouts[0],seed.data.workouts[0]);
    const first=built.data.workouts.at(-1);
    assert.equal(first.date,localWorkoutDate());assert.equal(first.name,'Push');assert.equal(first.gym_id,'g');
    assert.equal(first.running_since,null);assert.equal(first.elapsed_ms,0);
    assert.deepEqual(first.actions.map(a=>a.sets.map(s=>s.warmup)),[[true,true,false,false,false],[true,false,false],[false],[],[false]]);
    assert.equal(first.actions[1].equipment_id,'e1');
    assert.equal(first.actions[0].action_id,first.actions[2].action_id);
    assert.notEqual(first.actions[0].id,first.actions[2].id);
    assert(first.actions.every(a=>a.sets.every(s=>!s.done&&s.weight===null&&s.reps===null)));
    await tap('开始训练计时',editor());
    await btn('停止训练计时',editor()).waitFor();
    await tap('返回训练记录',editor());
    await page.locator('#open-plans:enabled').tap();await tap('方案',page.locator('#plans-view'));
    await page.locator('#plans-view [data-id=any]').tap();await shot('plan-detail');
    await tap('开始训练',page.locator('#plans-view'));await preview().waitFor();
    assert(await btn('创建训练',preview()).isEnabled(),'single candidate is preselected');
    await tap('取消',preview());
    assert(await page.locator('#plans-view').isVisible(),'cancel stays in plan detail');
    // An injected IDB failure must leave the plan and other timer untouched,
    // keep the draft open and allow an explicit retry.
    const before=await read();
    await tap('开始训练',page.locator('#plans-view'));await preview().waitFor();
    await page.evaluate(()=>{
      const old=IDBObjectStore.prototype.put;
      window.restorePlanPut=()=>{IDBObjectStore.prototype.put=old;};
      IDBObjectStore.prototype.put=function(...args){
        if(this.name==='state')throw new DOMException('test quota','QuotaExceededError');
        return old.apply(this,args);
      };
    });
    await tap('创建训练',preview());
    await preview().locator('.error:not(:empty)').waitFor();
    assert.deepEqual(await read(),before);assert(await preview().isVisible());
    await page.evaluate(()=>window.restorePlanPut());
    await tap('创建训练',preview());await editor().waitFor();
    let finished=await read(),second=finished.data.workouts.at(-1);
    assert.equal(finished.data.workouts.length,3);
    assert.equal(second.name,'Unbound');assert.equal(second.gym_id,null);assert.equal(second.gym_name,'');
    assert.equal(second.running_since,null);assert.equal(second.actions[0].equipment_id,'e2');
    assert.equal(finished.data.workouts.find(w=>w.id===first.id).running_since,before.data.workouts.find(w=>w.id===first.id).running_since);
    assert.deepEqual(finished.data.training_plans,seed.data.training_plans);
    // A preview in another tab may be stale. An ordinary edit to the created
    // workout never updates its source; the stale launch fails atomically.
    const peer=await open(context);
    try {
      await peer.bringToFront();
      await peer.locator('#open-records').tap();
      await peer.getByRole('button',{name:'新建训练',exact:true}).tap();
      await peer.getByRole('button',{name:'基于方案',exact:true}).tap();
      const pp=peer.locator('dialog.plan-training-picker[open]');
      await pp.locator('[data-plan-id=any]').tap();
      await page.bringToFront();
      await tap('编辑训练名称',editor());
      await panel().getByLabel('训练名称',{exact:true}).fill('一次实际训练的改名');
      await tap('保存',panel());await panel().waitFor({state:'hidden'});
      finished=await read();
      assert.equal(finished.data.workouts.at(-1).name,'一次实际训练的改名');
      assert.deepEqual(finished.data.training_plans,seed.data.training_plans);
      await peer.bringToFront();
      await pp.getByRole('button',{name:'创建训练',exact:true}).tap();
      await pp.getByText('资料已在其他窗口更新，请重新打开后再试',{exact:true}).waitFor();
      assert.deepEqual(await read(),finished,'stale peer cannot append or overwrite');
    }finally{await peer.close();await page.bringToFront();}
    await tap('返回训练记录',editor());await disconnect(context);await page.reload();await btn('新建训练').waitFor();
    assert.deepEqual(await read(),finished);await connect(context);
    const exported=await exportBackup(page);assert.deepEqual(exported.snapshot.data,finished.data);
    // Old data + new ordinary workout graph round-trips through actual UI.
    fresh=await testDevice(browser,{...options,viewport:{width:320,height:844}});
    const restore=await open(fresh);
    await openBackup(restore);await pick(restore,exported.bytes);await restore.getByRole('button',{name:'确认导入'}).tap();await saved(restore);
    const round=await exportBackup(restore);assert.deepEqual(round.snapshot.data,finished.data);
    for(const [key,blob] of exported.snapshot.media)assert.deepEqual(await round.snapshot.media.get(key).arrayBuffer(),await blob.arrayBuffer());
    console.log('phase3 plan launch: two entries, OR, exact sets, cancel, double tap, quota rollback, peer conflict, timer isolation, offline and backup passed');
  } finally {await connect(context);await fresh?.close();await context.close();}
}
