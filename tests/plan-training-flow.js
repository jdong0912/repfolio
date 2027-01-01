import assert from 'node:assert/strict';
import { launchFixture } from './plan-training-fixture.js';
import { pack } from '../app/archive.js';
import { testDevice } from './test-device.js';
import { localWorkoutDate } from '../app/workout-model.js';

export async function planTrainingFlow({browser,options,open,openBackup,pick,saved,exportBackup,disconnect,connect}) {
  const context=await testDevice(browser,{...options,viewport:{width:390,height:844}});
  const seed=launchFixture();
  // Many training items with a normal overview must not push Start below
  // the first screen. This is separate from the extreme-name fixture.
  const source=seed.data.training_plans[0];
  seed.data.training_plans.push({id:'long-list',name:'Long list',gym_id:'g',gym_name:'测试馆',
    items:Array.from({length:12},(_,i)=>({id:'long-list-'+i,warmup_sets:1,work_sets:2,
      candidates:[{...structuredClone(source.items[0].candidates[0]),id:crypto.randomUUID()}]}))});
  const zip=Buffer.from(await(await pack(seed)).arrayBuffer());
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
    async function startPicker(){if(!await btn('新建训练').isVisible())await page.locator('#open-records').tap();await tap('新建训练');await tap('按方案训练');await preview().waitFor();}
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
    const planScreen=page.locator('#plans-view'),start=()=>btn('开始训练',planScreen);
    const viewportBefore=page.viewportSize();
    const luminance=css=>{
      const values=css.match(/\d+/g).slice(0,3).map(x=>Number(x)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
      return values[0]*.2126+values[1]*.7152+values[2]*.0722;
    };
    const contrast=(a,b)=>{const l=[luminance(a),luminance(b)].sort((x,y)=>y-x);return(l[0]+.05)/(l[1]+.05);};
    async function detailGeometry(id,requireFirstScreen=true){
      const box=await planScreen.evaluate(root=>{
        const rect=n=>n.getBoundingClientRect().toJSON();
        const action=root.querySelector('.venue-start-workout'),intro=root.querySelector('.plan-day-intro'),
          tools=root.querySelector('.plan-section.venue-detail-columns'),content=root.closest('main'),style=getComputedStyle(action);
        return {action:rect(action),intro:rect(intro),tools:rect(tools),content:rect(content),
          one:root.querySelectorAll('.venue-start-workout').length===1,
          order:action.previousElementSibling===intro&&action.nextElementSibling===tools,
          position:style.position,background:style.backgroundColor,color:style.color,radius:style.borderRadius,
          opacity:style.opacity,overflow:root.scrollWidth-root.clientWidth,global:document.documentElement.scrollWidth-innerWidth};
      });
      const info=id+' '+page.viewportSize().width+'x'+page.viewportSize().height;
      assert(box.one&&box.order&&box.position==='static',info+' one naturally scrolling Start after intro/before items');
      assert(box.action.top>=box.intro.bottom-1&&box.action.bottom<=box.tools.top+1,info+' button vertically ordered');
      assert(Math.abs(box.action.left-box.intro.left)<=1&&Math.abs(box.action.width-box.intro.width)<=1,info+' full width');
      assert(box.action.height>=48&&box.radius==='14px'&&box.opacity==='1'&&box.overflow<=1&&box.global<=1,info+' original target and no overflow');
      assert.equal(box.background,id==='empty'?'rgb(243, 244, 247)':'rgb(234, 240, 255)');
      assert.equal(box.color,id==='empty'?'rgb(101, 108, 121)':'rgb(34, 90, 244)');
      assert(contrast(box.background,box.color)>=4.5,info+' text contrast');
      assert.equal(await start().isDisabled(),id==='empty');
      if(requireFirstScreen)assert(box.action.top>=box.content.top&&box.action.bottom<=box.content.bottom+1,info+' Start entirely visible on first entry');
      return box;
    }
    // First entry, multiple phone widths, short/long/empty plans; exact
    // ordinary scroll position, no duplicate and no writes until launch.
    await page.locator('#open-gyms').tap();await page.locator('.gym-row[data-gym-id="g"]').tap();
    await tap('训练方案 · 4',panel());await panel().locator('.venue-plan-row[data-id="bound"]').tap();
    await start().tap();await preview().waitFor();await tap('取消',preview());
    await tap('‹ 场馆方案',planScreen);await tap('返回',panel());await tap('关闭',panel());await unchanged();
    await page.locator('#open-plans:enabled').tap();
    for(const id of ['any','long-list','empty']){
      await planScreen.locator('[data-id="'+id+'"]').tap();
      for(const [width,height] of [[320,568],[320,844],[390,844],[430,932]]){
        await page.setViewportSize({width,height});
        await page.locator('#content').evaluate(n=>{n.scrollTop=0;});
        await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
        const before=await detailGeometry(id);
        if(id==='long-list'){
          await shot('start-top-'+width+'x'+height);
          await page.locator('#content').evaluate(n=>{n.scrollTop=n.scrollHeight;});
          const scrolled=await start().boundingBox();
          assert(scrolled.y+scrolled.height<=before.content.top+1,'long list must scroll Start away; no sticky action');
          await page.locator('#content').evaluate(n=>{n.scrollTop=0;});
          await detailGeometry(id);
        }
      }
      if(id!=='empty'){
        await start().tap();await preview().waitFor();
        assert(await btn('创建训练',preview()).isEnabled(),'existing single-candidate preview intact');
        await tap('取消',preview());await preview().waitFor({state:'hidden'});
        assert(await planScreen.isVisible(),'cancel stays on same plan');
      }
      await unchanged();
      await tap('‹ 方案',planScreen);
    }
    // Pathological legal title/location can fill the first screen, but Start
    // still follows their complete overview, scrolls into view, and works.
    await planScreen.locator('[data-id=long]').tap();
    await page.setViewportSize({width:320,height:568});
    await detailGeometry('long',false);await start().scrollIntoViewIfNeeded();
    await start().tap();await preview().waitFor();await tap('取消',preview());await preview().waitFor({state:'hidden'});
    await unchanged();await tap('‹ 方案',planScreen);await page.setViewportSize(viewportBefore);
    console.log('Plan Start: short/long-list/empty first screen and extreme heading reachability, four viewports, contrast, natural scroll and no writes passed');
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
    // Replace one item in the real plan-launched training, with a partial
    // session, a duplicate original use, and a candidate outside the gym.
    const target=editor().locator('[data-workout-action="'+first.actions[0].id+'"]');
    if(await target.locator('.workout-action-header .row').getAttribute('aria-expanded')!=='true')
      await target.locator('.workout-action-header .row').tap();
    await target.getByRole('radio',{name:'lb',exact:true}).check();
    const idle=()=>editor().locator('.workout-save-mark[data-state=idle]').waitFor({state:'attached'});
    await idle();
    await target.getByLabel('第 1 组重量',{exact:true}).fill('42.5');
    await target.getByLabel('第 1 组次数',{exact:true}).fill('10');
    await idle();await tap('第 1 组完成',target);await idle();
    const beforeReplace=await read(),beforeWorkout=beforeReplace.data.workouts.at(-1);
    const oldThumb=await target.locator('.thumb img').evaluate(async img=>{await img.decode();return {src:img.src,width:img.naturalWidth};});
    assert.equal(oldThumb.width,24);
    await page.evaluate(()=>{
      const revoke=URL.revokeObjectURL, revoked=[];
      URL.revokeObjectURL=function(value){revoked.push(value);return revoke.call(this,value);};
      window.replacementURLProbe={revoked,stop(){URL.revokeObjectURL=revoke;}};
    });
    const replace=()=>page.locator('dialog.workout-picker[open]');
    const candidate=id=>replace().locator('.row[data-equipment-id="'+id+'"]');
    const submitReplace=()=>replace().locator('.workout-picker-footer .primary');
    const openReplace=async()=>{await tap('替换动作',target);await replace().waitFor();};
    for(const width of [440,320]){
      await page.setViewportSize({width,height:width===440?956:568});
      assert(await target.locator('.workout-movement-footer').evaluate(footer=>{
        const [add,replace]=[...footer.children].map(n=>n.getBoundingClientRect());
        return add.height>=44&&replace.height>=44&&add.right<=replace.left&&
          Math.abs(add.top-replace.top)<=1&&replace.right<=footer.getBoundingClientRect().right+1;
      }),'replacement and add controls retain separate targets at '+width);
      await openReplace();
      assert(await submitReplace().isDisabled());
      assert(await replace().getByRole('button',{name:'清除健身房'}).isVisible());
      assert.equal(await candidate('e2').count(),0,'initial gym filters unlinked equipment');
      await candidate('e0').tap();
      assert(await replace().getByRole('checkbox',{name:'正握 已在本次训练',exact:true}).isDisabled());
      await candidate('e1').tap();
      assert(await candidate('e1').locator('xpath=..').getByRole('checkbox').isDisabled());
      await candidate('e3').tap();
      await candidate('e3').locator('xpath=..').getByRole('checkbox').check();
      assert(await submitReplace().isEnabled());
      await tap('清除健身房',replace());
      await candidate('e2').tap();
      await candidate('e2').locator('xpath=..').getByRole('checkbox').check();
      assert.equal(await replace().locator('.workout-use-option.is-selected').count(),1);
      if(width===440){
        await tap('取消',replace());await replace().waitFor({state:'hidden'});
        assert.deepEqual(await read(),beforeReplace,'cancel never writes');
      }else{
        await submitReplace().tap();await replace().waitFor({state:'hidden'});
        await idle();
      }
    }
    const afterReplace=await read();
    const expected=structuredClone(beforeReplace.data);
    Object.assign(expected.workouts.at(-1).actions[0],{
      equipment_id:'e2',action_id:'a2',name:'A 测试器械2',use:'正握',image:'media/sample.png',
    });
    assert.deepEqual(afterReplace.data,expected,'only the targeted movement snapshot changes');
    const newThumb=await target.locator('.thumb img').evaluate(async (img, old)=>{
      await img.decode();
      const probe=window.replacementURLProbe;
      const released=probe.revoked.includes(old);
      probe.stop();delete window.replacementURLProbe;
      return {src:img.src,width:img.naturalWidth,released};
    },oldThumb.src);
    assert.equal(newThumb.width,192,'replacement must render the new photo bytes, not a cached old image');
    assert.notEqual(newThumb.src,oldThumb.src);
    assert(newThumb.released,'genuine replacement releases the old URL');

    assert.equal(await target.locator('.workout-action-header .row').getAttribute('aria-expanded'),'true');
    assert.equal(await target.getByLabel('第 1 组重量',{exact:true}).inputValue(),'42.5');
    assert.equal(await btn('第 1 组完成',target).getAttribute('aria-pressed'),'true');
    await page.setViewportSize(initialSize);
    console.log('Plan-launched workout replacement: gym filter, single selection, exact sets, cancellation and 320/440 layout passed');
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
      await peer.getByRole('button',{name:'按方案训练',exact:true}).tap();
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
