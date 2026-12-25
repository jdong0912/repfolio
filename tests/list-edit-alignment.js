import assert from 'node:assert/strict';
import { launchFixture } from './plan-training-fixture.js';
import { createWorkout } from '../app/workout-model.js';
import { createCardio } from '../app/cardio-model.js';
import { gymDisplayOrder } from '../app/gym-order.js';
import { pack } from '../app/archive.js';
import { testDevice } from './test-device.js';

const date='2028-02-02',single='2028-02-03',empty='2028-02-04';
const stamp=new Date(date+'T12:00:00Z');
const btn=(root,name)=>root.getByRole('button',{name,exact:true});
const read=p=>p.evaluate(async()=>{
  const {data,revision,media}=await(await import('/storage.js')).load();
  return {data,revision,media:[...media].map(([key,blob])=>[key,blob.type,blob.size])};
});
const near=(a,b,description)=>assert(Math.abs(a-b)<=1,description+': '+a+' vs '+b);
async function rail(scope,toggleSelector,headerSelector,arrowSelector){
  return scope.evaluate((root,{toggleSelector,headerSelector,arrowSelector})=>{
    const button=root.querySelector(toggleSelector),head=root.querySelector(headerSelector);
    const svg=button.querySelector('svg'),box=n=>n.getBoundingClientRect().toJSON();
    const b=box(button);
    return {button:b,head:box(head),root:box(root),icon:svg?box(svg):null,
      path:svg?.querySelector('path')?.getAttribute('d'),hidden:svg?.getAttribute('aria-hidden'),
      focusable:svg?.getAttribute('focusable'),color:getComputedStyle(button).color,
      arrows:[...root.querySelectorAll(arrowSelector)].map(n=>({...box(n),edge:n.closest('.venue-plan-row')?.getBoundingClientRect().right??b.right})),
      overflow:root.scrollWidth-root.clientWidth,viewport:innerWidth,globalOverflow:document.documentElement.scrollWidth-innerWidth};
  },{toggleSelector,headerSelector,arrowSelector});
}
function assertRail(r,note){
  assert(r.icon&&r.path&&r.hidden==='true'&&r.focusable==='false',note+' descriptive decorative SVG');
  assert(r.button.width>=44&&r.button.height>=44,note+' full touch target');
  assert(r.icon.width===20&&r.icon.height===20&&r.icon.left>=r.button.left-1&&r.icon.right<=r.button.right+1,note+' visible icon fits hit target');
  assert(r.head.right<=r.button.left+1,note+' header text never overlaps hit target');
  assert(r.button.left>=0&&r.button.right<=r.viewport+1&&r.overflow<=1&&r.globalOverflow<=1,note+' no horizontal overflow');
  assert(r.arrows.length>0);
  const axis=r.icon.left+r.icon.width/2, last=r.arrows.at(-1);
  near(axis,last.left+last.width/2,note+' rightmost arrow on the edit axis');
  for(const arrow of r.arrows)near(r.button.right-axis,arrow.edge-arrow.left-arrow.width/2,note+' same inset on each target');
  return r.path;
}

