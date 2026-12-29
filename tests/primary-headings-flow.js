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
      if(i !== 4 && i !== 8 && (day+i)%5 < (i%3)+1){
        counts.strength.add(date);
        const w=synthetic(createWorkout(stamp),date);
        // Vary raw milliseconds; month i=5 contains only unknown/active
        // timers, so it has observed strength days but unknown duration.
        w.elapsed_ms=i===5?(day%2?0:1260000):1260000+(day+i)%7*19003;
        if(i===5&&day%2===0)w.running_since=stamp.getTime();
        seed.data.workouts.push(w);
      }
      if(i !== 5 && i !== 8 && (i === 4 ? day === 1 : (day+i)%7 < (i%2)+1)){
        counts.cardio.add(date);seed.data.cardio.push(synthetic({...createCardio('run',stamp),duration_s:601+(day+i)%5*37},date));
      }
    }
  }
  seed.data.workouts.push(synthetic({...createWorkout(stamp),elapsed_ms:3060001},seed.data.workouts[0].date));
  // Future entries do not contribute days or durations.
  seed.data.workouts.push(synthetic({...createWorkout(stamp),elapsed_ms:86400000},'2031-10-18'));
  seed.data.cardio.push(synthetic({...createCardio('run',stamp),duration_s:1800},'2031-11-01'));
  const beforeToday=r=>r.date<='2031-10-17';
  // Independent reduction of raw saved records; do not import the app's
  // journey model or sum already-rounded display hours.
  function durationFor(records,prefix,kind){
    const selected=records.filter(r=>beforeToday(r)&&(!prefix||r.date.startsWith(prefix)));
    const known=kind==='strength'?selected.filter(r=>r.running_since===null&&r.elapsed_ms>0):selected.filter(r=>r.duration_s>0);
    const ms=known.reduce((sum,r)=>sum+(kind==='strength'?r.elapsed_ms:r.duration_s*1000),0);
    return {ms:selected.length&&!known.length?null:ms,known:known.length,sessions:selected.length};
  }
  function durationBins(prefix=''){
    const s=durationFor(seed.data.workouts,prefix,'strength'),c=durationFor(seed.data.cardio,prefix,'cardio');
    const total=s.sessions+c.sessions&&!s.known&&!c.known?null:(s.ms??0)+(c.ms??0);
    return [total,s.ms,c.ms];
  }
  const lifetimeDuration=durationBins();
  const rounded=ms=>ms===null?'—':(Math.floor((ms+180000)/360000)/10).toFixed(1);
  const hours=ms=>ms===null?'—':String(Math.floor((ms+1800000)/3600000));
  const lifetime = new Set([...counts.strength,...counts.cardio]).size;
  const bytes = Buffer.from(await (await pack(seed)).arrayBuffer());
  const engine = browser.browserType().name();
  const near = (a,b,msg) => assert(Math.abs(a-b)<.55, msg + ': '+a+' vs '+b);
  const btn = (p,name)=>p.getByRole('button',{name,exact:true});
  for (const width of [320,390]) {
    const context = await testDevice(browser,{...options,viewport:{width,height:740}});
    try {
      const p=await open(context);
      // A resize clears the chart preview. Finish it before the next gesture.
      const settleResize=()=>p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const tabIds=['records','plans','library','gyms','hiit','journey'];
      const labels=['训练','计划','动作','健身房','HIIT','历程'];
      let minimumWidth=44;
      const checkDock=async current=>{
        const dock=p.locator('nav > :visible');
        assert.deepEqual(await dock.allTextContents(),labels);
        const geometry=await dock.evaluateAll(rows=>rows.map(n=>{
          const {x,y,width,height,right}=n.getBoundingClientRect();
          return {id:n.id,x,right,width,height,current:n.getAttribute('aria-current'),tabIndex:n.tabIndex,
            hit:n.contains(document.elementFromPoint(x+width/2,y+height/2))};
        }));
        assert.deepEqual(geometry.map((n,i)=>n.id),tabIds.map(id=>id===current?id+'-current':'open-'+id));
        assert.deepEqual(geometry.map((n,i)=>n.current==='page'?i:-1).filter(i=>i>=0),[tabIds.indexOf(current)]);
        for(let i=0;i<geometry.length;i++) {
          const {hit,width:w,height:h}=geometry[i];
          assert(hit&&w>=minimumWidth-.03&&h>=44,'unobstructed tab target: '+tabIds[i]);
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
      for(const id of ['open-library','open-gyms','open-hiit','open-journey']) {
        await p.keyboard.press('Tab');
        assert.equal(await p.evaluate(()=>document.activeElement.id),id);
      }
      await p.keyboard.press('Shift+Tab');
      assert.equal(await p.evaluate(()=>document.activeElement.id),'open-hiit');
      await p.keyboard.press('Enter');
      await checkDock('hiit');
      assert.equal(await p.evaluate(()=>document.activeElement.id),'hiit-heading');
      assert.equal(await p.locator('#hiit-heading').innerText(),'HIIT');
      assert.equal(await p.locator('#hiit-rows .hiit-exercise-row').count(),17);
      await p.locator('#open-gyms').focus();
      await p.keyboard.press('Enter');
      await checkDock('gyms');
      assert.equal(await p.evaluate(()=>document.activeElement.id),'gyms-heading');
      await p.locator('#open-journey').tap();
      assert.equal(await btn(p,'统计').getAttribute('aria-pressed'),'true');
      assert.equal(await p.locator('.moment-album').count(),0);
      assert.equal(await p.locator('.journey-number strong').textContent(),'0');
      assert.equal(await p.locator('.journey-cover time').count(),0);
      const emptyGrid=p.locator('.journey-grid').first();
      assert.deepEqual(await p.locator('.journey-series-stat strong').allTextContents(),['0','0','0']);
      await emptyGrid.focus();await p.keyboard.press('Home');
      assert.deepEqual(await p.locator('.journey-series-stat strong').allTextContents(),['—','—','—']);
      assert.deepEqual(await p.locator('.journey-bar[data-preview] .journey-bar-value').allTextContents(),['—','—','—']);
      assert(await p.locator('.journey-bar[data-selected]').evaluateAll(bars=>bars.length===3&&bars.every(bar=>{
        const mark=getComputedStyle(bar,'::before'), grid=bar.parentElement.getBoundingClientRect();
        const b=bar.getBoundingClientRect(), step=grid.width/12;
        return b.height===0 && Math.abs(b.left+b.width/2-grid.left-step/2)<1 &&
          Math.abs(parseFloat(mark.width)-step)<1 && parseFloat(mark.height)>=grid.height && mark.pointerEvents==='none';
      })), 'the selected month stays visible and hit-transparent without giving an empty bar a height');
      assert.match(await emptyGrid.getAttribute('aria-valuetext'),/无记录$/);
      await p.keyboard.press('End');
      assert.deepEqual(await p.locator('.journey-series-stat strong').allTextContents(),['—','—','—']);
      await p.keyboard.press('Escape');
      assert.deepEqual(await p.locator('.journey-series-stat strong').allTextContents(),['0','0','0']);
      await btn(p,'时长').tap();
      assert.deepEqual(await p.locator('.journey-series-stat strong').allTextContents(),['—','—','—']);
      assert.equal(await p.locator('.journey-total-duration strong').textContent(),'0');
      await btn(p,'天数').tap();
      await openBackup(p); await pick(p,bytes); await btn(p,'确认导入').tap(); await saved(p);
      await checkDock('library'); // successful import still returns to the action library
      const nav = async tab => {
        const button=p.locator('#open-'+tab);
        if (await button.isVisible()) await button.tap();
        await p.locator('#'+tab+'-view:visible').waitFor();
        await checkDock(tab);
      };
      const revision = await catalogRevision(p);
      await nav('hiit');
      assert.equal(await p.locator('#hiit-heading').innerText(),'HIIT');
      assert.equal(await p.locator('#hiit-rows .hiit-exercise-row').count(),17);
      assert.equal(await catalogRevision(p),revision,'viewing HIIT presets does not mutate data');
      await nav('journey');
      assert.equal(await p.locator('.journey-cover time').getAttribute('datetime'),seed.data.workouts[0].date < seed.data.cardio[0].date ? seed.data.workouts[0].date : seed.data.cardio[0].date);
      assert.equal(await p.locator('.journey-number strong').textContent(),String(lifetime));
      assert.deepEqual(await p.locator('.journey-breakdown .journey-value:not(.journey-hours) > strong').allTextContents(),[counts.strength.size,counts.cardio.size].map(String));
      assert.equal(await p.locator('.journey-total-duration strong').textContent(),hours(lifetimeDuration[0]));
      assert.deepEqual(await p.locator('.journey-breakdown .journey-hours strong').allTextContents(),lifetimeDuration.slice(1).map(hours));
      assert.equal(await p.locator('.journey-grid .journey-bar').count(),36);
      assert.equal(await p.locator('.journey-range').textContent(),'2030.11 — 2031.10');
      assert.equal(await p.locator('.journey-asof').textContent(),'10月 · 至17日');
      assert.equal(await catalogRevision(p),revision,'viewing historical counts must not write');
      assert(await p.locator('.journey-cover').evaluate(card=>{
        const number=card.querySelector('.journey-number'), strong=number.querySelector('strong');
        const original=strong.textContent, digits=number.style.getPropertyValue('--digits');
        try {
          return [original,'1234','12345'].every(sample=>{
            strong.textContent=sample;number.style.setProperty('--digits',Math.max(3,sample.length));
            const box=s=>card.querySelector(s).getBoundingClientRect();
            const mark=box('.journey-total-duration'), date=box('time'), num=box('.journey-number');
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
        await grids.nth(row).scrollIntoViewIfNeeded();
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
      // The duration chart uses the same three synced plots. Assert exact raw
      // duration bars and independent display rounding, unknown vs zero,
      // shared scale and month interaction without touching the database.
      const dayViewport=p.viewportSize();
      await p.evaluate(()=>{document.activeElement?.blur?.();document.querySelector('#content').scrollTop=0;});
      try{
        if(width===390){
          await p.setViewportSize({width:440,height:956});
          assert(await p.locator('.journey-body').evaluate(e=>{
            const root=document.documentElement, app=e.closest('#app');
            root.style.setProperty('--primary-safe-top','62px');
            app.style.setProperty('--dock-bottom','34px');
            try {
              const rect=n=>n.getBoundingClientRect();
              const mini=rect(app.querySelector('.workout-mini:not([hidden])'));
              const labels=rect(e.querySelector('.journey-months'));
              const grids=[...e.querySelectorAll('.journey-grid')].map(rect);
              return mini.height>0 && labels.bottom+2<=mini.top &&
                grids.every(g=>Math.abs(g.left-labels.left)<1 && Math.abs(g.right-labels.right)<1) &&
                [...e.querySelectorAll('.journey-value')].every(v=>v.scrollWidth<=v.clientWidth+1);
            } finally {
              root.style.removeProperty('--primary-safe-top');
              app.style.removeProperty('--dock-bottom');
            }
          }), '440px portrait fits all three aligned plots above the running workout');
        }
        for(const w of [320,390,430]){
          await p.setViewportSize({width:w,height:844});
          if(process.env.JOURNEY_SHOTS)await p.screenshot({path:join(process.env.JOURNEY_SHOTS,engine+'-'+w+'-days.png')});
          const fit=await p.locator('.journey-body').evaluate(e=>{
            const body=e.getBoundingClientRect();
            return {width:e.clientWidth,scroll:e.scrollWidth,viewport:innerWidth,document:document.documentElement.scrollWidth,
              over:[...e.querySelectorAll('*')].map(n=>({node:n.tagName+'.'+n.className,text:n.textContent.slice(0,24),bounds:n.getBoundingClientRect().toJSON()})).filter(n=>n.bounds.width>0&&n.bounds.height>0&&(n.bounds.right>body.right+1||n.bounds.left<body.left-1))};
          });
          assert(fit.scroll<=fit.width+1&&fit.document<=fit.viewport+1,'day mode overflow at '+w+': '+JSON.stringify(fit));
        }
      }finally{await p.setViewportSize(dayViewport);}
      await btn(p,'时长').tap();
      assert.equal(await btn(p,'时长').getAttribute('aria-pressed'),'true');
      assert.deepEqual(await p.locator('.journey-series-stat h3').allTextContents(),['总训练时长','力量','有氧']);
      const durationMonths=Array.from({length:12},(_,i)=>durationBins(new Date(Date.UTC(2030,10+i,1)).toISOString().slice(0,7)));
      // Shared nice ceiling is derived independently from highest raw total.
      const maxHours=Math.max(...durationMonths.map(m=>(m[0]??0)/3600000));
      let ceiling=1;
      if(maxHours>0&&maxHours<1)ceiling=[.2,.4,.6,.8,1].find(n=>n>=maxHours);
      else outer:for(let scale=1;;scale*=10)for(const factor of [1,2,3,4,5,6,8,10]){
        if(factor*scale>=maxHours){ceiling=factor*scale;break outer;}
      }
      for(let k=0;k<3;k++){
        assert.deepEqual(await p.locator('.journey-axis').nth(k).locator('span').allTextContents(),[ceiling,ceiling/2,0].map(String));
        const heights=await grids.nth(k).locator('.journey-bar').evaluateAll(bs=>bs.map(b=>parseFloat(b.style.height)));
        for(let i=0;i<12;i++)assert(Math.abs(heights[i]-(durationMonths[i][k]??0)/3600000/ceiling*100)<.01,
          'raw duration height mismatch '+k+'/'+i);
      }
      const verifyTime=async(index,preview)=>{
        await p.waitForFunction(({index,preview})=>[...document.querySelectorAll('.journey-grid')].every(grid=>
          grid.children[index].hasAttribute('data-selected')&&grid.children[index].hasAttribute('data-preview')===preview),{index,preview});
        const expected=durationMonths[index].map(rounded);
        assert.deepEqual(await p.locator('.journey-series-stat strong').allTextContents(),expected);
        assert.deepEqual(await p.locator('.journey-bar[data-preview] .journey-bar-value').allTextContents(),preview?expected:[]);
        assert.deepEqual(await grids.evaluateAll(bs=>bs.map(b=>b.getAttribute('aria-valuenow'))),Array(3).fill(String(index+1)));
        assert((await grids.first().getAttribute('aria-valuetext')).includes('小时'));
        if(preview)assert(await p.locator('.journey-bar[data-preview]').evaluateAll(bars=>bars.every(bar=>{
          const b=bar.getBoundingClientRect(),n=bar.firstElementChild.getBoundingClientRect(),g=bar.parentElement.getBoundingClientRect();
          return n.width>0&&n.height>0&&n.bottom<=b.top-2&&n.left>=g.left-1&&n.right<=g.right+1;
        })), 'duration decimal preview always readable above the bar and inside chart edges');
        const date=new Date(Date.UTC(2030,10+index,1));
        assert.equal(await p.locator('.journey-asof').textContent(),index===11?'10月 · 至17日':date.getUTCFullYear()+'年'+(date.getUTCMonth()+1)+'月');
      };
      await verifyTime(11,false);
      // Month i=4 has measured cardio only (strength 0.0); i=5 contains
      // observed strength but exclusively unknown/active timers (—).
      assert.equal(durationMonths[3][1],0);assert.deepEqual(durationMonths[4],[null,null,0]);assert.deepEqual(durationMonths[7],[0,0,0]);
      for(const row of [0,1,2]){
        const q=await point(row,3,true);await touch('touchStart',[q]);await verifyTime(3,true);
        await touch('touchMove',[await point(row,4,true)]);await verifyTime(4,true);
        await touch('touchMove',[await point(row,7,true)]);await verifyTime(7,true);
        await touch('touchEnd');await verifyTime(11,false);
      }
      await grids.nth(1).focus();await p.keyboard.press('Home');await verifyTime(0,true);
      await p.keyboard.press('ArrowRight');await verifyTime(1,true);
      await p.keyboard.press('Escape');await verifyTime(11,false);
      const mouse1=await point(1,4),mouse2=await point(1,8);
      await p.mouse.move(mouse1.x,mouse1.y);await p.mouse.down();await verifyTime(4,true);
      await p.mouse.move(mouse2.x,mouse2.y);await verifyTime(8,true);
      await p.mouse.up();await verifyTime(11,false);
      // Moment tab is independent, inactive plots removed. Mode selection
      // persists for this in-memory visit, but any scrub preview is reset.
      await grids.nth(1).focus();await p.keyboard.press('Home');await verifyTime(0,true);
      await btn(p,'瞬间').tap();
      assert.equal(await btn(p,'瞬间').getAttribute('aria-pressed'),'true');
      assert.equal(await p.locator('.journey-grid').count(),0);
      assert.equal(await p.locator('.journey-cover').count(),0);
      await p.locator('.moment-add').waitFor();
      await nav('library');await nav('journey');
      assert.equal(await btn(p,'瞬间').getAttribute('aria-pressed'),'true');
      await btn(p,'统计').tap();await verifyTime(11,false);
      assert.equal(await p.locator('.moment-album').count(),0);
      const previousViewport=p.viewportSize();
      await p.evaluate(()=>{document.activeElement?.blur?.();document.querySelector('#content').scrollTop=0;});
      for(const w of [320,390,430]){
        await p.setViewportSize({width:w,height:844});
        assert(await p.locator('.journey-body').evaluate(e=>e.scrollWidth<=e.clientWidth+1&&document.documentElement.scrollWidth<=innerWidth+1));
        const period=await p.locator('.journey-trend-period').evaluate(e=>[...e.children].map(n=>n.getBoundingClientRect().toJSON()));
        assert(period.length===2&&Math.abs(period[0].top-period[1].top)<=1&&period[0].right<=period[1].left+1,
          'period range and current month fit one line at '+w);
        if(process.env.JOURNEY_SHOTS)await p.screenshot({path:join(process.env.JOURNEY_SHOTS,engine+'-'+w+'-duration.png')});
      }
      await p.setViewportSize(previousViewport);
      await settleResize();
      await btn(p,'天数').tap();await verify(11,false);
      assert.equal(await catalogRevision(p),revision,'duration viewing or tab switching must not write');
      console.log('Journey synchronized day/duration touch/mouse/keyboard previews '+engine+' '+width+'px');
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
        // Six full 44px targets fit even at the simulated 28px side inset.
        minimumWidth=44;
        if (cdp) await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:inset,right:0,bottom:0,left:side}});
        else if(inset) await p.evaluate(n=>document.documentElement.style.setProperty('--primary-safe-top',n+'px'),inset);
        await nav('library');
        const ref=await metrics('library');
        near(ref.x,Math.max(18,side)+2,'page gutter + title inset'); near(ref.y,inset+9,'safe top + 9');
        const check=async tab=>{
          // Title baseline compares the page top, not the intentionally
          // retained scroll from earlier three-chart or subview gestures.
          await p.locator('#content').evaluate(n=>n.scrollTop=0);
          const m=await metrics(tab);
          for (const key of ['x','y','height','baseline']) near(m[key],ref[key],tab+' '+key);
          assert.equal(m.font,ref.font); assert.equal(m.width,m.viewport);
        };
        const createNames={records:'新建训练',plans:/^新建训练(思路|方案)$/,library:'新建',gyms:'添加健身房'};
        const createGeometry=tab=>p.getByRole('button',{name:createNames[tab],exact:true}).evaluate(n=>{
          const metrics=e=>{const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2,r.width,r.height];};
          return [metrics(n),metrics(n.firstElementChild)];
        });
        const createRef=await createGeometry('library');
        for (const tab of tabIds) {
          await nav(tab); await check(tab);
          if (inset) {
            const lens=await p.locator('nav').evaluate(bar=>{
              // Sample the final lens geometry without a fixed delay per tab.
              for (const slide of bar.getAnimations({subtree:true})) {
                if (slide.transitionProperty === 'translate') slide.finish();
              }
              const style=getComputedStyle(bar,'::before');
              const active=bar.querySelector('[aria-current]:not([hidden])').getBoundingClientRect();
              const start=bar.getBoundingClientRect().x+bar.clientLeft+parseFloat(style.left);
              const steps=(parseFloat(style.translate)||0)/100;
              return {center:start+parseFloat(style.width)*(steps+.5),target:active.x+active.width/2,
                moving:bar.getAnimations({subtree:true}).length};
            });
            assert.equal(lens.moving,0);
            near(lens.center,lens.target,tab+' selected lens center');
          }
          if(Object.hasOwn(createNames,tab)){
            const [target,face]=await createGeometry(tab);
            assert.deepEqual([target,face],createRef,tab+' create target and painted face match the library');
            assert.deepEqual(target.slice(2),[44,44]);assert.deepEqual(face.slice(2),[38,38]);
            assert.deepEqual(face.slice(0,2),target.slice(0,2));
          }
          if(tab==='records'||tab==='library'){
            const selector=tab==='records'?'.cardio-history-link, #open-settings, .workout-create':'#inbox-open, #add';
            assert(await p.locator(selector).evaluateAll((nodes)=>{
              const boxes=nodes.map(n=>n.getBoundingClientRect());
              return boxes.length===nodes.length && nodes.every((node,i)=>{
                const b=boxes[i];
                return b.width>=44&&b.height>=44&&
                  Math.abs(b.y+b.height/2-boxes[0].y-boxes[0].height/2)<.5&&
                  (!i||b.left>=boxes[i-1].right-.5)&&
                  [b.left+2,b.left+b.width/2,b.right-2].every(x=>
                    node.contains(document.elementFromPoint(x,b.y+b.height/2)));
              });
            }),'contextual header actions retain matched centers and distinct hit areas');
          }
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
      await nav('hiit'); assert.equal(await p.locator('#content').evaluate(s=>s.scrollTop),0);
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
      // Main segmented controls share the Journey visual dimensions, while
      // their actual buttons remain unobstructed 44px touch targets. Check at
      // the primary portrait size without changing the smaller chart control.
      if(width===390){
        await p.setViewportSize({width:440,height:956});await settleResize();
        const samples=[];
        for(const tab of ['plans','hiit','journey']){
          await p.locator('#open-'+tab).tap();
          await p.locator('#'+tab+'-view:visible').waitFor();
          await scroll(0);
          const group=p.locator('#'+tab+'-view header .plan-segments').first();
          await group.waitFor();
          const measure=()=>group.evaluate(g=>{
            const r=g.getBoundingClientRect(), track=getComputedStyle(g,'::before');
            const buttons=[...g.querySelectorAll(':scope > button')];
            const current=buttons.find(b=>b.getAttribute('aria-pressed')==='true');
            const selected=getComputedStyle(current,'::before'), b=current.getBoundingClientRect();
            return {
              width:r.width,track:r.height-parseFloat(track.top)-parseFloat(track.bottom),
              pill:b.height-parseFloat(selected.top)-parseFloat(selected.bottom),
              font:getComputedStyle(current).fontSize,targets:buttons.map(n=>{
                const q=n.getBoundingClientRect(),x=q.left+q.width/2;
                const hit=y=>n.contains(document.elementFromPoint(x,y));
                return [q.width,q.height,hit(q.top+1),hit(q.bottom-1)];
              }),
              iconCount:g.querySelectorAll('svg').length,
            };
          });
          const sample=await measure();
          samples.push(sample);
          near(sample.track,41,tab+' painted track');
          near(sample.pill,35,tab+' painted selection');
          assert(sample.targets.every(([w,h,top,bottom])=>w>=44&&h>=44&&top&&bottom),tab+' touch edges stay reachable');
          assert.equal(sample.iconCount,tab==='journey'?0:2);
          const buttons=group.locator(':scope > button');
          // Sample during the actual tap, before a busy runner can miss a short effect.
          await group.evaluate(g=>{
            const page=g.closest('.page');
            window.segmentTargets=null;
            page.addEventListener('click',()=>{
              const current=page.querySelector('header .plan-segments [aria-pressed=true]');
              window.segmentTargets=current.getAnimations({subtree:true}).map(a=>a.effect.pseudoElement);
            },{once:true});
          });
          await buttons.nth(1).tap();
          assert.equal(await buttons.nth(1).getAttribute('aria-pressed'),'true');
          assert.deepEqual(await p.evaluate(()=>window.segmentTargets),['::before'],tab+' moves only the paint');
          near((await measure()).pill,35,tab+' second selected pill');
          await buttons.nth(0).tap();
          assert.equal(await buttons.nth(0).getAttribute('aria-pressed'),'true');
          if(tab==='journey'){
            near(await p.locator('.journey-mode button').first().evaluate(b=>b.getBoundingClientRect().height),30,'secondary trend control remains compact');
            const hero=await p.locator('.journey-number').evaluate(n=>({
              digits:parseFloat(getComputedStyle(n.querySelector('strong')).fontSize),
              unit:parseFloat(getComputedStyle(n.querySelector('small')).fontSize),
              feature:n.parentElement.getBoundingClientRect().height,
            }));
            near(hero.digits,75.2,'three-digit lifetime count uses the refined scale');
            near(hero.unit,16,'lifetime count unit unchanged');
            near(hero.feature,92,'lifetime feature keeps its reserved height');
          }
          if(process.env.REPFOLIO_SEGMENT_SHOTS)await p.screenshot({path:join(process.env.REPFOLIO_SEGMENT_SHOTS,engine+'-'+tab+'-440.png'),animations:'disabled'});
        }
        assert(samples.every(s=>s.font===samples[0].font),'consistent segment label size');
        console.log('Top-level Plan/HIIT/Journey segments: 41px track, 35px selection, 44px actual hit targets, identical labels at 440x956');
        await p.setViewportSize({width,height:740});await settleResize();
      }
      // Optional synthetic stress capture for review. The stored duration
      // bound permits individually safe values whose sum exceeds MAX_SAFE;
      // test real display/geometry using two valid completed sessions.
      if(process.env.JOURNEY_SHOTS&&width===390){
        // A mock-like normal capture without the intentionally active
        // historical timer in the behavior fixture. All active sessions
        // remain unmeasured, so the day/hour statistics stay identical.
        await p.evaluate(async()=>{
          const {load,edit}=await import('/storage.js');
          await edit(await load(),d=>{for(const w of d.workouts)if(w.running_since!==null){w.running_since=null;w.elapsed_ms=0;}});
        });
        await p.reload();await p.locator('#open-journey:enabled').waitFor();await nav('journey');
        // Actual portrait safe insets in Chromium; WPE lacks a matching
        // platform-inset override, so feed its normal top CSS input.
        if(cdp)await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:49,right:0,bottom:34,left:0}});
        else await p.evaluate(()=>document.documentElement.style.setProperty('--primary-safe-top','49px'));
        for(const mode of ['天数','时长']){
          await btn(p,mode).tap();
          for(const w of [320,390,430]){
            await p.setViewportSize({width:w,height:844});
            await p.evaluate(()=>{document.activeElement?.blur?.();document.querySelector('#content').scrollTop=0;});
            // At a portrait height with no active mini timer, the chart's
            // entire month-label strip should be visually above the dock.
            const portrait=await p.evaluate(()=>{
              const b=document.querySelector('.journey-months').getBoundingClientRect();
              const n=document.querySelector('nav').getBoundingClientRect();
              return {lastMonthBottom:b.bottom,dockTop:n.top};
            });
            assert(portrait.lastMonthBottom<=portrait.dockTop-2,'portrait chart ticks clipped by dock at '+w+': '+JSON.stringify(portrait));
            await p.screenshot({path:join(process.env.JOURNEY_SHOTS,engine+'-'+w+'-clean-'+(mode==='天数'?'days':'duration')+'.png')});
          }
        }
        await p.setViewportSize({width,height:844});
        if(cdp)await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:0,right:0,bottom:0,left:0}});
        else await p.evaluate(()=>document.documentElement.style.removeProperty('--primary-safe-top'));
        await p.evaluate(async()=>{
          const {load,edit}=await import('/storage.js'),{createWorkout}=await import('/workout-model.js');
          await edit(await load(),d=>{
            const stamp=new Date('2031-10-17T12:00:00Z');
            d.workouts=[8640000000000000,8639999999999999].map(elapsed_ms=>({...createWorkout(stamp),elapsed_ms,date:'2031-10-17'}));
            d.cardio=[];
          });
        });
        await p.reload();await p.locator('#open-journey:enabled').waitFor();await nav('journey');await btn(p,'时长').tap();
        assert.equal(await p.locator('.journey-total-duration strong').textContent(),'4800000000');
        assert.deepEqual(await p.locator('.journey-series-stat strong').allTextContents(),['4800000000.0','4800000000.0','0.0']);
        for(const w of [320,390,430]){
          await p.setViewportSize({width:w,height:844});
          await settleResize();
          const fit=await p.locator('.journey-body').evaluate(e=>{
            const b=e.getBoundingClientRect(),rect=n=>n.getBoundingClientRect();
            const overflow=[...e.querySelectorAll('.journey-value,.journey-axis span,.journey-range,.journey-asof')].filter(n=>{
              const r=rect(n);return r.width>0&&(r.left<b.left-1||r.right>b.right+1||n.scrollWidth>n.clientWidth+1);
            }).map(n=>[n.className,n.textContent,rect(n).toJSON()]);
            const ink=n=>{const r=document.createRange();r.selectNodeContents(n);return r.getBoundingClientRect();};
            const within=(r,b)=>r.left>=b.left-1&&r.right<=b.right+1;
            const textFits=[...e.querySelectorAll('.journey-value')].every(v=>[...v.children].every(c=>
              within(ink(c),rect(v))&&parseFloat(getComputedStyle(c).fontSize)>=11));
            const cardTracks=rect(e.querySelector('.journey-number')).right<=rect(e.querySelector('.journey-total-duration')).left+1;
            const chartTracks=[...e.querySelectorAll('.journey-series')].every(row=>
              rect(row.querySelector('.journey-series-stat .journey-value')).right<=rect(row.querySelector('.journey-plot')).left+1&&
              [...row.querySelectorAll('.journey-axis span')].every(n=>within(ink(n),rect(row.querySelector('.journey-axis')))));
            const ticks=[...e.querySelectorAll('.journey-months span')].filter(n=>n.textContent).map(n=>rect(n));
            const tickGaps=ticks.slice(1).map((t,i)=>t.left-ticks[i].right);
            return {overflow,textFits,cardTracks,chartTracks,tickGaps,width:e.clientWidth,scroll:e.scrollWidth};
          });
          assert.deepEqual(fit.overflow,[],'huge saved durations overlap/overflow at '+w+': '+JSON.stringify(fit));
          assert(fit.scroll<=fit.width+1&&fit.textFits&&fit.cardTracks&&fit.chartTracks,'huge duration text/axis overlaps at '+w+': '+JSON.stringify(fit));
          assert(fit.tickGaps.length===4&&fit.tickGaps.every(gap=>gap>=0),'huge duration month labels overlap or disappear at '+w+': '+JSON.stringify(fit));
          await grids.first().focus();await p.keyboard.press('End');
          assert(await p.locator('.journey-bar[data-preview] .journey-bar-value').evaluateAll(ns=>ns.length===3&&ns.every(n=>{
            const r=n.getBoundingClientRect(),g=n.parentElement.parentElement.getBoundingClientRect();
            return r.left>=g.left-1&&r.right<=g.right+1&&r.width>0;
          })), 'huge duration decimal scrub label must fit grid');
          await p.screenshot({path:join(process.env.JOURNEY_SHOTS,engine+'-'+w+'-duration-huge.png')});
          await p.keyboard.press('Escape');
        }
      }
    } finally { await context.close(); }
  }
}
