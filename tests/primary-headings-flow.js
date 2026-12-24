import assert from 'node:assert/strict';
import { join } from 'node:path';
import { testDevice } from './test-device.js';
import { fixture } from './fixture.js';
import { createWorkout } from '../app/workout-model.js';
import { createCardio } from '../app/cardio-model.js';
import { pack } from '../app/archive.js';

export async function primaryHeadingsFlow({browser, options, open, openBackup, pick, saved, catalogRevision}) {
  const seed = fixture(20);
  for (let i=0;i<17;i++) seed.data.gyms.push({id:'gym-'+i,name:'合成场馆 '+i});
  const stamp = new Date('2031-10-17T12:00:00Z');
  const synthetic = (r, date) => ({...r, date});
  seed.data.workouts = []; seed.data.cardio = [];
  const counts = {strength:new Set(), cardio:new Set()};
  for(let i=0;i<13;i++) {
    const month = new Date(Date.UTC(2030,9+i,1)).toISOString().slice(0,7);
    for(let day=1;day<= (i===12 ? 17:28);day++){
      const date=month+'-'+String(day).padStart(2,'0');
      if(i !== 4 && (day+i)%5 < (i%3)+1){
        counts.strength.add(date);seed.data.workouts.push(synthetic(createWorkout(stamp),date));
      }
      if(i === 4 ? day === 1 : (day+i)%7 < (i%2)+1){
        counts.cardio.add(date);seed.data.cardio.push(synthetic({...createCardio('run',stamp),duration_s:600},date));
      }
    }
  }
  seed.data.workouts.push(synthetic(createWorkout(stamp),seed.data.workouts[0].date));
  const lifetime = new Set([...counts.strength,...counts.cardio]).size;
  const bytes = Buffer.from(await (await pack(seed)).arrayBuffer());
  const engine = browser.browserType().name();
  const near = (a,b,msg) => assert(Math.abs(a-b)<.55, msg + ': '+a+' vs '+b);
  const btn = (p,name)=>p.getByRole('button',{name,exact:true});
  for (const width of [320,390]) {
    const context = await testDevice(browser,{...options,viewport:{width,height:740}});
    try {
      const p=await open(context);
      const tabIds=['records','plans','library','gyms','journey','more'];
      const labels=['训练','计划','动作库','健身房','历程','更多'];
      const checkDock=async current=>{
        const dock=p.locator('nav > :visible');
        assert.deepEqual(await dock.allTextContents(),labels);
        const geometry=await dock.evaluateAll(rows=>rows.map(n=>({
          id:n.id,x:n.getBoundingClientRect().x,right:n.getBoundingClientRect().right,
          current:n.getAttribute('aria-current'),tabIndex:n.tabIndex
        })));
        assert.deepEqual(geometry.map((n,i)=>n.id),tabIds.map(id=>id===current?id+'-current':'open-'+id));
        assert.deepEqual(geometry.map((n,i)=>n.current==='page'?i:-1).filter(i=>i>=0),[tabIds.indexOf(current)]);
        for(let i=0;i<geometry.length;i++) {
          assert(geometry[i].x>=0&&geometry[i].right<=width+1);
          if(i) assert(geometry[i].x>=geometry[i-1].right-.55);
          assert.equal(geometry[i].tabIndex,tabIds[i]===current?-1:0);
        }
      };
      await p.reload();
      await p.clock.setFixedTime(stamp);
      await p.locator('#open-plans:enabled').waitFor();
      await checkDock('records');
      await p.locator('#open-plans').focus();
      assert.equal(await p.evaluate(()=>document.activeElement.id),'open-plans');
      // Native sequential focus follows source order, not a CSS order override.
      for(const id of ['open-library','open-gyms','open-journey','open-more']) {
        await p.keyboard.press('Tab');
        assert.equal(await p.evaluate(()=>document.activeElement.id),id);
      }
      await p.keyboard.press('Shift+Tab');
      assert.equal(await p.evaluate(()=>document.activeElement.id),'open-journey');
      await p.keyboard.press('Shift+Tab');
      assert.equal(await p.evaluate(()=>document.activeElement.id),'open-gyms');
      await p.keyboard.press('Enter');
      await checkDock('gyms');
      assert.equal(await p.evaluate(()=>document.activeElement.id),'gyms-heading');
      await p.locator('#open-journey').tap();
      assert.equal(await p.locator('.journey-number strong').textContent(),'0');
      assert.equal(await p.locator('.journey-cover time').count(),0);
      const emptyGrid=p.locator('.journey-grid').first();
      assert.deepEqual(await p.locator('.journey-series-stat strong').allTextContents(),['0','0','0']);
      await emptyGrid.focus();await p.keyboard.press('Home');
      assert.deepEqual(await p.locator('.journey-series-stat strong').allTextContents(),['—','—','—']);
      assert.deepEqual(await p.locator('.journey-bar[data-preview] .journey-bar-value').allTextContents(),['—','—','—']);
      assert.match(await emptyGrid.getAttribute('aria-valuetext'),/无记录$/);
      await p.keyboard.press('End');
      assert.deepEqual(await p.locator('.journey-series-stat strong').allTextContents(),['—','—','—']);
      await p.keyboard.press('Escape');
      assert.deepEqual(await p.locator('.journey-series-stat strong').allTextContents(),['0','0','0']);
      await openBackup(p); await pick(p,bytes); await btn(p,'确认导入').tap(); await saved(p);
      await checkDock('library'); // successful import still returns to the action library
      const nav = async tab => {
        const button=p.locator('#open-'+tab);
        if (await button.isVisible()) await button.tap();
        await p.locator('#'+tab+'-view:visible').waitFor();
        await checkDock(tab);
      };
      const revision = await catalogRevision(p);
      await nav('journey');
      assert.equal(await p.locator('.journey-cover time').getAttribute('datetime'),seed.data.workouts[0].date < seed.data.cardio[0].date ? seed.data.workouts[0].date : seed.data.cardio[0].date);
      assert.deepEqual(await p.locator('.journey-cover strong').allTextContents(),[lifetime,counts.strength.size,counts.cardio.size].map(String));
      assert.equal(await p.locator('.journey-grid .journey-bar').count(),36);
      assert.equal(await p.locator('.journey-trend-head span').textContent(),'2030.11 — 2031.10');
      assert.equal(await p.locator('.journey-asof').textContent(),'10月 · 至17日');
      assert.equal(await catalogRevision(p),revision,'viewing historical counts must not write');
      assert(await p.locator('.journey-cover').evaluate(card=>{
        const number=card.querySelector('.journey-number'), strong=number.querySelector('strong');
        const original=strong.textContent, digits=number.style.getPropertyValue('--digits');
        try {
          return [original,'1234','12345'].every(sample=>{
            strong.textContent=sample;number.style.setProperty('--digits',Math.max(3,sample.length));
            const box=s=>card.querySelector(s).getBoundingClientRect();
            const mark=box('.journey-mark'), date=box('time'), num=box('.journey-number');
            return date.bottom+4<=mark.top && num.right+8<=mark.left && mark.right<=card.getBoundingClientRect().right;
          });
        } finally {strong.textContent=original;number.style.setProperty('--digits',digits);}
      }),'header date, count and mark have distinct areas even for five digits');
      if(process.env.JOURNEY_SHOTS) {
        await p.waitForFunction(()=>!document.querySelector('#message').textContent);
        await p.screenshot({path:join(process.env.JOURNEY_SHOTS,engine+'-'+width+'-journey.png')});
      }
      // Genuine browser touch input across the plot, including empty space,
      // resynchronizes all series; no catalog change or remembered selection.
      const grids=p.locator('.journey-grid');
      const bins=Array.from({length:12},(_,i)=>{
        const prefix=new Date(Date.UTC(2030,10+i,1)).toISOString().slice(0,7);
        const count=set=>[...set].filter(d=>d.startsWith(prefix)).length;
        return [count(new Set([...counts.strength,...counts.cardio])),count(counts.strength),count(counts.cardio)];
      });
      const verify=async(index,preview)=>{
        await p.waitForFunction(({index,preview})=>[...document.querySelectorAll('.journey-grid')].every(grid=>
          grid.children[index].hasAttribute('data-selected')&&grid.children[index].hasAttribute('data-preview')===preview),{index,preview});
        const selected=await p.locator('.journey-bar[data-selected]').evaluateAll(bars=>bars.map(b=>[...b.parentElement.children].indexOf(b)));
        assert.deepEqual(selected,[index,index,index]);
        assert.deepEqual(await p.locator('.journey-series-stat strong').allTextContents(),bins[index].map(String));
        assert.deepEqual(await p.locator('.journey-bar[data-preview] .journey-bar-value').allTextContents(),preview?bins[index].map(String):[]);
        assert.deepEqual(await grids.evaluateAll(ns=>ns.map(n=>n.getAttribute('aria-valuenow'))),Array(3).fill(String(index+1)));
        const date=new Date(Date.UTC(2030,10+index,1));
        assert.equal(await p.locator('.journey-asof').textContent(),index===11?'10月 · 至17日':date.getUTCFullYear()+'年'+(date.getUTCMonth()+1)+'月');
        if(preview)assert(await p.locator('.journey-bar[data-preview]').evaluateAll(bars=>bars.every(bar=>{
          const b=bar.getBoundingClientRect(), n=bar.firstElementChild.getBoundingClientRect();
          const short=bar.classList.contains('journey-short');
          return n.width>0&&n.height>0&&Math.abs(n.x+n.width/2-b.x-b.width/2)<1&&
            (short?n.bottom<=b.top-2:n.top>=b.top&&n.bottom<=b.bottom&&n.left>=b.left-.5&&n.right<=b.right+.5);
        })), 'selected values have legible centered positions or short-bar fallbacks');
      };
      const touchClient=engine==='chromium'?await context.newCDPSession(p):p._connection.toImpl(p).delegate._pageProxySession;
      let lastTouch=[];
      const touch=async(type,points=[])=>{
        const actual=engine==='webkit'&&type==='touchEnd'&&!points.length?lastTouch:points;
        lastTouch=points;
        await touchClient.send('Input.dispatchTouchEvent',{type,touchPoints:actual});
      };
      const point=async(row,index,altY=false,id=1)=>{
        const b=await grids.nth(row).boundingBox();
        return {id,x:Math.round(b.x+(index+.5)*b.width/12),y:Math.round(b.y+(altY?6:b.height/2))};
      };
      await verify(11,false);
      // Trusted mouse word-selection on a chart tick must not select the
      // number, while adjacent ordinary text remains copyable.
      const selectedText=()=>p.evaluate(()=>String(getSelection()).trim());
      await p.locator('.journey-trend-head h2').dblclick({position:{x:8,y:8}});
      assert((await selectedText()).length>0, 'ordinary text next to chart remains selectable');
      await p.evaluate(()=>getSelection().removeAllRanges());
      const tick=p.locator('.journey-axis span').nth(2);
      await tick.dblclick();
      assert.equal(await selectedText(),'', 'axis text must not become a selection');
      const menuAllowed=loc=>loc.evaluate(n=>n.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true})));
      assert.equal(await menuAllowed(tick),false);
      assert.equal(await menuAllowed(p.locator('.journey-months span').first()),false);
      assert.equal(await menuAllowed(p.locator('.journey-trend-head h2')),true);
      for(const row of [0,1,2]){
        const a=await point(row,3,true); // zero/short values, tap above any bars
        await touch('touchStart',[a]); await verify(3,true);
        if(row===0) {
          assert.equal(await menuAllowed(grids.nth(row)),false);
          await verify(3,true); // a long-press menu attempt does not cancel or reset the scrub
        }
        if(row===0&&process.env.JOURNEY_SHOTS) await p.screenshot({path:join(process.env.JOURNEY_SHOTS,engine+'-'+width+'-scrub-short.png')});
        await touch('touchMove',[await point(row,7,true)]); await verify(7,true);
        if(row===0&&process.env.JOURNEY_SHOTS) await p.screenshot({path:join(process.env.JOURNEY_SHOTS,engine+'-'+width+'-scrub.png')});
        await touch('touchMove',[await point(row,0,true)]); await verify(0,true);
        await touch('touchEnd'); await verify(11,false);
      }
      // A stationary touch is a preview too; release restores the current month.
      const tapPoint=await point(2,1,true);
      await touch('touchStart',[tapPoint]);await verify(1,true);
      await touch('touchEnd');await verify(11,false);
      // Page restoration while a contact is held cannot resurrect the preview.
      await touch('touchStart',[tapPoint]);await verify(1,true);
      await p.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
      await verify(11,false);
      await touch('touchMove',[await point(2,5,true)]);await verify(11,false);
      await touch('touchEnd');
      await p.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
      await verify(11,false);
      // A second contact outside the plot cancels the preview; the original
      // finger cannot reactivate it by continuing the scrub.
      const a=await point(1,4), b=await point(1,8), other={id:2,x:a.x-48,y:a.y-25};
      await touch('touchStart',[a]); await verify(4,true);
      await touch('touchStart',[a,other]); await verify(11,false);
      await touch('touchMove',[b,other]); await verify(11,false);
      await touch('touchEnd'); await verify(11,false);
      // Pinch zoom is native; reset its emulated scale before later mouse
      // coordinates and safe-area assertions, not in the app.
      if(engine==='chromium'){
        await touchClient.send('Emulation.setPageScaleFactor',{pageScaleFactor:1});
        await p.waitForFunction(()=>window.visualViewport.scale===1);
      }
      // Mouse press and release, and stable keyboard preview until Escape/blur.
      const mouseA=await point(1,4),mouseB=await point(1,8);
      await p.mouse.move(mouseA.x,mouseA.y);await p.mouse.down();await verify(4,true);
      await p.mouse.move(mouseB.x,mouseB.y);await verify(8,true);
      await p.mouse.up();await verify(11,false);
      await grids.nth(0).focus();await p.keyboard.press('Home');await verify(0,true);
      await p.keyboard.press('ArrowRight');await verify(1,true);
      await p.keyboard.press('End');await verify(11,true);
      await p.keyboard.press('Escape');await verify(11,false);
      await p.keyboard.press('ArrowLeft');await verify(10,true);
      await nav('library');await nav('journey');await verify(11,false);
      assert.equal(await catalogRevision(p),revision,'scrubbing is not a data mutation');
      assert(await grids.evaluateAll(ns=>ns.every(n=>getComputedStyle(n).touchAction.includes('pan-y')&&getComputedStyle(n).touchAction.includes('pinch-zoom'))));
      console.log('Journey synchronized touch/multi-touch/mouse/keyboard previews '+engine+' '+width+'px');
      const metrics = tab => p.locator('#'+tab+'-heading').evaluate(h=>{
        const marker=document.createElement('span');
        marker.style.cssText='display:inline-block;width:0;height:0;vertical-align:baseline';
        h.append(marker);
        const baseline=marker.getBoundingClientRect().top;
        marker.remove();
        const rect=h.getBoundingClientRect();
        const style=getComputedStyle(h);
        return {x:rect.x,y:rect.y,height:rect.height,baseline,font:style.font,
          width:document.documentElement.scrollWidth,viewport:innerWidth};
      });
      const cdp = engine==='chromium' ? await context.newCDPSession(p) : null;
      for (const inset of [0,37]) {
        // Chromium overrides the platform env() value itself; WebKit exposes
        // no such automation API. Supply the input to the shared formula there.
        const side=cdp && inset ? 28 : 0;
        if (cdp) await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:inset,right:0,bottom:0,left:side}});
        else if(inset) await p.evaluate(n=>document.documentElement.style.setProperty('--primary-safe-top',n+'px'),inset);
        await nav('library');
        const ref=await metrics('library');
        near(ref.x,Math.max(18,side)+2,'page gutter + title inset'); near(ref.y,inset+9,'safe top + 9');
        const check=async tab=>{
          const m=await metrics(tab);
          for (const key of ['x','y','height','baseline']) near(m[key],ref[key],tab+' '+key);
          assert.equal(m.font,ref.font); assert.equal(m.width,m.viewport);
        };
        for (const tab of tabIds) {
          await nav(tab); await check(tab);
          const snap=async suffix=>{
            if(process.env.PRIMARY_TITLE_SHOTS && inset===0)
              await p.screenshot({path:join(process.env.PRIMARY_TITLE_SHOTS,engine+'-'+width+'-'+suffix+'.png'),
                clip:{x:0,y:0,width,height:116}});
          };
          await snap(tab);
          if(tab==='gyms'){
            await btn(p,'排序').tap(); await check(tab); await snap('gyms-sort');
            await btn(p,'完成健身房排序').tap(); await check(tab);
          }
        }
      }
      // The first-level alignments must not make ordinary gyms sticky, disable
      // library's sticky header, or move its scroll position between tab visits.
      const scroll=y=>p.locator('#content').evaluate((s,n)=>{s.scrollTop=n;return s.scrollTop;},y);
      await nav('library'); assert.equal(await scroll(160),160);
      near((await metrics('library')).y,46,'library stays pinned');
      await nav('gyms'); assert.equal(await scroll(160),160);
      near((await metrics('gyms')).y,46-160,'normal gym header scrolls');
      await nav('library'); assert.equal(await p.locator('#content').evaluate(s=>s.scrollTop),160);
      await nav('gyms'); assert.equal(await p.locator('#content').evaluate(s=>s.scrollTop),160);
      await scroll(0); await btn(p,'排序').tap(); await scroll(160);
      near((await metrics('gyms')).y,46,'sorting header stays pinned');
      await btn(p,'完成健身房排序').tap();
      // On a short viewport retain the existing static primary headers, without
      // applying that rule to the gym's explicit reorder toolbar.
      await p.setViewportSize({width,height:480});
      await nav('library'); await scroll(0); await scroll(100);
      near((await metrics('library')).y,46-100,'short library header scrolls');
      await nav('gyms'); await scroll(0); await btn(p,'排序').tap(); await scroll(100);
      near((await metrics('gyms')).y,46,'short sorting toolbar remains pinned');
      await btn(p,'完成健身房排序').tap();
      await nav('journey');await scroll(0);
      const firstPlot=grids.first();
      await firstPlot.scrollIntoViewIfNeeded();
      const startScroll=await p.locator('#content').evaluate(n=>n.scrollTop);
      const pan=await point(0,5);
      await touch('touchStart',[pan]);await verify(5,true);
      for(let k=1;k<=7;k++)await touch('touchMove',[{...pan,y:pan.y-k*12}]);
      await touch('touchEnd');await verify(11,false);
      if(engine==='chromium') await p.waitForFunction(start=>document.querySelector('#content').scrollTop>start,startScroll);
      // WPE injected touch streams can omit native scroll synthesis; gesture
      // cancellation still passes, and the scroll track is reachable.
      else await grids.last().scrollIntoViewIfNeeded();
      assert.equal(await catalogRevision(p),revision);
      console.log('Primary tab title baselines '+engine+' '+width+'px: equal at 0/37px insets, sort, stickiness, scroll restoration');
    } finally { await context.close(); }
  }
}
