import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { testDevice } from './test-device.js';
import { fixture } from './fixture.js';
import { pack } from '../app/archive.js';

export async function planFlow({browser,options,open,openBackup,pick,saved,exportBackup,disconnect,connect}) {
  // Cross-engine touch entry, offline reopening and an actual empty-device ZIP restore.
  const width=Number(process.env.PLAN_TOUCH_WIDTH) || (browser.browserType().name()==='webkit'?320:390);
  const ctx=await testDevice(browser,{...options,viewport:{width,height:844}});
  let fresh, historical;
  try {
    const p=await open(ctx), btn=(page,name)=>page.getByRole('button',{name,exact:true}).last();
    const tap=(name)=>btn(p,name).tap();
    const f=(name)=>p.getByLabel(name,{exact:true}).last();
    await p.locator('#open-plans').tap(); await tap('方案');
    assert.match(await p.locator('#plans-view').innerText(),/还没有训练方案/);
    await tap('思路');
    assert.doesNotMatch(await p.locator('#plans-view').innerText(),/先创建一个思路/);
    await tap('创建训练思路');
    assert.equal(await f('循环天数').inputValue(),'');
    await f('思路名称').fill('合成循环');await f('循环天数').fill('9');await tap('保存');await saved(p);
    assert.equal(await p.locator('.plan-switch').count(),0);
    assert.equal(await p.locator('.plan-capacity-strip').count(),0);
    await tap('新建训练思路');await f('思路名称').fill('无固定天数');await tap('保存');await saved(p);
    assert.doesNotMatch(await p.locator('#plans-view').innerText(),/当前思路|天一循环|切换思路/);
    await tap('思路操作');await tap('编辑思路');
    assert.equal(await btn(p,'删除思路').count(),0);
    await f('循环天数').fill('5');await tap('保存');await saved(p);
    assert.match(await p.locator('#plans-view').innerText(),/每 5 天一循环/);
    await tap('思路操作');await tap('编辑思路');await f('循环天数').fill('');await tap('保存');await saved(p);
    assert.doesNotMatch(await p.locator('#plans-view').innerText(),/天一循环/);
    await tap('思路操作');await tap('删除思路');
    assert.match(await p.locator('dialog:modal').last().innerText(),/无固定天数.*全部训练日及训练项/);
    await tap('取消');await tap('关闭');await saved(p);
    const pin=page=>page.locator('.plan-name .plan-pin');
    await tap('思路操作');await tap('置顶');await saved(p);
    assert.equal(await pin(p).count(),1);
    const pinStyle=icon=>icon.locator('path').evaluate(e=>({fill:getComputedStyle(e).fill,stroke:getComputedStyle(e).stroke}));
    const pinColor=await pinStyle(pin(p));
    assert.deepEqual(pinColor,{fill:'rgb(34, 90, 244)',stroke:'none'});
    await tap('切换思路：无固定天数，已置顶');
    const choices=p.locator('dialog:modal .plan-choice');
    assert.deepEqual(await choices.locator('.plan-choice-name > span').allTextContents(),['无固定天数','合成循环']);
    assert.equal(await choices.first().locator('.plan-pin').count(),1);
    assert.deepEqual(await pinStyle(choices.first().locator('.plan-pin')),pinColor);
    assert.equal(await p.locator('dialog:modal .body button').count(),2);
    const marked=p.locator('dialog:modal [aria-current=true]');
    assert.match(await marked.innerText(),/无固定天数.*当前使用/s);
    assert.doesNotMatch(await marked.evaluate(e=>getComputedStyle(e,'::after').content),/✓/);
    if(process.env.PLAN_TOUCH_SHOTS)await p.screenshot({path:process.env.PLAN_TOUCH_SHOTS+'/'+browser.browserType().name()+'-'+width+'-picker.png'});
    await tap('合成循环');await saved(p);
    assert.equal(await pin(p).count(),0);
    await tap('切换思路：合成循环');
    assert.equal(await choices.first().locator('.plan-pin').count(),1);
    assert.equal(await choices.nth(1).getAttribute('aria-current'),'true');
    await tap('关闭');await saved(p);
    // WebKit can report :focus-visible even after a touch-only round trip.
    // Keep native focus on the switch without repainting the title.
    const ideaSwitch=p.locator('.plan-switch');
    const checkReturn=async()=>assert(await ideaSwitch.evaluate(n=>
      document.activeElement===n && getComputedStyle(n).outlineStyle==='none'
    ),'closing the picker restores focus without a ring on the idea title');
    await checkReturn();
    await ideaSwitch.press('Enter');await choices.first().waitFor();
    await p.keyboard.press('Escape');await saved(p);
    await checkReturn();
    await tap('思路操作');await tap('置顶');await saved(p);
    await tap('切换思路：合成循环，已置顶');
    assert.equal(await choices.locator('.plan-pin').count(),1);
    assert.equal(await choices.first().locator('.plan-choice-name').innerText(),'合成循环');
    await tap('关闭');await saved(p);
    await tap('思路操作');await tap('取消置顶');await saved(p);
    assert.equal(await pin(p).count(),0);
    await tap('思路操作');await tap('置顶');await saved(p);
    await p.reload();await p.locator('#open-plans:enabled').tap();
    assert.equal(await p.locator('.plan-switch').innerText(),'合成循环');assert.equal(await pin(p).count(),1);
    assert(await p.locator('.plan-switch').evaluate(n=>{
      const arrow=getComputedStyle(n,'::after');
      return n.getBoundingClientRect().height>=44 && arrow.content!=='none' && parseFloat(arrow.borderRightWidth)>0;
    }),'multiple ideas have a visible switch affordance');
    if(process.env.PLAN_TOUCH_SHOTS)await p.screenshot({path:process.env.PLAN_TOUCH_SHOTS+'/'+browser.browserType().name()+'-'+width+'-main.png'});
    const layout=async(page,sort,add)=>{
      const head=page.locator(add==='添加训练项'?'#plans-view > .plan-section':'.plan-overview-actions'), plus=btn(page,'＋ '+add);
      if(add!=='添加训练项'){
        assert.equal(await page.locator('#plans-view > .plan-section').count(),0);
        const intro=page.locator('.plan-intro');
        assert.equal(await intro.evaluate(e=>getComputedStyle(e).borderBottomWidth),'1px');
        assert(await intro.evaluate(e=>{
          const rem=parseFloat(getComputedStyle(document.documentElement).fontSize), near=(a,b)=>Math.abs(a-b)<.1;
          const size=(n,pseudo)=>parseFloat(getComputedStyle(n,pseudo).fontSize),box=e.getBoundingClientRect();
          const rows=[...document.querySelectorAll('#plans-view .plan-day-row')];
          return near(size(e.querySelector('.plan-name h2')),1.8*rem)&&near(size(e.querySelector('.plan-meta')),.86*rem)&&box.height>=108&&
            rows.every(row=>{const marker=row.querySelector('.plan-day-mark'),b=marker.getBoundingClientRect(),stats=row.querySelector('.plan-row-stats');
              return near(size(row.querySelector('.plan-day-name')),.97*rem)&&near(size(marker,'::before'),.87*rem)&&
                b.width>=38&&b.height>=38&&row.getBoundingClientRect().height>=63&&near(size(stats),.82*rem)&&near(size(stats.querySelector('b')),.95*rem)&&
                [...stats.querySelectorAll('span + span b')].every(n=>near(size(n),.82*rem));});
        }),'overview emphasis is refined without changing secondary type or row/badge targets');
        assert.match(await intro.innerText(),/个训练日/);
        assert.equal(await intro.locator('.plan-sort-trigger').count(),0);
        assert.equal(await head.locator('.plan-sort-trigger').count(),sort?1:0);
        assert(await plus.evaluate(e=>e.parentElement.previousElementSibling?.matches('.plan-row,.hint') && e.getBoundingClientRect().height>=44));
        if(sort){
          const arrow=await head.locator('.plan-sort-trigger').boundingBox(), menu=await page.locator('.plan-name .plan-more').boundingBox();
          const addBounds=await plus.boundingBox();
          assert(Math.abs(arrow.x-menu.x)<1 && arrow.width>=44 && arrow.height>=44);
          assert(Math.abs(arrow.y-addBounds.y)<1 && addBounds.x+addBounds.width<=arrow.x);
        }
        return;
      }
      assert.equal(await head.locator('button').count(),sort?1:0);
      if(sort) assert.equal(await head.getByRole('button',{name:'排序',exact:true}).locator('svg').count(),1);
      assert(await plus.evaluate(e=>e.previousElementSibling?.matches('.plan-row,.hint') && e.getBoundingClientRect().height>=44));
      const cells=page.locator('.plan-row .plan-warm').first(), labels=head.locator('.plan-column-label');
      assert.deepEqual(await labels.allTextContents(),await cells.count()?['热身','正式']:[]);
      if(await cells.count()){
        const center=b=>b.x+b.width/2, bounds=await head.boundingBox();
        for(const [i,cell] of [cells,cells.locator('xpath=following-sibling::strong')].entries()){
          const label=await labels.nth(i).boundingBox();
          assert(Math.abs(center(label)-center(await cell.boundingBox()))<1);
          assert(label.y>=bounds.y && label.y+label.height<=bounds.y+bounds.height);
        }
        assert.equal(await head.evaluate(e=>getComputedStyle(e).borderBottomWidth),'1px');
      }
      if(sort){
        const title=await head.locator('h3').boundingBox(), grip=await head.locator('button').boundingBox();
        assert(grip.width>=44 && grip.height>=44 && grip.x>=title.x+title.width-1 && grip.x-(title.x+title.width)<=8);
      }
    };
    await layout(p,false,'添加训练日');
    await tap('＋ 添加训练日');await f('训练日名称').fill('力量 + 心肺');await tap('保存');await saved(p);
    await layout(p,false,'添加训练项');
    await tap('＋ 添加训练项');assert.equal(await f('训练项名称').count(),0);await f('动作名称').fill('合成方向甲');
    await tap('有氧');await f('训练项名称').fill('草稿有氧');await tap('力量');
    assert.equal(await f('动作名称').inputValue(),'合成方向甲');
    await tap('＋ 添加备选动作');
    assert.equal(await p.getByLabel('动作名称',{exact:true}).nth(0).inputValue(),'合成方向甲');
    await p.getByLabel('动作名称',{exact:true}).nth(1).fill('合成方向乙');
    await p.getByLabel('主力部位',{exact:true}).nth(0).selectOption('quads');
    await p.getByLabel('主力部位',{exact:true}).nth(1).selectOption('hamstrings');
    await f('正式组').fill('3');await f('热身组').fill('2');
    const removeDir=(page,n)=>btn(page,'移除动作 '+n);
    assert.doesNotMatch(await p.locator('dialog:modal').innerText(),/任选一个方向|移除/);
    for(const row of await p.locator('.plan-direction').all()){
      const [name,part,remove,icon]=await Promise.all(['input','select','button','button svg'].map(s=>row.locator(s).boundingBox()));
      const cy=b=>b.y+b.height/2;
      assert(remove.width>=44 && remove.height>=44 && Math.abs(cy(name)-cy(part))<1 && Math.abs(cy(name)-cy(remove))<1 && Math.abs(cy(name)-cy(icon))<1);
      assert(name.x+name.width<=part.x && part.x+part.width<=remove.x && remove.x+remove.width<=width);
    }
    if(process.env.PLAN_TOUCH_SHOTS)await p.screenshot({path:process.env.PLAN_TOUCH_SHOTS+'/'+browser.browserType().name()+'-'+width+'-directions.png'});
    await tap('＋ 添加备选动作');await removeDir(p,3).tap();
    assert.equal(await f('动作名称').inputValue(),'合成方向乙');
    assert(await p.locator('dialog:modal').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    await tap('保存'); await saved(p);
    await layout(p,false,'添加训练项');
    await tap('＋ 添加训练项');await tap('有氧');await f('训练项名称').fill('合成心肺');await f('时长（分钟）').fill('18');
    await tap('保存');await saved(p);
    await layout(p,true,'添加训练项');
    assert.match(await p.locator('#plans-view .plan-row').first().innerText(),/合成方向甲 \/ 合成方向乙/);
    assert.equal(await p.locator('.plan-item-copy > div > small').first().textContent(),'股四 / 股二');
    assert.doesNotMatch(await p.locator('.plan-row').first().innerText(),/择一/);
    await tap('排序');
    const grip=name=>btn(p,'调整 '+name+' 的顺序');
    const orderRows=()=>p.locator('.plan-sort-list .plan-sort-row > strong').allTextContents();
    const engine=browser.browserType().name();
    const client=engine==='chromium'?await ctx.newCDPSession(p):p._connection.toImpl(p).delegate._pageProxySession;
    let last=[];
    const touch=async(type,points)=>{const actual=engine==='webkit'&&type==='touchEnd'&&!points.length?last:points;last=points;await client.send('Input.dispatchTouchEvent',{type,touchPoints:actual});};
    async function dragFirst(source,first){
      const a=await grip(source).boundingBox(),b=await grip(first).boundingBox();
      assert(a.width>=44&&a.height>=44&&a.x+a.width<=width);
      const x=Math.round(a.x+a.width/2),y0=Math.round(a.y+a.height/2),y1=Math.round(b.y+b.height/4);
      await touch('touchStart',[{x,y:y0,id:1}]);
      for(let k=1;k<=7;k++)await touch('touchMove',[{x,y:Math.round(y0+k*(y1-y0)/7),id:1}]);
      await touch('touchEnd',[]);
    }
    async function multiGrip(source,target,secondOutside=false){
      const a=await grip(source).boundingBox(),b=await grip(target).boundingBox();
      const x=Math.round(a.x+a.width/2), y0=Math.round(a.y+a.height/2), y=Math.round(b.y+b.height/4);
      await p.evaluate(()=>{window.multiSeen=0;document.addEventListener('touchstart',e=>{window.multiSeen=Math.max(window.multiSeen,e.touches.length);},{capture:true,once:false});});
      await touch('touchStart',[{id:1,x,y:y0}]);
      await touch('touchMove',[{id:1,x,y}]);
      assert.equal(await p.locator('.plan-sort-list.is-dragging').count(),1);
      const second={id:2,x:x-60,y:secondOutside?20:y0};
      // A second actual contact, including outside the dialogue, invalidates
      // the entire drag. The original finger can still end at a valid drop.
      await touch('touchStart',[{id:1,x,y},second]);
      await touch('touchMove',[{id:1,x,y:y+2},second]);
      await touch('touchEnd',[]);
      assert.equal(await p.evaluate(()=>window.multiSeen),2);
      assert.equal(await p.locator('.plan-sort-list.is-dragging').count(),0);
      assert.equal(await p.locator('dialog[open]').count(),1);
    }
    const persisted=page=>page.evaluate(()=>new Promise((resolve,reject)=>{
      const req=indexedDB.open('repfolio');req.onerror=()=>reject(req.error);
      req.onsuccess=()=>{const db=req.result;const tx=db.transaction('state');const get=tx.objectStore('state').get('current');
        tx.oncomplete=()=>{db.close();resolve({revision:get.result.revision,data:get.result.data});};
        tx.onabort=()=>reject(tx.error);};
    }));
    const labels=['合成方向甲 / 合成方向乙','合成心肺'];
    const initial=await persisted(p);
    assert.deepEqual(await orderRows(),labels);
    assert.equal(await p.locator('.plan-sort-list button').count(),2);
    for(const outside of [false,true]){
      await multiGrip(labels[1],labels[0],outside);
      assert.deepEqual(await orderRows(),labels);
      assert.deepEqual(await persisted(p),initial);
    }
    await dragFirst(labels[1],labels[0]);assert.deepEqual(await orderRows(),labels.toReversed());
    const settled=()=>p.waitForFunction(()=>document.querySelector('dialog[open]')?.ariaBusy==='false');
    await settled();
    const durable=await persisted(p);
    const expectedInner=structuredClone(initial.data);
    expectedInner.training_ideas[0].days[0].items.reverse();
    assert.deepEqual(durable,{revision:initial.revision+1,data:expectedInner});
    // A genuine stationary hold after a drag must not close the sheet.
    const b=await btn(p,'完成').boundingBox();
    await touch('touchStart',[{id:1,x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height/2)}]);
    await p.waitForTimeout(1000);
    await touch('touchEnd',[]);
    assert.deepEqual(await orderRows(),labels.toReversed());
    await tap('完成');await saved(p);assert.deepEqual(await persisted(p),durable);
    await tap('排序');
    assert.deepEqual(await orderRows(),labels.toReversed());
    // Release outside the valid drop area: no DOM or persistence change.
    const first=await grip(labels[1]).boundingBox(),second=await grip(labels[0]).boundingBox();
    const x=Math.round(first.x+first.width/2),y=Math.round(first.y+first.height/2);
    await touch('touchStart',[{x,y,id:1}]);
    await touch('touchMove',[{x,y:Math.round(second.y+second.height/2),id:1}]);
    await touch('touchMove',[{x:1,y:Math.round(second.y+second.height/2),id:1}]);
    await touch('touchEnd',[]);
    assert.deepEqual(await orderRows(),labels.toReversed());
    assert.deepEqual(await persisted(p),durable);
    if(engine==='chromium'){
      await touch('touchStart',[{x,y,id:1}]);
      await touch('touchMove',[{x,y:Math.round(second.y+second.height-5),id:1}]);
      await touch('touchCancel',[]);
      assert.deepEqual(await orderRows(),labels.toReversed());
      assert.deepEqual(await persisted(p),durable);
    }
    await tap('完成');await saved(p);
    assert.match(await p.locator('#plans-view .plan-row').first().innerText(),/合成心肺/);
    await p.locator('#plans-view .plan-row').last().tap();await removeDir(p,2).tap();await f('正式组').fill('17');await tap('取消');await saved(p);
    assert.equal((await p.locator('.plan-capacity > .plan-section').textContent()).trim(),'正式组容量3 组');
    if(process.env.PLAN_TOUCH_SHOTS)await p.screenshot({path:process.env.PLAN_TOUCH_SHOTS+'/'+browser.browserType().name()+'-'+width+'.png'});
    await tap('＋ 添加训练项');
    const kinds=p.locator('dialog:modal .plan-segments button');
    assert.deepEqual(await kinds.allTextContents(),['力量','有氧','心肺训练']);
    assert(await kinds.evaluateAll(bs=>bs.every(e=>e.scrollWidth<=e.clientWidth+1 && e.getBoundingClientRect().top===bs[0].getBoundingClientRect().top)));
    await tap('心肺训练');await f('训练项名称').fill('合成间歇');await f('时长（分钟）').fill('0');
    assert.equal(await f('时长（分钟）').evaluate(e=>e.validity.rangeUnderflow),true);
    await f('时长（分钟）').fill('12');await tap('保存');await saved(p);
    await p.locator('#plans-view .plan-row').last().tap();await f('时长（分钟）').fill('13');await tap('保存');await saved(p);
    assert.match(await p.locator('.plan-day-intro .plan-meta').textContent(),/3 正式组 · 有氧 18 分钟 · 心肺训练 13 分钟/);
    assert.match(await p.locator('#plans-view .plan-row').last().innerText(),/心肺训练/);
    await disconnect(ctx);
    try { await p.reload();await p.locator('#open-plans:enabled').tap();assert.equal(await pin(p).count(),1);await p.getByRole('button',{name:/力量 \+ 心肺.*有氧 18 分钟.*心肺训练 13 分钟/}).tap();
      assert.match(await p.locator('.plan-metric-choice').textContent(),/股二 \/ 股四择一3 组/);
    } finally {await connect(ctx);}
    await openBackup(p);assert(await p.locator('input[type=file]').isDisabled());await tap('关闭');
    const {bytes,snapshot}=await exportBackup(p);const idea=snapshot.data.training_ideas[0];
    assert.deepEqual(snapshot.data.training_ideas.map(i=>[i.name,i.cycle_days]),[['合成循环',9],['无固定天数',undefined]]);
    assert(!Object.hasOwn(idea.days[0].items[1],'name'));
    assert.equal(idea.days[0].items[1].work_sets,3);assert.equal(idea.days[0].items[1].warmup_sets,2);
    fresh=await testDevice(browser,options);const q=await open(fresh);
    await openBackup(q);await pick(q,bytes);await btn(q,'确认导入').tap();await saved(q);
    await q.locator('#open-plans').tap();assert.equal(await pin(q).count(),1);await q.getByRole('button',{name:/力量 \+ 心肺/}).tap();
    assert.deepEqual((await exportBackup(q)).snapshot.data,snapshot.data);
    await q.locator('#open-plans').tap();await q.locator('#plans-view .plan-row').last().tap();
    await btn(q,'删除训练项').tap();await btn(q,'删除训练项').tap();await saved(q);
    assert.doesNotMatch(await q.locator('.plan-day-intro .plan-meta').textContent(),/心肺训练/);
    await q.locator('#plans-view .plan-row').last().tap();await removeDir(q,1).tap();
    assert.equal(await q.getByRole('button',{name:/^移除动作/}).count(),0);
    assert.equal(await q.getByLabel('动作名称',{exact:true}).inputValue(),'合成方向乙');
    await btn(q,'＋ 添加备选动作').tap();
    await q.getByLabel('动作名称',{exact:true}).last().fill('合成牵引');
    await btn(q,'保存').tap();await saved(q);
    assert.equal(await q.locator('.plan-item-copy > div > small').last().textContent(),'股二');
    assert.doesNotMatch(await q.locator('#plans-view .plan-row').last().innerText(),/择一/);
    await q.locator('#plans-view .plan-row').last().tap();await removeDir(q,2).tap();
    await btn(q,'保存').tap();await saved(q);
    const retained=(await exportBackup(q)).snapshot.data.training_ideas[0].days[0].items[1];
    const original=idea.days[0].items[1];
    assert.deepEqual(retained,{...original,directions:[original.directions[1]]});
    await p.locator('#open-plans').tap();await tap('训练日操作');
    assert.deepEqual(await p.locator('dialog:modal .body button').allTextContents(),['重命名','删除训练日']);
    await tap('重命名');assert.equal(await btn(p,'删除训练日').count(),0);
    await f('训练日名称').fill('合成重命名');await tap('保存');await saved(p);
    assert.equal(await p.locator('#plans-heading').innerText(),'合成重命名');
    await tap('训练日操作');await tap('删除训练日');
    assert.match(await p.locator('dialog:modal').last().innerText(),/合成重命名/);
    await tap('取消');await tap('关闭');await saved(p);
    await tap('‹ 合成循环');await layout(p,false,'添加训练日');
    assert.equal(await p.locator('.plan-capacity > .plan-section').textContent(),'每循环正式组容量3 组');
    await tap('＋ 添加训练日');await f('训练日名称').fill('新日');await tap('保存');await saved(p);
    await tap('‹ 合成循环');await layout(p,true,'添加训练日');
    await tap('排序');
    const beforeOuter=await persisted(p);
    for(const outside of [false,true]){
      await multiGrip('新日','合成重命名',outside);
      assert.deepEqual(await orderRows(),['合成重命名','新日']);
      assert.deepEqual(await persisted(p),beforeOuter);
    }
    await dragFirst('新日','合成重命名');await settled();assert.deepEqual(await orderRows(),['新日','合成重命名']);
    await grip('新日').press('ArrowDown');await settled();assert.deepEqual(await orderRows(),['合成重命名','新日']);
    await grip('新日').tap();await tap('向上移');await settled();assert.deepEqual(await orderRows(),['新日','合成重命名']);
    await tap('完成');await saved(p);
    assert.match(await p.locator('#plans-view .plan-row').first().innerText(),/新日/);
    await p.locator('#plans-view .plan-row').last().tap();
    await tap('训练日操作');await tap('删除训练日');await tap('删除训练日');await saved(p);
    assert.deepEqual((await exportBackup(p)).snapshot.data.training_ideas[0].days.map(d=>d.name),['新日']);
    await p.locator('#open-plans').tap();await tap('思路操作');await tap('删除思路');
    await tap('删除思路');await saved(p);
    assert.equal(await p.locator('.plan-switch').count(),0);
    assert.equal(await pin(p).count(),0);
    const afterDelete=(await exportBackup(p)).snapshot.data;
    assert.deepEqual(afterDelete.training_ideas,snapshot.data.training_ideas.slice(1));
    assert(!Object.hasOwn(afterDelete,'x-repfolio-plan-pin-v1'));
    // Real #98 writer, including formerly opaque keys: actual UI restore, switch, re-export.
    historical=await testDevice(browser,options);const h=await open(historical);
    const old=Buffer.from(await readFile(new URL('./historical/v8-32e3e58-plan-extensions.zip.b64',import.meta.url),'utf8'),'base64');
    assert.equal(createHash('sha256').update(old).digest('hex'),'943a6d9dcc6ff568854f3eb451a164810426f4c98a327cdfc938d256e3202c5a');
    await openBackup(h);await pick(h,old);await btn(h,'确认导入').tap();await saved(h);
    await h.locator('#open-plans').tap();await btn(h,'切换思路：合成甲').tap();await btn(h,'合成乙').tap();await saved(h);
    const restored=(await exportBackup(h)).snapshot;
    assert.deepEqual(restored.data.training_ideas.map(i=>[i.id,i.current,i.cycle_days]),[['x',false,9],['y',true,3],['z',true,1]]);
    assert.deepEqual(restored.data['x-repfolio-plan-selection-v1'],{foreign:'preserve'});
    assert.equal(restored.data['x-repfolio-plan-selection-v1_'].id,'y');
    // A separate empty installed device with a long synthetic day and idea,
    // allowing the pointer to traverse a real clipped/scrollable sheet.
    const big=fixture(1);
    const item=(i)=>({id:'item-'+i,kind:'cardio',name:'项目 '+i,minutes:i+1,unknown:{i}});
    const days=Array.from({length:23},(_,i)=>({id:'day-'+i,name:'训练日 '+i,items:i===0?Array.from({length:23},(_,j)=>item(j)):[],unknown:i}));
    // Deliberately shuffled; ties retain display order, and the OR bucket ranks once.
    days[1].items=[['chest'],['core'],['back'],['quads','hamstrings'],['glutes']].map((parts,i)=>({
      id:'s'+i,kind:'strength',work_sets:[3,1,3,5,2][i],warmup_sets:1,
      directions:parts.map((part,j)=>({id:'dir'+j,name:'合成 '+part,part}))
    }));
    big.data.training_ideas=[{id:'long-idea',name:'长列表',days}];
    big.data.calendar_color_rules=[
      {id:'rule-first',pattern:'训练日 1',color:'violet'},
      {id:'rule-second',pattern:'训练日 1*',color:'orange'}
    ];
    await historical.close();historical=await testDevice(browser,{...options,viewport:{width,height:540}});
    const long=await open(historical);
    await openBackup(long);await pick(long,Buffer.from(await (await pack(big)).arrayBuffer()));await btn(long,'确认导入').tap();await saved(long);
    const lc=engine==='chromium'?await historical.newCDPSession(long):long._connection.toImpl(long).delegate._pageProxySession;
    let prior=[];
    async function send(type,points){
      const actual=engine==='webkit'&&type==='touchEnd'&&!points.length?prior:points;prior=points;
      await lc.send('Input.dispatchTouchEvent',{type,touchPoints:actual});
    }
    const panel=()=>long.locator('dialog[open]').last();
    const order=()=>panel().locator('.plan-sort-row').evaluateAll(rows=>rows.map(r=>r.dataset.id));
    const fullDrag=async(prefix)=>{
      const target=panel().locator('.gym-sort-grip').first(), box=await target.boundingBox(), d=await panel().boundingBox();
      const x=Math.round(box.x+box.width/2), y0=Math.round(box.y+box.height/2), y=Math.round(d.y+d.height-8);
      await send('touchStart',[{x,y:y0,id:1}]);
      for(let k=1;k<=6;k++)await send('touchMove',[{x,y:Math.round(y0+k*(y-y0)/6),id:1}]);
      await long.waitForFunction(()=>{const d=document.querySelector('dialog[open]');return d.scrollTop>=d.scrollHeight-d.clientHeight-2;});
      assert.deepEqual(await order(),Array.from({length:23},(_,i)=>prefix+i),'preview is not a committed order');
      await send('touchEnd',[]);
      assert.deepEqual(await order(),[...Array.from({length:22},(_,i)=>prefix+(i+1)),prefix+'0']);
    };
    await long.locator('#open-plans').tap();
    const ranking=async()=>{
      const metrics=long.locator('.plan-totals > div');
      assert.deepEqual(await metrics.locator('dt').allTextContents(),['股二 / 股四择一','胸','背','臀','核心']);
      assert.deepEqual(await metrics.locator('dd b').allTextContents(),['5','3','3','2','1']);
      const chart=await long.locator('.plan-capacity-strip').evaluate(e=>({
        hidden:e.getAttribute('aria-hidden'), width:e.getBoundingClientRect().width,
        gap:parseFloat(getComputedStyle(e).columnGap), segments:[...e.children].map(seg=>({
          width:seg.getBoundingClientRect().width,color:getComputedStyle(seg).backgroundColor,key:seg.dataset.planPart
        }))
      }));
      const dots=await metrics.locator('.plan-metric-dot').evaluateAll(nodes=>nodes.map(e=>({
        color:getComputedStyle(e).backgroundColor,key:e.dataset.planPart,hidden:e.getAttribute('aria-hidden')
      })));
      assert.equal(chart.hidden,'true');assert.equal(chart.segments.length,5);
      for(const [i,n] of [5,3,3,2,1].entries()){
        const seg=chart.segments[i],dot=dots[i];
        assert(Math.abs(seg.width-((chart.width-4*chart.gap)*n/14))<1);
        assert.equal(seg.key,dot.key);assert.equal(seg.color,dot.color);assert.equal(dot.hidden,'true');
        assert.notEqual(seg.color,'rgba(0, 0, 0, 0)');
      }
      const positions=await metrics.evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return [r.x,r.y];}));
      assert(positions[0][1]===positions[1][1] && positions[1][0]>positions[0][0] &&
        positions[2][0]===positions[0][0] && positions[2][1]>positions[0][1]);
    };
    const preVisual=await persisted(long);
    await ranking();
    const markers=long.locator('.plan-day-mark');
    assert.equal(await markers.count(),23);
    assert.equal(await markers.nth(0).getAttribute('data-cardio'),'');
    assert.equal(await markers.nth(1).getAttribute('data-workout-color'),'violet');
    assert.equal(await markers.nth(2).getAttribute('data-workout-color'),'blue');
    assert.equal(await markers.nth(10).getAttribute('data-workout-color'),'orange');
    await long.locator('#plans-view .plan-row').nth(1).tap();await ranking();
    assert.deepEqual(await persisted(long),preVisual);await layout(long,true,'添加训练项');
    if(process.env.PLAN_TOUCH_SHOTS)await long.screenshot({path:process.env.PLAN_TOUCH_SHOTS+'/'+engine+'-'+width+'-rank.png'});
    await btn(long,'‹ 长列表').tap();
    await long.locator('#plans-view .plan-row').first().tap();
    assert.equal(await long.locator('.plan-capacity-strip').count(),0);
    await btn(long,'‹ 长列表').tap();await btn(long,'排序').tap();
    // Pan from the caption, NOT the grip; it must scroll rather than move rows.
    const caption=await panel().locator('.plan-sort-row > strong').nth(3).boundingBox();
    const panX=Math.round(caption.x+12), panY=Math.round(caption.y+caption.height/2);
    await send('touchStart',[{id:1,x:panX,y:panY}]);
    for(let k=1;k<=6;k++)await send('touchMove',[{id:1,x:panX,y:panY-k*14}]);
    await send('touchEnd',[]);
    if(engine==='webkit'){
      // WPE exposes real touch pointer streams for dragging, but its injected
      // touch input does not always synthesize a native scroll gesture.
      assert(await panel().locator('.plan-sort-row > strong').first().evaluate(e=>{for(let n=e;n;n=n.parentElement){if(getComputedStyle(n).touchAction==='none')return false;if(n.matches('dialog'))return true;}return false;}));
      if(await panel().evaluate(e=>e.scrollTop===0)){
        // Verify the same scroll track reaches offscreen content;
        // mobile WPE also does not support wheel events.
        await panel().locator('.plan-sort-row > strong').last().scrollIntoViewIfNeeded();
      }
    }
    await long.waitForFunction(()=>document.querySelector('dialog[open]').scrollTop>0);
    assert.deepEqual(await order(),days.map(d=>d.id));
    // Wait for native fling momentum to settle; the first tap during an
    // active fling can be consumed by the browser to stop scrolling.
    await panel().evaluate(e=>new Promise(resolve=>{
      let top=e.scrollTop,stable=performance.now();
      const frame=now=>{if(e.scrollTop!==top){top=e.scrollTop;stable=now;}
        if(now-stable>=200)resolve();else requestAnimationFrame(frame);};
      requestAnimationFrame(frame);
    }));
    // A pan has not saved. Reopen before making a valid drag.
    await btn(long,'完成').tap();await saved(long);await btn(long,'排序').tap();
    await fullDrag('day-');
    await long.waitForFunction(()=>document.querySelector('dialog[open]')?.ariaBusy==='false');await btn(long,'完成').tap();await saved(long);
    await long.locator('#plans-view .plan-row').filter({hasText:/^训练日 0/}).tap();
    await layout(long,true,'添加训练项');
    await btn(long,'排序').tap();await fullDrag('item-');
    await long.waitForFunction(()=>document.querySelector('dialog[open]')?.ariaBusy==='false');await btn(long,'完成').tap();await saved(long);
    const result=(await exportBackup(long)).snapshot;
    const expected=structuredClone(big.data);
    const ordered=expected.training_ideas[0].days;
    const firstDay=ordered.shift();firstDay.items.push(firstDay.items.shift());ordered.push(firstDay);
    assert.deepEqual(result.data,expected);
    assert.deepEqual(await result.media.get('media/sample.png').arrayBuffer(),await big.media.get('media/sample.png').arrayBuffer());
    // Verify the stored winner survives rejection of an outdated sheet.
    await long.reload();await long.locator('#open-plans:enabled').tap();
    await btn(long,'排序').tap();
    const oldOrder=await order(), peer=await open(historical);
    try{
      await peer.locator('#open-plans').tap();
      await peer.locator('#plans-view .plan-row').first().tap();
      await btn(peer,'训练日操作').tap();await btn(peer,'重命名').tap();
      await peer.getByLabel('训练日名称',{exact:true}).fill('并发修改');await btn(peer,'保存').tap();await saved(peer);
      const winner=await persisted(peer);
      await panel().locator('.gym-sort-grip').first().press('ArrowDown');
      await panel().getByRole('alert').filter({hasText:/资料已在其他窗口更新/}).waitFor();
      assert.deepEqual(await order(),oldOrder);
      assert.deepEqual(await persisted(long),winner);
      await btn(long,'完成').tap();await saved(long);
      await long.reload();await long.locator('#open-plans:enabled').tap();
      assert.match(await long.locator('#plans-view .plan-row').first().innerText(),/并发修改/);
    }finally{await peer.close();}

    console.log('Plans: mixed items, shared alternatives, mobile editing, cancellation, reorder, offline and ZIP UI restore',width);
  } finally {await historical?.close();await fresh?.close();await ctx.close();}
}