// Check the chart in the same installed library before switching to venues.
const allocation=[['back',11],['side_delts',9],['core',7],['chest',6],['biceps',2],['glutes',1]];
async function assertAllocation(page,width){
  const view=await page.locator('.plan-capacity').evaluate(root=>{
    const q=selector=>root.querySelector(selector),rect=n=>n.getBoundingClientRect().toJSON();
    const chart=q('.plan-capacity-ring'),metrics=root.querySelectorAll('.plan-metric');
    const arcs=[...chart.children].map((n,i)=>({
      key:n.dataset.planPart,stroke:getComputedStyle(n).stroke,start:-Number(n.getAttribute('stroke-dashoffset')),
      length:Number(n.getAttribute('stroke-dasharray').split(' ')[0]),radius:n.r.baseVal.value,
      value:Number(metrics[i].querySelector('b').textContent),color:getComputedStyle(metrics[i].querySelector('.plan-metric-dot')).backgroundColor
    }));
    return {arcs,chart:rect(chart),strip:rect(q('.plan-capacity-strip')),legend:rect(q('.plan-totals')),hidden:chart.getAttribute('aria-hidden'),
      number:rect(q('.plan-section .plan-measure')),total:Number(q('.plan-section b').textContent),
      panel:rect(root),dock:rect(document.querySelector('.dock')),overflow:root.scrollWidth-root.clientWidth};
  });
  const {chart,strip,legend,number,arcs,total}=view;
  assert.equal(view.hidden,'true');assert.equal(total,36);assert(view.overflow<=1);
  assert.deepEqual(arcs.map(a=>[a.key,a.value]),allocation);
  if(width<410){assert(chart.width===0&&strip.width>0);return;}
  assert(strip.width===0&&chart.width>100&&chart.right<legend.left&&view.panel.bottom<=view.dock.top);
  near(number.left+number.width/2,chart.left+chart.width/2,'center of total');
  near(number.top+number.height/2,chart.top+chart.height/2,'vertical center of total');
  const painted=arcs.reduce((sum,a)=>sum+a.length,0),gap=(2*Math.PI*arcs[0].radius-painted)/arcs.length;
  assert(gap>0&&gap<2);
  let start=gap/2;
  for(const a of arcs){
    assert.equal(a.stroke,a.color);
    assert(Math.abs(a.start-start)<.01&&Math.abs(a.length/painted-a.value/total)<.0001);
    start+=a.length+gap;
  }
}

