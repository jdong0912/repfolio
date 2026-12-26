import assert from 'node:assert/strict';
import { fixture } from './fixture.js';
import { pack } from '../app/archive.js';
import { selectIdea } from '../app/plan-model.js';
import { testDevice } from './test-device.js';

// A real old-v8 ZIP, with current idea different from the first idea,
// existing detached plan, future fields, media and workout history.
export async function venueFromIdeaFlow({browser,options,open,openBackup,pick,saved,exportBackup,disconnect,connect}) {
  const width=Number(process.env.VENUE_PLAN_TOUCH_WIDTH)||(browser.browserType().name()==='webkit'?320:390);
  const context=await testDevice(browser,{...options,viewport:{width,height:844}});
  let fresh;
  const seed=fixture(4), data=seed.data;
  data.gyms.push({id:'g2',name:'另一馆',city:'南区'});
  data.gym_equipment.push({gym_id:'g2',equipment_id:'e2'});
  data.actions.push({id:'solo',name:'俯卧撑',type:'other',equipment_id:null,muscle_tags:['chest']});
  data.equipment.push({id:'cs',type:'cable',name:'Cable Station',brand:'合成'});
  data.gym_equipment.push({gym_id:'g',equipment_id:'cs'});
  const longRef='肩胛后缩与全肩伸'.repeat(9);
  const strength=(id,directions,warmup_sets=0,work_sets=1)=>({id,kind:'strength',directions:directions.map(([name,part],i)=>({id:id+'-d'+i,name,part})),warmup_sets,work_sets});
  const first=strength('slot1',[['正握','chest'],['夹胸','chest']],2,3);
  const second=strength('slot2',[[longRef,'back'],['肩伸划船','back']],1,2);
  data.training_ideas=[
    {id:'other',name:'备用思路',days:[{id:'alt-day',name:'备用训练日',items:[strength('alt-slot',[['任意','chest']])]}]},
    {id:'primary',name:'当前思路',days:[
      {id:'empty-day',name:'空训练日',items:[]},
      {id:'cardio-day',name:'有氧日',items:[{id:'cardio-slot',kind:'cardio',name:'有氧',minutes:30}]},
      {id:'conditioning-day',name:'心肺日',items:[{id:'conditioning',kind:'conditioning',name:'心肺',minutes:25}]},
      {id:'mixed-day',name:'混合日',items:[strength('mixed-strength',[['推胸','chest']]),{id:'mixed-time',kind:'conditioning',name:'间歇',minutes:10}]},
      {id:'strength-day',name:'Push',items:[first,second]},
      {id:'visual-day',name:'六项展示',items:[
        strength('vis1',[['平推主项','chest']],2,3),strength('vis2',[['上斜推','chest']],1,2),
        strength('vis3',[['夹胸','chest'],['下斜推','chest']],0,2),strength('vis4',[['侧平举','side_delts']],0,3),
        strength('vis5',[['三头','triceps']],0,3),strength('vis6',[['面拉','rear_delts']],0,1)]}
    ]},
    {id:'empty-idea',name:'无训练日思路',days:[]},
  ];
  selectIdea(data,'primary');
  data.training_plans=[{id:'prior-plan',name:'原有独立方案',gym_id:null,gym_name:'',items:[]}];
  data.workouts=[{id:'prior-workout',name:'原有训练',date:'2026-01-01',created_at:1,gym_id:'g',gym_name:'测试馆',elapsed_ms:1000,running_since:null,actions:[]}];
  data.cardio=[{id:'prior-cardio',type:'hiit',date:'2026-01-01',created_at:2,duration_s:1800}];
  const bytes=Buffer.from(await (await pack(seed)).arrayBuffer());
  try {
    let page=await open(context);
    const panel=()=>page.locator('dialog[open]').last();
    const draft=()=>page.locator('dialog.venue-idea-draft[open]');
    const screen=()=>page.locator('#plans-view');
    const button=(name,scope=page)=>scope.getByRole('button',{name,exact:true}).last();
    const tap=(name,scope=page)=>button(name,scope).tap();
    const field=name=>panel().getByLabel(name,{exact:true}).last();
    const rows=()=>draft().locator('.venue-draft-row');
    const progress=()=>draft().locator('.venue-draft-progress');
    async function restore(zip){await openBackup(page);await pick(page,zip);await tap('确认导入',panel());await saved(page);}
    async function plans(){await page.locator('#open-plans:enabled').tap();await tap('方案',screen());}
    async function start(){await tap('新建训练方案',screen());await tap('基于思路创建',panel());}
    async function select(name,choice){
      await tap(name,panel());
      if(name==='健身房'){
        // The city now occupies its own line; the exact full gym identity
        // remains the button's accessible name.
        await panel().getByRole('button',{name:choice,exact:true}).tap();
      }else await panel().locator('.menu').filter({hasText:choice}).first().tap();
    }
    async function read(){
      return page.evaluate(()=>new Promise((resolve,reject)=>{
        const req=indexedDB.open('repfolio');req.onerror=()=>reject(req.error);
        req.onsuccess=()=>{const db=req.result,tx=db.transaction('state'),get=tx.objectStore('state').get('current');
          tx.oncomplete=()=>{db.close();resolve(get.result);};tx.onabort=()=>reject(tx.error);};
      }));
    }
    async function fit() {
      const prior=page.viewportSize();
      try{
        for(const w of [320,390,430]){
          await page.setViewportSize({width:w,height:844});
          assert(await panel().evaluate(e=>e.scrollWidth<=e.clientWidth+1&&document.documentElement.scrollWidth<=innerWidth+1),
            'from-idea layout overflow at '+w);
        }
      }finally{await page.setViewportSize(prior);}
    }
    const shot=async(name)=>{
      if(!process.env.VENUE_PLAN_TOUCH_SHOTS)return;
      const prior=page.viewportSize();
      try{
        for(const w of ['menu','setup','draft-empty','editor-or','long-reference','draft-complete','six-slot-draft'].includes(name)?[320,390,430]:[width]){
          await page.setViewportSize({width:w,height:844});
          await page.screenshot({path:process.env.VENUE_PLAN_TOUCH_SHOTS+'/'+browser.browserType().name()+'-'+w+'-from-idea-'+name+'.png'});
        }
      }finally{await page.setViewportSize(prior);}
    };
    const assertProgress=async n=>{
      assert.match(await progress().innerText(),new RegExp(n+'\\s*/\\s*2\\s*已选'));
      assert.equal(await button('保存方案',draft()).isEnabled(),n===2);
    };
    async function setup(name='Push',gym='测试馆 · 北区'){
      await start();await select('训练日','Push');
      assert.equal(await field('方案名称').inputValue(),'Push');
      if(gym)await select('健身房',gym);
      if(name!=='Push')await field('方案名称').fill(name);
      await tap('继续编排',panel());await draft().waitFor();
    }
    const itemOpen=async n=>{await rows().nth(n-1).tap();await panel().getByRole('heading',{name:new RegExp('第 '+n+' 项')}).waitFor();};
    async function pickMachine(id,uses){
      await tap('＋ 添加候选动作',panel());
      const machine=panel().locator('.row[data-equipment-id="'+id+'"]');
      await machine.tap();
      for(const use of uses)await panel().getByRole('checkbox',{name:use,exact:true}).check();
      await tap('添加 '+uses.length+' 个候选',panel());
    }
    async function pickSolo(){
      await tap('＋ 添加候选动作',panel());
      await panel().locator('.row[data-equipment-id=""]').filter({hasText:'俯卧撑'}).tap();
      await tap('添加 1 个候选',panel());
    }
    async function discardDraft(){
      await tap('取消',draft());
      if(await button('放弃修改',panel()).isVisible())await tap('放弃修改',panel());
      await saved(page);
    }
    await restore(bytes);await plans();
    const baseline=await read();assert.deepEqual(baseline.data,seed.data);
    const unchanged=async()=>assert.deepEqual(await read(),baseline,'draft must never write to IndexedDB');

    await tap('新建训练方案',screen());
    const creationLabels=panel().locator('.venue-create-option > strong');
    assert.deepEqual(await creationLabels.allTextContents(),['从零创建','基于思路创建']);
    assert.deepEqual(await creationLabels.evaluateAll(nodes=>nodes.map(n=>getComputedStyle(n).fontWeight)),['500','500']);
    const title=panel().locator('.bar h2');
    assert.equal(await title.textContent(),'新建训练方案');
    assert.equal(await title.evaluate(n=>getComputedStyle(n).fontWeight),'700');
    const priorMenuSize=page.viewportSize();
    for(const [w,h] of [[320,568],[320,844],[390,844],[430,932]]){
      await page.setViewportSize({width:w,height:h});
      const g=await panel().evaluate(e=>{
        const r=n=>n.getBoundingClientRect().toJSON(),bar=r(e.querySelector('.bar'));
        const rows=[...e.querySelectorAll('.body > .menu')].map(b=>({box:r(b),icon:r(b.querySelector('svg')),text:r(b.querySelector('strong')),arrow:r(b.querySelector('.plan-chevron'))}));
        return {bar,rows,overflow:e.scrollWidth-e.clientWidth};
      });
      const near=(a,b,note)=>assert(Math.abs(a-b)<=1,note+' at '+w+'x'+h+': '+a+' / '+b);
      const center=r=>r.top+r.height/2;
      assert.equal(g.rows.length,2);assert(g.overflow<=1);
      near(g.rows[0].box.top,g.bar.bottom,'no extra divider-to-row gap');
      near(g.rows[1].box.top,g.rows[0].box.bottom,'continuous equal row spacing');
      near(g.rows[0].box.height,g.rows[1].box.height,'equal option heights');
      for(const row of g.rows){
        assert(row.box.height>=44&&row.box.left>=0&&row.box.right<=w+1);
        for(const item of [row.icon,row.text,row.arrow])near(center(item),center(row.box),'centered option content');
      }
      for(const part of ['icon','text','arrow'])near(g.rows[0][part].left,g.rows[1][part].left,'aligned option rail '+part);
      console.log('creation sheet geometry '+browser.browserType().name()+' '+w+'x'+h+': gap '+(g.rows[0].box.top-g.bar.bottom)+', rows '+g.rows.map(r=>r.box.height).join('/'));
    }
    await page.setViewportSize(priorMenuSize);
    await fit();await shot('menu');
    assert(await button('从零创建',panel()).isVisible());
    await tap('基于思路创建',panel());
    // A separate menu's labels still inherit the usual menu typography; the
    // new moderate weight applies only to the two creation choices.
    await tap('训练思路',panel());
    const ordinary=panel().locator('.menu .venue-source-option > span');
    assert(await ordinary.count()>0);
    assert((await ordinary.evaluateAll(nodes=>nodes.map(n=>getComputedStyle(n).fontWeight))).every(weight=>weight==='550'));
    await tap('取消',panel());
    assert.match(await button('训练思路',panel()).innerText(),/当前思路/);
    assert.match(await button('健身房',panel()).innerText(),/未指定健身房/);
    assert(await button('继续编排',panel()).isDisabled());
    await select('训练思路','备用思路');
    await select('训练日','备用训练日');
    assert.equal(await field('方案名称').inputValue(),'备用训练日');
    await select('训练思路','无训练日思路');
    assert(await button('继续编排',panel()).isDisabled());
    await tap('训练日',panel());assert.match(await panel().innerText(),/还没有训练日/);await tap('取消',panel());
    await select('训练思路','当前思路');
    await tap('训练日',panel());
    for(const [name,reason] of [['空训练日',/空|没有训练项/],['有氧日',/有氧|心肺|不支持/],['心肺日',/心肺|有氧|不支持/],['混合日',/有氧|心肺|不支持/]]){
      const disabled=panel().locator('.menu').filter({hasText:name});
      assert.equal(await disabled.count(),1);assert(await disabled.isDisabled());
      assert.match(await disabled.innerText(),reason);
    }
    await tap('取消',panel());assert(await button('继续编排',panel()).isDisabled());await unchanged();
    await select('训练日','Push');assert.equal(await field('方案名称').inputValue(),'Push');
    await field('方案名称').fill('');assert(await button('继续编排',panel()).isDisabled());
    await field('方案名称').fill('未保存名称');await fit();await shot('setup');
    await tap('取消',panel());await saved(page);await unchanged();

    // Open a genuinely unbound draft; nested candidate picker remains
    // unbound and its cancel does not materialize a candidate or plan.
    await setup('无馆草稿',null);assert.equal(await rows().count(),2);await assertProgress(0);
    assert.equal(await page.locator('dialog:modal.venue-idea-draft').count(),1);
    await page.keyboard.press('Tab');
    assert(await draft().evaluate(e=>e.contains(document.activeElement)),'draft native modal must not tab to background navigation');
    assert.equal(await draft().locator('.venue-candidate-copy').count(),0,'no automatic catalog match');
    await itemOpen(1);
    assert.equal(await field('热身组').inputValue(),'2');assert.equal(await field('正式组').inputValue(),'3');
    await tap('＋ 添加候选动作',panel());
    assert.equal(await panel().locator('.catalog-filters > div').count(),4);
    assert.equal(await panel().locator('.row[data-equipment-id=e2]').count(),1);
    await tap('取消',panel());await tap('取消',panel());await assertProgress(0);await unchanged();
    await itemOpen(1);await pickMachine('e0',['正握']);await tap('保存',panel());await assertProgress(1);await unchanged();
    // Native Escape/back dismissal follows the same dirty-draft guard.
    await page.keyboard.press('Escape');await button('放弃修改',panel()).waitFor();
    await tap('取消',panel());await assertProgress(1);await unchanged();
    await discardDraft();await unchanged();
    assert.equal(await screen().locator('.venue-plan-row').count(),1);

    // Real document navigation (including a possible BFCache return) cannot
    // write or silently resurrect a dirty draft. Reload also abandons a draft.
    await setup('导航丢弃');await itemOpen(1);await pickMachine('e0',['正握']);await tap('保存',panel());await unchanged();
    await page.goto('about:blank');await page.goBack();await page.locator('#open-plans:enabled').waitFor();
    assert.equal(await draft().count(),0);await plans();assert.equal(await screen().locator('.venue-plan-row').count(),1);await unchanged();
    await setup('重载丢弃');await page.reload();await page.locator('#open-plans:enabled').waitFor();await plans();
    assert.equal(await draft().count(),0);assert.equal(await screen().locator('.venue-plan-row').count(),1);await unchanged();

    // The approved six-slot board is an optional review-only capture, not an
    // extra CI scenario. Its footer remains accessible with scroll.
    if(process.env.VENUE_PLAN_TOUCH_SHOTS){
      await start();await select('训练日','六项展示');await select('健身房','测试馆 · 北区');await tap('继续编排',panel());
      await rows().nth(0).tap();await pickMachine('e0',['正握','对握']);await tap('保存',panel());
      assert.equal(await rows().count(),6);await shot('six-slot-draft');
      const remaining=draft().locator('.venue-draft-remaining');
      await remaining.scrollIntoViewIfNeeded();
      assert(await remaining.evaluate(e=>{
        const b=e.getBoundingClientRect();return b.top>=0&&b.bottom<=innerHeight+1;
      }),'six-slot remaining hint must be reachable');
      await discardDraft();await unchanged();
    }
    // Real completed bound scheme: one source reference maps manually to two
    // concrete candidates, other source slot maps to a single standalone action.
    const name='独立 Push 方案';
    await setup(name);assert.equal(await rows().count(),2);
    assert.match(await rows().first().locator('.venue-reference').innerText(),/正握.*夹胸/);
    assert.match(await rows().last().locator('.venue-reference').innerText(),new RegExp(longRef));
    assert.match(await draft().innerText(),/测试馆/);await assertProgress(0);await fit();await shot('draft-empty');
    await itemOpen(1);
    await tap('＋ 添加候选动作',panel());
    assert.equal(await panel().locator('.catalog-filters > div').count(),3);
    assert.equal(await panel().locator('.row[data-equipment-id=e2]').count(),0);
    assert.equal(await panel().locator('.row[data-equipment-id=cs]').count(),1);
    await panel().locator('.row[data-equipment-id=e0]').tap();
    await panel().getByRole('checkbox',{name:'正握',exact:true}).check();
    await panel().getByRole('checkbox',{name:'对握',exact:true}).check();
    await tap('添加 2 个候选',panel());
    assert.equal(await field('热身组').inputValue(),'2');assert.equal(await field('正式组').inputValue(),'3');
    await fit();await shot('editor-or');
    await tap('保存',panel());await assertProgress(1);await unchanged();
    await itemOpen(1);await tap('移除候选动作 2',panel());await field('正式组').fill('9');await tap('取消',panel());
    await tap('放弃修改',panel());await assertProgress(1);
    assert.equal(await rows().first().locator('.venue-candidate-copy').count(),2);await unchanged();
    await itemOpen(2);assert.match(await panel().getByRole('heading').first().innerText(),new RegExp(longRef));
    await fit();await shot('long-reference');
    assert.equal(await field('热身组').inputValue(),'1');assert.equal(await field('正式组').inputValue(),'2');
    await pickSolo();await field('正式组').fill('4');await tap('保存',panel());
    await assertProgress(2);await unchanged();await fit();await shot('draft-complete');
    await tap('保存方案',draft());await saved(page);
    const written=await read();
    assert.equal(written.revision,baseline.revision+1,'complete creation must be exactly one commit');
    const {training_plans,...unchangedParts}=written.data;
    const {training_plans:oldPlans,...oldParts}=baseline.data;
    assert.deepEqual(unchangedParts,oldParts);
    assert.deepEqual(training_plans.slice(0,-1),oldPlans);
    const created=training_plans.at(-1);
    assert.equal(created.name,name);assert.equal(created.gym_id,'g');assert.equal(created.gym_name,'测试馆');
    assert.deepEqual(Object.keys(created).sort(),['gym_id','gym_name','id','items','name']);
    assert.equal(created.items.length,2);
    assert.deepEqual(created.items.map(x=>[x.warmup_sets,x.work_sets]),[[2,3],[1,4]]);
    assert.deepEqual(created.items.map(x=>x.candidates.map(c=>c.action_id)),[['a0','b'],['solo']]);
    assert(!created.items.some(x=>['slot1','slot2'].includes(x.id)));
    for(const item of created.items)assert.deepEqual(Object.keys(item).sort(),['candidates','id','warmup_sets','work_sets']);
    assert(!((await screen().innerText()).includes(longRef)),'saved plan has no persisted concept reference');

    // Old concept can change or disappear independently. Use actual model
    // storage mutation, then reopen the real plan UI to observe detachment.
    await page.evaluate(async()=>{
      const {load,edit}=await import('/storage.js');
      await edit(await load(),d=>{
        d.training_ideas.find(i=>i.id==='primary').days.find(day=>day.id==='strength-day').items[0].work_sets=10;
      });
    });
    await page.reload();await page.locator('#open-plans:enabled').waitFor();await plans();
    await screen().locator('.venue-plan-row').filter({hasText:name}).tap();
    assert.deepEqual((await read()).data.training_plans.find(p=>p.id===created.id),created);
    await page.evaluate(async()=>{
      const {load,edit}=await import('/storage.js');
      await edit(await load(),d=>{d.training_ideas=d.training_ideas.filter(i=>i.id!=='primary');});
    });
    await page.reload();await page.locator('#open-plans:enabled').waitFor();await plans();
    await screen().locator('.venue-plan-row').filter({hasText:name}).tap();
    const detached=await read();assert.deepEqual(detached.data.training_plans.find(p=>p.id===created.id),created);

    // A one-item draft on the remaining idea cannot overwrite an intervening
    // durable revision (simulate another tab's ordinary storage write).
    await screen().locator('.plan-back').tap();await start();await select('训练日','备用训练日');
    await tap('继续编排',panel());await draft().waitFor();await itemOpen(1);await pickSolo();await tap('保存',panel());
    await page.evaluate(async()=>{const {load,edit}=await import('/storage.js');const {remove}=await import('/model.js');await edit(await load(),d=>{remove(d,'actions','solo');d.future.concurrent='keep';});});
    const concurrent=await read();await tap('保存方案',draft());
    await draft().getByRole('alert').filter({hasText:/资料已在其他窗口更新|重新打开/}).waitFor();
    assert.deepEqual(await read(),concurrent);assert.equal(concurrent.data.training_plans.length,2);
    await discardDraft();

    await page.reload();await page.locator('#open-plans:enabled').waitFor();await plans();
    // Unbound create is supported too: a machine outside the former bound gym
    // appears, and the saved result remains unbound without source metadata.
    await start();await select('训练日','备用训练日');await field('方案名称').fill('不绑场馆方案');
    await tap('继续编排',panel());await draft().waitFor();await itemOpen(1);await pickMachine('e2',['正握']);await tap('保存',panel());
    await tap('保存方案',draft());await saved(page);
    const unboundSaved=await read(),unbound=unboundSaved.data.training_plans.at(-1);
    assert.equal(unboundSaved.revision,concurrent.revision+1);
    assert.equal(unbound.name,'不绑场馆方案');assert.equal(unbound.gym_id,null);assert.equal(unbound.gym_name,'');
    assert.equal(unbound.items[0].candidates[0].action_id,'a2');
    const {training_plans:unboundPlans,...unboundOthers}=unboundSaved.data;
    const {training_plans:concurrentPlans,...concurrentOthers}=concurrent.data;
    assert.deepEqual(unboundOthers,concurrentOthers);assert.deepEqual(unboundPlans.slice(0,-1),concurrentPlans);
    await disconnect(context);
    try{await page.reload();await page.locator('#open-plans:enabled').waitFor();await plans();await screen().locator('.venue-plan-row').filter({hasText:name}).tap();
      assert.deepEqual((await read()).data.training_plans.find(p=>p.id===created.id),created);
    }finally{await connect(context);}
    const backup=await exportBackup(page);
    assert.deepEqual(backup.snapshot.data,unboundSaved.data);
    assert.deepEqual(await backup.snapshot.media.get('media/sample.png').arrayBuffer(),await seed.media.get('media/sample.png').arrayBuffer());
    fresh=await testDevice(browser,{...options,viewport:{width,height:844}});page=await open(fresh);await restore(backup.bytes);await plans();
    await screen().locator('.venue-plan-row').filter({hasText:name}).tap();
    assert.deepEqual((await read()).data,unboundSaved.data);
    assert(!((await screen().innerText()).includes(longRef)));
    assert.match(await screen().innerText(),/动作已不可用/,'deleted catalog candidate remains visible in detached plan');
    // When no ideas remain, the pathway explains why creation cannot
    // continue; the ordinary from-zero entry is still usable.
    await page.evaluate(async()=>{const {load,edit}=await import('/storage.js');await edit(await load(),d=>{delete d.training_ideas;});});
    await page.reload();await page.locator('#open-plans:enabled').waitFor();await plans();
    const noIdeas=await read();
    await start();assert(await button('继续编排',panel()).isDisabled());
    assert.match(await panel().innerText(),/请先创建训练思路|还没有训练思路/);
    await tap('取消',panel());await saved(page);assert.deepEqual(await read(),noIdeas);
    await tap('新建训练方案',screen());await tap('从零创建',panel());await field('方案名称').fill('缺少思路时从零创建');
    await tap('创建方案',panel());await saved(page);
    const fromZero=await read();assert.equal(fromZero.data.training_plans.at(-1).name,'缺少思路时从零创建');
    assert.deepEqual(fromZero.data.training_plans.slice(0,-1),noIdeas.data.training_plans);
    console.log('From idea: manual slot composition, draft atomicity/cancellation, stale revision, source detachment and backup restore',width);
  }finally{await fresh?.close();await context.close();}
}
