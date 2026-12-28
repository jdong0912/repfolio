import { openSettings } from './settings-navigation.js';
import assert from 'node:assert/strict';
import { pack } from '../app/archive.js';
import { createWorkout, createWorkoutSet, workoutAction } from '../app/workout-model.js';
import { query } from '../app/query.js';
import { fixture } from './fixture.js';
import { selectWorkoutDate } from './workout-calendar-flow.js';

const stamp = new Date('2028-02-04T14:30:00Z');
const day = '2028-02-04';
const oldName = '器械熟悉日';
const btn = (p, name) => p.getByRole('button', { name, exact: true }).last();
const record = (p, name) => p.locator('.workout-record').filter({
  has: p.locator('.workout-record-name').getByText(name,{exact:true}),
});
const scroller = p => p.locator('#content');
const scroll = p => scroller(p).evaluate(n=>n.scrollTop);
const opened = (p, name) => p.locator('#records-view.workout-open h1').getByText(name,{exact:true}).waitFor();
const ready = p => p.locator('.workout-save-mark[data-state="idle"]').waitFor({state:'attached'});

export async function workoutMiniFlow({browser,options,open,openBackup,exportBackup,pick,saved,catalogRevision,disconnect,connect}) {
  const cases = [
    [390,844,'Push · 轻量',true],
    [320,720,'Pull · Extra long session 蓝色绳索、窄距划船与后束训练',true],
  ];
  if (browser.browserType().name() === 'webkit') cases.push([390,844,'Push · 轻量',false]);
  for (const [width,height,name,mobile] of cases) {
    const ctx = await browser.newContext({...options,isMobile:mobile,viewport:{width,height},timezoneId:'UTC'});
    try {
      const source=fixture(14), data=source.data;
      const fresh={...createWorkout(stamp),date:day,name,elapsed_ms:52*60000+3000};
      fresh.actions=query(data).filter(r=>r.type==='equipment').map(r=>{
        const move=workoutAction(r,r.actions[0]);
        move.sets.push({...createWorkoutSet(move),weight:32.5,reps:10});
        return move;
      });
      const old={...createWorkout(new Date(stamp.getTime()-120000)),date:day,name:oldName,
        running_since:stamp.getTime()-60000};
      data.workouts=[fresh,old];
      const bytes=Buffer.from(await(await pack(source)).arrayBuffer());
      const p=await open(ctx);
      await p.clock.setFixedTime(stamp);
      const mini=p.locator('.workout-mini');
      const miniTime=mini.locator('.workout-mini-time');
      const resume = who=>p.getByRole('button',{name:'返回计时中的训练：'+who,exact:true});
      const back=btn(p,'返回训练记录');
      const title=p.locator('#records-heading');
      await mini.waitFor({state:'hidden'});
      await openBackup(p);
      await pick(p,bytes);
      await btn(p,'确认导入').click();
      await saved(p);
      await resume(oldName).waitFor();
      await btn(p,'训练').tap();
      await selectWorkoutDate(p,day);
      await record(p,name).tap();
      await opened(p,name);
      await mini.waitFor({state:'hidden'});
      const revision0=await catalogRevision(p);
      await btn(p,'开始训练计时').tap();
      await btn(p,'停止训练计时').waitFor();
      await ready(p);
      const committed=await catalogRevision(p);
      assert.equal(committed,revision0+1,'the timer start is the only record write');
      const mainAction=p.locator('.workout-action-header .row').nth(5);
      await mainAction.tap();
      assert.equal(await mainAction.getAttribute('aria-expanded'),'true');
      await scroller(p).evaluate(n=>{n.scrollTop=0;});
      if (browser.browserType().name() === 'chromium') {
        // Hit the actual app with trusted touch packets, not dispatchEvent()
        // or a raw scrollTop assignment for the user's downward navigation.
        const client = await ctx.newCDPSession(p);
        const x = Math.round(width / 2), start = height - 90;
        const send = (type,y) => client.send('Input.dispatchTouchEvent',{
          type,touchPoints:y===null?[]:[{x,y,id:11}],
        });
        await send('touchStart',start);
        for (let i=1;i<=12;i++) {
          await send('touchMove',start-i*36);
          await p.waitForTimeout(16);
        }
        await send('touchEnd',null);
        // Do not detach: CDP input teardown can reset subsequent mobile taps.
      } else if (!mobile) {
        await p.mouse.move(width/2,height/2);
        await p.mouse.wheel(0,409);
      } else {
        // Mobile WebKit exposes real tap, but neither wheel nor touch drag.
        // Set the deep offset for mobile; also run the entire scenario with
        // WebKit's trusted wheel input in our extra narrow desktop viewport.
        await scroller(p).evaluate(n=>{n.scrollTop=409;});
      }
      await p.waitForFunction(()=>document.getElementById('content').scrollTop>350);
      // A single equal pair can catch a pause between compositor wheel/touch
      // updates. Require a quiet interval rather than sampling during momentum.
      let before=await scroll(p), stable=0;
      for (let i=0;i<24 && stable<3;i++) {
        await p.waitForTimeout(90);
        const next=await scroll(p);
        stable=next===before?stable+1:0;
        before=next;
      }
      assert(stable>=3,'trusted scrolling settled before tapping Back');
      const lastScroll=await scroll(p);
      assert(lastScroll>350);
      const header=await p.locator('.workout-running-toolbar').boundingBox();
      assert(header && header.y>=0 && header.y<10,'Back remains available while deep in a running workout');
      assert.equal(await p.locator('nav').isVisible(),false);
      if (process.env.REPFOLIO_MINI_SCREENSHOTS) {
        await p.locator('#message:empty').waitFor({state:'attached'});
        await p.screenshot({path:process.env.REPFOLIO_MINI_SCREENSHOTS+'/mini-detail-'+browser.browserType().name()+'-'+width+'.png'});
      }
      await p.evaluate(()=>document.addEventListener('click', function captureBack(event) {
        if (!event.target.closest('.workout-back')) return;
        window.testExitScroll = document.getElementById('content').scrollTop;
        window.testExitTrusted = event.isTrusted;
        document.removeEventListener('click',captureBack,true);
      }, {capture:true}));
      if (!mobile) {
        // Locator.tap may scroll into view before dispatch, even for an already
        // visible sticky descendant. Hit its actual viewport location using a
        // trusted touch packet; do not allow Playwright to move the scroller.
        const point=await back.evaluate(n=>{
          const r=n.getBoundingClientRect(), x=r.left+r.width/2, y=r.top+r.height/2;
          return {x,y,hit:document.elementFromPoint(x,y)?.closest('.workout-back')===n,
            scroll:document.getElementById('content').scrollTop};
        });
        assert(point.hit,'sticky Back owns its visible viewport center: '+JSON.stringify(point));
        assert(Math.abs(point.scroll-lastScroll)<=8,'scroll stayed settled before trusted Back input: '+JSON.stringify({point,lastScroll}));
        await p.touchscreen.tap(point.x,point.y);
      } else {
        await back.tap();
      }
      await resume(name).waitFor();
      assert.equal(await miniTime.textContent(),'52:03');
      await btn(p,'计划').tap();
      await resume(name).waitFor();
      assert.equal(await p.locator('nav [aria-current="page"]:visible').innerText(),'计划');
      assert.deepEqual(await p.locator('nav > :visible').allTextContents(),['训练','计划','动作','健身房','HIIT','历程']);
      await btn(p,'HIIT').tap();
      await resume(name).waitFor();
      assert.equal(await p.locator('nav [aria-current="page"]:visible').innerText(),'HIIT');
      assert.equal(await miniTime.textContent(),'52:03');
      await btn(p.locator('nav'),'动作').tap();
      await resume(name).waitFor();
      const libraryTime=new Date(stamp.getTime()+17000);
      await p.clock.setFixedTime(libraryTime);
      await p.waitForFunction(()=>document.querySelector('.workout-mini-time').textContent==='52:20');
      const measure=()=>mini.evaluate((bar)=>{
        const a=bar.getBoundingClientRect(), nav=bar.nextElementSibling.getBoundingClientRect();
        const contents=document.querySelector('#content').getBoundingClientRect();
        const title=bar.querySelector('.workout-mini-title');
        const clock=bar.querySelector('.workout-mini-time'), time=clock.getBoundingClientRect();
        const arrow=bar.querySelector('svg').getBoundingClientRect();
        return {gap:nav.top-a.bottom,height:a.height,left:a.left,right:a.right,viewWidth:innerWidth,viewHeight:innerHeight,
          navBottom:nav.bottom, bodyBottom:contents.bottom,barTop:a.top, trimmed:title.scrollWidth>title.clientWidth,
          clockFits:clock.scrollWidth<=clock.clientWidth && time.right<arrow.left && arrow.right<=a.right,
          textRight:title.getBoundingClientRect().right,timeLeft:time.left};
      });
      const fit=await measure();
      assert(fit.height>=44 && fit.gap>=6 && fit.left>=0 && fit.right<=fit.viewWidth && fit.navBottom<fit.viewHeight);
      assert(fit.bodyBottom<=fit.barTop && fit.textRight<fit.timeLeft);
      assert(fit.clockFits,'the elapsed value clears the return arrow');
      if(width===320) assert(fit.trimmed,'a long title ellipsizes before the elapsed value');
      if (process.env.REPFOLIO_MINI_SCREENSHOTS) {
        await p.locator('#message:empty').waitFor({state:'attached'});
        await p.screenshot({path:process.env.REPFOLIO_MINI_SCREENSHOTS+'/mini-library-'+browser.browserType().name()+'-'+width+'.png'});
      }
      if (width===320) {
        // Reuse the long title at the design width, including the extra hour digit.
        await p.setViewportSize({width:440,height:956});
        await p.clock.setFixedTime(new Date(stamp.getTime()+3600000-fresh.elapsed_ms));
        await p.waitForFunction(()=>document.querySelector('.workout-mini-time').textContent==='1:00:00');
        const hour=await measure();
        assert.equal(hour.left,hour.viewWidth-hour.right);
        assert.equal(hour.right-hour.left,326);
        assert.equal(hour.height,46);
        assert.equal(hour.gap,8);
        assert(hour.trimmed && hour.textRight<hour.timeLeft && hour.clockFits);
        await p.keyboard.press('Tab');
        await mini.focus();
        assert(await mini.evaluate(n=>n.matches(':focus-visible') && getComputedStyle(n).outlineStyle==='none'),
          'keyboard focus follows the shared button styling');
        await p.clock.setFixedTime(libraryTime);
        await p.setViewportSize({width,height});
      }
      const search=p.locator('#search');
      await search.focus();
      await p.setViewportSize({width,height:height-240});
      await p.locator('html[data-soft-keyboard]').waitFor({state:'attached'});
      await mini.waitFor({state:'hidden'});
      await p.setViewportSize({width,height});
      await search.evaluate(n=>n.blur());
      await p.locator('html[data-soft-keyboard]').waitFor({state:'detached'});
      await resume(name).waitFor();
      await btn(p,'部位').tap();
      await p.locator('dialog[open]').waitFor();
      await mini.waitFor({state:'hidden'});
      await p.keyboard.press('Escape');
      await p.locator('dialog[open]').waitFor({state:'detached'});
      await resume(name).waitFor();
      await btn(p,'健身房').tap();
      await resume(name).waitFor();
      await openSettings(p);
      await resume(name).waitFor();
      await resume(name).tap();
      await opened(p,name);
      await mini.waitFor({state:'hidden'});
      const restored=await scroll(p), {atTap,trusted}=await p.evaluate(()=>({atTap:window.testExitScroll,trusted:window.testExitTrusted}));
      const offsets=JSON.stringify({width,mobile,lastScroll,atTap,restored,trusted});
      console.log('sticky Back offsets:',offsets);
      assert(trusted && Number.isFinite(atTap),'a trusted click hit the sticky Back: '+offsets);
      assert(Math.abs(atTap-lastScroll)<=8,'tapping the sticky Back does not scroll up to the original header: '+offsets);
      assert(Math.abs(restored-atTap)<=2,'shortcut restores the exact scroll offset last used by the workout: '+offsets);
      assert.equal(await mainAction.getAttribute('aria-expanded'),'true','shortcut remembers expanded actions');
      assert.equal(await title.evaluate(n=>n===document.activeElement),true,'focus follows the resumed workout');
      assert.equal(await catalogRevision(p),committed,'browse, ticking and resume do not write workouts');
      await back.tap();
      await btn(p,'新建训练').tap();
      await btn(p,'自由力量训练').waitFor();
      await mini.waitFor({state:'hidden'});
      await p.keyboard.press('Escape');
      await resume(name).waitFor();
      await record(p,name).tap();
      assert.equal(await mainAction.getAttribute('aria-expanded'),'false','opening a history row is still a fresh open');
      assert.equal(await scroll(p),0);
      await back.tap();

      if (width === 390 && mobile) {
        // A typed, unsaved cardio draft must not be interrupted or committed
        // simply because a strength timer remains active.
        await btn(p,'新建训练').tap();
        await btn(p,'手动记录有氧').tap();
        await btn(p,'跑步').tap();
        const seconds = p.locator('.cardio-form [name="seconds"]');
        await seconds.fill('35');
        assert.equal(await mini.isVisible(),false);
        await mini.evaluate(button=>button.click()); // stale/programmatic activation cannot leave the draft
        await opened(p,'跑步');
        assert.equal(await seconds.inputValue(),'35');
        await btn(p,'‹ 项目').tap();
        await btn(p,'‹ 训练').tap();
        await resume(name).waitFor();
        assert.equal(await catalogRevision(p),committed,'discarded draft made no write and did not interrupt the strength clock');
      }

      await disconnect(ctx);
      await p.reload();
      await p.locator('#records-view .workout-calendar').waitFor();
      await p.clock.setFixedTime(new Date(stamp.getTime()+61000));
      await resume(name).waitFor();
      await p.waitForFunction(()=>document.querySelector('.workout-mini-time').textContent==='53:04');
      await resume(name).tap();
      await opened(p,name);
      assert.equal(await mainAction.getAttribute('aria-expanded'),'false','scroll and disclosure are session-only UI state');
      await mainAction.tap();
      const reps=p.locator('.workout-movement').nth(5).getByLabel('第 1 组次数',{exact:true});
      await reps.fill('11');
      await ready(p);
      await btn(p,'停止训练计时').tap();
      await btn(p,'开始训练计时').waitFor();
      await ready(p);
      await back.tap();
      await resume(oldName).waitFor();
      await resume(oldName).tap();
      await opened(p,oldName);
      await btn(p,'训练选项').tap();
      await btn(p,'删除这次训练').tap();
      await btn(p,'删除训练').tap();
      await p.locator('dialog[open]').waitFor({state:'detached'});
      await mini.waitFor({state:'hidden'});
      const archived=(await exportBackup(p)).snapshot.data.workouts;
      assert.equal(archived.length,1);
      assert.equal(archived[0].id,fresh.id);
      assert.equal(archived[0].running_since,null);
      assert.equal(archived[0].elapsed_ms,53*60000+4000);
      assert.equal(archived[0].actions[5].sets[0].reps,11);
      const input=browser.browserType().name()==='chromium' ? 'trusted touch drag' : mobile ? 'mobile tap with deep scroll' : 'native wheel scroll';
      console.log('workout mini-player:', width+'px', input, 'passed');
    } finally {
      await connect(ctx);
      await ctx.close();
    }
  }
  console.log('training mini-player: exact resume, live timer, keyboard, dialogs, offline, and parallel sessions passed');
}