export async function listEditAlignment({browser,options,open,openBackup,pick,saved}){
  const snapshot=launchFixture(),{data}=snapshot;
  const make=(id,name,d,gym_id,gym_name)=>({...createWorkout(stamp),id,name,date:d,gym_id,gym_name});
  data.workouts=[
    make('ordinary','Push',date,'g','测试馆'),
    make('long-session','超长训练名称'.repeat(14),date,'long-gym','长'.repeat(120)),
    make('single','Pull',single,'g','测试馆'),
  ];
  data.cardio=[{...createCardio('run',stamp),id:'cardio-mixed',date,duration_s:1000}];
  data.training_ideas=[{id:'cycle',name:'合成周期',days:[0,1,2].map(i=>({
    id:'day-'+i,name:'训练日 '+i,items:allocation.slice(2*i,2*i+2).map(([part,work_sets])=>({
      id:'item-'+part,kind:'strength',warmup_sets:0,work_sets,directions:[{id:'dir-'+part,part,name:'合成动作'}]
    }))
  }))}];
  const bytes=Buffer.from(await(await pack(snapshot)).arrayBuffer());
  const engine=browser.browserType().name();
  for(const [width,height] of [[320,568],[320,844],[390,844],[430,932]]){
    const context=await testDevice(browser,{...options,viewport:{width,height},timezoneId:'UTC'});
    try{
      const page=await open(context);await page.clock.setFixedTime(stamp);
      await openBackup(page);await pick(page,bytes);await btn(page.locator('dialog[open]').last(),'确认导入').tap();await saved(page);
      const baseline=await read(page);
      await btn(page,'训练').tap();
      const chip=d=>page.locator('.workout-day[data-date="'+d+'"]');
      const results=page.locator('.workout-day-results');
      const edit=btn(results,'管理当天训练');
      const dayRail=()=>rail(results,'.day-order-trigger','.workout-day-heading','.workout-record .arrow');
      await chip(date).tap();
      const rowNames=await results.locator('.workout-record-name').allTextContents();
      assert.equal(rowNames.length,3);
      const path=assertRail(await dayRail(),'calendar mixed '+width+'x'+height);
      if(process.env.REPFOLIO_LIST_EDIT_SCREENSHOTS){
        await edit.scrollIntoViewIfNeeded();
        await page.screenshot({path:process.env.REPFOLIO_LIST_EDIT_SCREENSHOTS+'/'+engine+'-'+width+'x'+height+'-calendar.png'});
      }
      await edit.tap({position:{x:3,y:22}});
      assert.equal(await results.locator('.day-inline-row').count(),3);
      assert.equal(await results.locator('.day-inline-delete').count(),3);
      assert.equal(await results.locator('.gym-sort-grip').count(),3);
      assert.equal(await results.locator('.list-edit-icon').count(),0);
      await results.locator('.day-inline-delete').first().tap();
      await btn(page.locator('dialog[open]').last(),'取消').tap();
      await btn(results,'完成').tap();
      assert.deepEqual(await results.locator('.workout-record-name').allTextContents(),rowNames);
      await chip(single).tap();
      assertRail(await dayRail(),'calendar singleton '+width+'x'+height);
      await edit.tap({position:{x:40,y:22}});
      assert.equal(await results.locator('.day-inline-delete').count(),1);
      assert.equal(await results.locator('.gym-sort-grip').count(),0);
      await btn(results,'完成').tap();
      assert.equal(await chip(single).getAttribute('aria-pressed'),'true');
      await chip(empty).tap();
      assert.equal(await edit.count(),0);
      assert.deepEqual(await read(page),baseline,'calendar browse/manage/cancel/Done are read-only');

      await btn(page,'计划').tap();await assertAllocation(page,width);await btn(page,'方案').tap();
      const groups=page.locator('.venue-gym-group');
      const expectedIds=[...gymDisplayOrder(data).map(g=>g.id),...new Set(data.training_plans.filter(p=>p.gym_id&&!data.gyms.some(g=>g.id===p.gym_id)).map(p=>p.gym_id)),''].filter(id=>data.training_plans.some(p=>(p.gym_id??'')===id));
      assert.deepEqual(await groups.evaluateAll(nodes=>nodes.map(n=>n.dataset.gymId)),expectedIds);
      for(const id of expectedIds){
        const group=groups.filter({has:page.locator('.venue-group-label[id="'+(id?'venue-group-label-gym-'+id:'venue-group-label-unbound')+'"]')});
        const groupPlans=data.training_plans.filter(p=>(p.gym_id??'')===id);
        const info=await rail(group,'.venue-group-toggle','.venue-group-label','.venue-plan-row .plan-chevron');
        assert.equal(assertRail(info,'venue '+id+' '+width+'x'+height),path,'same semantic glyph geometry');
        assert.equal(info.color,'rgb(101, 108, 121)','restrained gray');
        assert.deepEqual(await group.locator('.venue-plan-row').evaluateAll(nodes=>nodes.map(row=>row.dataset.id)),groupPlans.map(p=>p.id));
        assert.deepEqual(await group.locator('.venue-plan-row .venue-plan-stats').allTextContents(),groupPlans.map(p=>p.items.length+' 项 · '+p.items.reduce((n,i)=>n+i.work_sets,0)+' 正式组'));
        if(id==='g'&&process.env.REPFOLIO_LIST_EDIT_SCREENSHOTS){
          await group.locator('.venue-group-toggle').scrollIntoViewIfNeeded();
          await page.screenshot({path:process.env.REPFOLIO_LIST_EDIT_SCREENSHOTS+'/'+engine+'-'+width+'x'+height+'-venue.png'});
        }
        if(id==='g'||id==='long-gym'||id===''){
          const toggle=btn(group,'管理');await toggle.tap({position:{x:3,y:22}});
          assert.equal(await group.locator('.venue-group-manage-row').count(),groupPlans.length);
          assert.equal(await group.locator('.venue-group-delete').count(),groupPlans.length);
          assert.equal(await group.locator('.list-edit-icon').count(),0);
          await group.locator('.venue-group-delete').first().tap();
          await btn(page.locator('dialog[open]').last(),'取消').tap();
          const done=btn(group,'完成');
          const textCenter=await done.evaluate(button=>{
            const range=document.createRange();range.selectNodeContents(button);
            const text=range.getBoundingClientRect();return text.left+text.width/2;
          });
          near(textCenter,info.icon.left+info.icon.width/2,'Done label stays on the edit icon axis');
          await done.tap();
          const restored=await rail(group,'.venue-group-toggle','.venue-group-label','.venue-plan-row .plan-chevron');
          assertRail(restored,'venue restored '+id);
        }
      }
      assert.deepEqual(await read(page),baseline,'all visual management interactions are read-only');
      console.log('shared list-edit axis, hit targets, long content, singleton/mixed/empty, cancellation and no writes: '+engine+' '+width+'x'+height);
    }finally{await context.close();}
  }
}
