import assert from 'node:assert/strict';
import { fixture } from './fixture.js';
import { pack } from '../app/archive.js';
import { createWorkout } from '../app/workout-model.js';
import { createCardio } from '../app/cardio-model.js';
import { testDevice } from './test-device.js';

const stamp = new Date('2028-02-02T12:00:00Z');
const date = '2028-02-02', other = '2028-02-03';
const btn = (p, name) => p.getByRole('button', {name, exact:true});
const orderTrigger = p => btn(p, '管理当天训练');
const dialog = p => p.locator('.day-inline-list');
const done = p => btn(p,'完成');
const idle = async p => { await p.waitForFunction(()=>document.querySelector('.day-order-trigger')?.disabled===false); };
const lastSheet = p => p.locator('dialog[open]').last();
const grip = (p, name) => btn(dialog(p), '调整 ' + name + ' 的顺序');
const rows = p => p.locator('.workout-day-results .workout-record-name').allTextContents();
const chip = (p, d) => p.locator('.workout-day[data-date="' + d + '"]');
const chips = (p, d) => chip(p,d).locator('.workout-day-session').allTextContents();
const read = p => p.evaluate(async () => {
  const {data, revision} = await (await import('/storage.js')).load();
  return {data,revision};
});
const ids = { Alpha:'strength:shared', Bravo:'strength:bravo', Charlie:'strength:charlie',
  '跑步':'cardio:shared', '爬楼机':'cardio:stairs' };

async function checkOrder(p, d, names) {
  await chip(p,d).tap();
  assert.deepEqual(await rows(p), names);
  const exposed = await chips(p,d);
  assert.deepEqual(exposed,names.slice(0,exposed.length));
  assert.equal(exposed.length,Math.min(names.length,3),'exact visible chip capacity');
  if (names.length > exposed.length) {
    assert.equal(await chip(p,d).locator('.workout-day-more').textContent(), '+' + (names.length-exposed.length));
  }
}

export async function dayOrderFlow({browser, options, open, openBackup, exportBackup, pick, saved}) {
  const snapshot = fixture();
  const gym = {gym_id:'g', gym_name:'测试馆'};
  const make = (d, id, name, ms) => ({...createWorkout(new Date(ms)), ...gym, id, date:d, name, extension:{untouched:true}});
  snapshot.data.workouts = [
    make(date,'shared','Alpha',300), make(date,'bravo','Bravo',200), make(date,'charlie','Charlie',100),
    make(other,'other-one','Other One',150), make(other,'other-two','Other Two',130),
    make('2028-02-05','solo','Solo',100),
  ];
  snapshot.data.workouts[0].elapsed_ms = 20000;
  snapshot.data.workouts[0].cardio = true; // legal historic extension, not its record type
  snapshot.data.workouts[0].actions = [{
    kind:'historical_orphan',id:'orphan',name:'测试动作',source_label:'源记录',
    sets:[{id:'set1',weight:40,reps:10,unit:'kg',warmup:true,done:true}],
  }];
  snapshot.data.cardio = [
    {...createCardio('run',new Date(500)), ...gym,id:'shared',date,duration_s:2400,distance_km:3},
    {...createCardio('stairs',new Date(400)), ...gym,id:'stairs',date,duration_s:1200,floors:80},
    {...createCardio('run',new Date(350)), ...gym,id:'other-one',date:other,duration_s:600},
  ];
  const fixtureBytes = Buffer.from(await (await pack(snapshot)).arrayBuffer());
  const initial = ['Alpha','Bravo','Charlie','跑步','爬楼机'];
  const expectedOther = ['Other One','Other Two','跑步'];
  const engine = browser.browserType().name();
  async function restore(p, bytes) {
    await p.clock.setFixedTime(stamp);
    await openBackup(p); await pick(p,bytes);
    await btn(lastSheet(p),'确认导入').tap(); await saved(p);
    await btn(p,'训练').tap();
  }
  for (const width of [320,390]) {
    const context = await testDevice(browser,{...options,viewport:{width,height:900},timezoneId:'UTC'});
    let receiver;
    try {
      const p = await open(context);
      await restore(p,fixtureBytes);
      await checkOrder(p,date,initial);
      const start = await read(p);
      assert.equal(await orderTrigger(p).count(),1);
      assert.equal((await orderTrigger(p).textContent()).trim(),'');
      assert.equal(await p.locator('.gym-sort-grip').count(),0);
      await chip(p,'2028-02-04').tap();
      assert.equal(await orderTrigger(p).count(),0);
      await chip(p,'2028-02-05').tap();
      await orderTrigger(p).tap();
      assert.equal(await dialog(p).locator('.gym-sort-grip').count(),0);
      await btn(p,'删除「Solo」').tap(); await btn(lastSheet(p),'取消').tap();
      await done(p).tap(); assert.deepEqual(await read(p),start);
      await checkOrder(p,other,expectedOther);
      await checkOrder(p,date,initial);

      await orderTrigger(p).tap();
      await dialog(p).waitFor();
      const handles = dialog(p).locator('.gym-sort-grip');
      assert.equal(await handles.count(),5);
      for (const name of initial) {
        const box = await grip(p,name).boundingBox();
        assert(box.width >= 40 && box.x >= 0 && box.x+box.width <= width+1,
          'reorder controls must fit at ' + width + 'px');
      }
      // Actual pointer movement across a strength/cardio boundary. Chromium
      // exposes CDP, and the pinned Playwright WebKit has a page-proxy input
      // session for real WPE touch sequences (its public API only exposes tap).
      // Keep mouse drag coverage as well on the wide WebKit viewport.
      const client = engine === 'chromium' ? await context.newCDPSession(p)
        : width === 320 ? p._connection.toImpl(p).delegate._pageProxySession : null;
      let lastTouchPoints=[];
      async function sendTouch(type,points) {
        const actual = engine === 'webkit' && type === 'touchEnd' && !points.length ? lastTouchPoints : points;
        lastTouchPoints=points;
        await client.send('Input.dispatchTouchEvent',{type,touchPoints:actual});
      }
      async function dragRunFirst(target='Alpha',after=false) {
        await grip(p,'跑步').scrollIntoViewIfNeeded();
        await grip(p,target).scrollIntoViewIfNeeded();
        await p.evaluate(async()=>{for(let i=0;i<4;i++)await new Promise(requestAnimationFrame);});
        const source = await grip(p,'跑步').boundingBox();
        const first = await grip(p,target).boundingBox();
        const x = Math.round(source.x+source.width/2);
        const y0 = Math.round(source.y+source.height/2);
        const y1 = Math.round(first.y+first.height*(after?.75:.25));
        // Require the physical targets to be hit after the scroll track settles.
        await p.waitForFunction(([x,y0,y1,target])=>document.elementFromPoint(x,y0)?.closest('.gym-sort-grip')?.getAttribute('aria-label')==='调整 跑步 的顺序'&&document.elementFromPoint(x,y1)?.closest('.gym-sort-grip')?.getAttribute('aria-label')==='调整 '+target+' 的顺序',[x,y0,y1,target]);
        if (client) {
          const touch = (type,y) => sendTouch(type,y === undefined ? [] : [{x,y,id:1}]);
          await touch('touchStart', y0);
          for(let i=1;i<=6;i++){await p.waitForTimeout(20);await touch('touchMove',Math.round(y0+i*(y1-y0)/6));}
          await touch('touchEnd');
        } else {
          await p.mouse.move(x,y0); await p.mouse.down();
          await p.mouse.move(x,y1,{steps:6}); await p.mouse.up();
        }
      }
      await dragRunFirst(); await p.waitForFunction(()=>document.querySelector('.day-inline-list li')?.dataset.ref==='cardio:shared'); await idle(p);
      const handleLabels = async () => (await handles.evaluateAll(nodes => nodes.map(n=>n.getAttribute('aria-label'))))
        .map(label => label.slice('调整 '.length,-' 的顺序'.length));
      const dragged = ['跑步','Alpha','Bravo','Charlie','爬楼机'];
      async function invalidGesture(reason,before,order) {
        // A trusted gesture after a captured drag must never convert a
        // long press, multiple fingers, scrolling or cancellation into Done.
        const box = await done(p).boundingBox();
        const pt = {id:1,x:Math.round(box.x+box.width/2),y:Math.round(box.y+box.height/2)};
        if (reason === 'Multiple fingers') await p.evaluate(() => {
          window.testMultiTouchCount = 0;
          window.testMultiTouch = new AbortController();
          document.addEventListener('touchstart',e=>{
            if(e.isTrusted) window.testMultiTouchCount=Math.max(window.testMultiTouchCount,e.touches.length);
          },{capture:true,signal:window.testMultiTouch.signal});
        });
        await sendTouch('touchStart',[pt]);
        if (reason === 'Long press') {
          // Actual gesture duration matters; virtual app time cannot produce
          // a real browser long-press. Deliberately hold one physical contact.
          await p.waitForTimeout(1000);
        } else if (reason === 'Multiple fingers') {
          await sendTouch('touchStart',[pt,{id:2,x:pt.x-55,y:pt.y+20}]);
        } else if (reason === 'Scroll gesture') {
          for (let i=1;i<=6;i++) await sendTouch('touchMove',[{...pt,y:pt.y+i*8}]);
        }
        await sendTouch(reason === 'Cancelled touch' ? 'touchCancel' : 'touchEnd',[]);
        if (reason === 'Multiple fingers') assert.equal(await p.evaluate(()=>{
          window.testMultiTouch.abort();
          return window.testMultiTouchCount;
        }),2,'the browser received a genuine two-finger contact');
        const live = await dialog(p).evaluateAll(ds=>ds.map(d=>({busy:d.ariaBusy})));
        assert.equal(live.length,1,reason + ' must not exit management');
        assert.notEqual(live[0].busy,'true',reason + ' must not start saving');
        assert.deepEqual(await handleLabels(),order,reason + ' must not modify the draft');
        assert.deepEqual(await read(p),before,reason + ' must not write');
      }
      assert.deepEqual(await handleLabels(),dragged);
      let stored=await read(p);
      assert.equal(stored.revision,start.revision+1);
      assert.deepEqual(stored.data,{...start.data,session_day_order:{[date]:dragged.map(name=>ids[name])}});
      if(client&&width===320){
        for(const reason of ['Long press','Multiple fingers','Scroll gesture',...(engine==='chromium'?['Cancelled touch']:[])]){
          const order=await handleLabels();
          if(order[0]==='跑步')await dragRunFirst('Charlie',true);else await dragRunFirst();
          await p.waitForFunction(first=>document.querySelector('.day-inline-list li .workout-record-name')?.textContent!==first,order[0]);
          await idle(p); const current=await handleLabels();
          assert.notDeepEqual(current,order);
          await invalidGesture(reason,await read(p),current);
        }
      }
      await done(p).tap(); await saved(p);
      assert.equal(await dialog(p).count(),0);
      await checkOrder(p,date,await rows(p));
      await orderTrigger(p).tap();
      const prior=await read(p);
      const beforeMenu=await handleLabels(), runIndex=beforeMenu.indexOf('跑步');
      const delta=runIndex===0?1:-1;
      await grip(p,'跑步').tap();
      await btn(lastSheet(p),delta<0?'向上移':'向下移').tap(); await idle(p);
      const afterMenu=[...beforeMenu];
      [afterMenu[runIndex],afterMenu[runIndex+delta]]=[afterMenu[runIndex+delta],afterMenu[runIndex]];
      assert.deepEqual(await handleLabels(),afterMenu);
      assert.equal((await read(p)).revision,prior.revision+1);
      await grip(p,'跑步').press(delta<0?'ArrowDown':'ArrowUp'); await idle(p);
      assert.deepEqual(await handleLabels(),beforeMenu);
      const expected=beforeMenu;
      const committed=await read(p);
      assert.equal(committed.revision,prior.revision+2);
      const {session_day_order,...otherData}=committed.data;
      assert.deepEqual(otherData,start.data);
      if(process.env.REPFOLIO_DAY_ORDER_SCREENSHOTS)await p.screenshot({path:process.env.REPFOLIO_DAY_ORDER_SCREENSHOTS+'/'+engine+'-'+width+'-order.png'});
      await done(p).tap(); await saved(p);
      assert.deepEqual(await read(p),committed,'Done does not write');
      await checkOrder(p,date,expected);
      await checkOrder(p,other,expectedOther);
      await p.reload(); await checkOrder(p,date,expected);
      assert.deepEqual(await read(p),committed);
      // A real full ZIP export and restore in an independent installed store,
      // not simply a re-read of the originating tab's IndexedDB.
      if (width === 390) {
        const backup = await exportBackup(p);
        assert.deepEqual(backup.snapshot.data, committed.data);
        receiver = await testDevice(browser,{...options,viewport:{width,height:900},timezoneId:'UTC'});
        const fresh = await open(receiver);
        await restore(fresh,backup.bytes);
        await checkOrder(fresh,date,expected);
        await checkOrder(fresh,other,expectedOther);
        const roundTrip = await exportBackup(fresh);
        assert.deepEqual(roundTrip.snapshot.data,backup.snapshot.data);
        assert.deepEqual([...roundTrip.snapshot.media.keys()],[...backup.snapshot.media.keys()]);
        await btn(fresh,'健身房').tap();
        await fresh.locator('.gym-row[data-gym-id="g"]').tap();
        await lastSheet(fresh).locator('.gym-history-entry').tap();
        const history = lastSheet(fresh).locator('.gym-history section').filter({has:fresh.locator('time[datetime="' + date + '"]')});
        assert.deepEqual(await history.locator('.workout-record-name').allTextContents(),expected);
        // Direct detail deletion uses explicit type even for an unknown
        // legacy cardio flag on a strength record sharing an ID with cardio.
        await btn(lastSheet(fresh),'返回').tap();await btn(lastSheet(fresh),'关闭').tap();
        await btn(fresh,'训练').tap();await chip(fresh,date).tap();
        const directBefore=await read(fresh);
        await fresh.locator('.workout-record[data-kind=strength]').filter({hasText:'Alpha'}).tap();
        await btn(fresh,'训练选项').tap();await btn(fresh,'删除这次训练').tap();
        await btn(fresh,'删除训练').tap();await saved(fresh);
        const directAfter=await read(fresh);
        assert.equal(directAfter.revision,directBefore.revision+1);
        assert.deepEqual(directAfter.data.cardio,directBefore.data.cardio);
        assert.deepEqual(directAfter.data.workouts,directBefore.data.workouts.filter(r=>r.id!=='shared'));
        await chip(fresh,other).tap();
        await fresh.locator('.workout-record[data-kind=cardio]').tap();
        await btn(fresh,'删除这次有氧').tap();await btn(fresh,'删除有氧').tap();await saved(fresh);
        const directCardio=await read(fresh);
        assert.equal(directCardio.revision,directAfter.revision+1);
        assert.deepEqual(directCardio.data.workouts,directAfter.data.workouts);
        assert.deepEqual(directCardio.data.cardio,directAfter.data.cardio.filter(r=>r.id!=='other-one'));


        // An actual same-origin newer write must not be overwritten by a
        // stale order draft. Keep the draft and display the revision conflict.
        await btn(p,'训练').tap();
        await checkOrder(p,date,expected);
        await orderTrigger(p).tap();
        const peer = await open(context);
        try {
          await peer.clock.setFixedTime(stamp);
          await btn(peer,'训练').tap();
          await chip(peer,other).tap();
          await peer.locator('.workout-record').filter({hasText:'Other One'}).tap();
          await btn(peer,'编辑训练名称').tap();
          await lastSheet(peer).getByLabel('训练名称',{exact:true}).fill('Other One renamed');
          await btn(lastSheet(peer),'保存').tap(); await saved(peer);
          const winner = await read(peer);
          assert.equal(winner.revision,committed.revision+1);
          assert.equal(winner.data.workouts.find(item=>item.id==='other-one').name,'Other One renamed');
          await grip(p,'跑步').press(expected[0]==='跑步'?'ArrowDown':'ArrowUp');
          await p.getByRole('alert').filter({hasText:/资料已在其他窗口更新/}).waitFor();
          assert.deepEqual(await read(p),winner);
          await done(p).tap(); await saved(p);
          await p.reload();
          await checkOrder(p,date,expected);
        } finally { await peer.close(); }

      }
      // Delay actual transaction completion notification: durable data is
      // already committed while the app's previous projection is still live.
      // Switch away/back before releasing, then verify fresh rows, not reload.
      await orderTrigger(p).tap();
      const raceStart=await read(p);
      const beforeRace=await rows(p);
      const raceDelta=beforeRace[0]==='跑步'?1:-1;
      await p.evaluate(()=>{
        const proto=IDBTransaction.prototype,descriptor=Object.getOwnPropertyDescriptor(proto,'oncomplete');
        Object.defineProperty(proto,'oncomplete',{...descriptor,set(handler){
          if(this.mode==='readwrite'&&!window.calendarCommitRelease){
            descriptor.set.call(this,event=>{window.calendarCommitRelease=()=>handler.call(this,event);});
          }else descriptor.set.call(this,handler);
        }});
        window.calendarReleaseCommit=()=>{Object.defineProperty(proto,'oncomplete',descriptor);window.calendarCommitRelease();};
      });
      await grip(p,'跑步').press(raceDelta<0?'ArrowUp':'ArrowDown');
      await p.waitForFunction(()=>typeof window.calendarCommitRelease==='function');
      await btn(p,'计划').tap();await btn(p,'训练').tap();
      assert.equal(await orderTrigger(p).isEnabled(),false,'remount remains locked during the accepted pending write');
      await p.evaluate(()=>window.calendarReleaseCommit());
      await idle(p);
      const raceEnd=await read(p);assert.equal(raceEnd.revision,raceStart.revision+1);
      const afterRace=[...beforeRace],i=beforeRace.indexOf('跑步');
      [afterRace[i],afterRace[i+raceDelta]]=[afterRace[i+raceDelta],afterRace[i]];
      assert.deepEqual(await rows(p),afterRace);
      assert.equal(await chip(p,date).getAttribute('aria-pressed'),'true');
      await orderTrigger(p).tap();
      await grip(p,'跑步').press(raceDelta<0?'ArrowDown':'ArrowUp');await idle(p);
      assert.deepEqual(await rows(p),beforeRace);
      if(width===390){
        // Failure is also visible on the remounted calendar, not swallowed
        // when the manager that initiated the accepted write was detached.
        const failedBefore=await read(p);
        await p.evaluate(()=>{
          const proto=IDBTransaction.prototype,descriptor=Object.getOwnPropertyDescriptor(proto,'onabort'),put=IDBObjectStore.prototype.put;
          Object.defineProperty(proto,'onabort',{...descriptor,set(handler){
            if(this.mode==='readwrite')descriptor.set.call(this,event=>{window.calendarAbortRelease=()=>handler.call(this,event);});
            else descriptor.set.call(this,handler);
          }});
          IDBObjectStore.prototype.put=function(...args){if(this.name==='state')throw new DOMException('test capacity','QuotaExceededError');return put.apply(this,args);};
          window.calendarReleaseAbort=()=>{Object.defineProperty(proto,'onabort',descriptor);IDBObjectStore.prototype.put=put;window.calendarAbortRelease();};
        });
        await grip(p,'跑步').press(raceDelta<0?'ArrowUp':'ArrowDown');
        await p.waitForFunction(()=>typeof window.calendarAbortRelease==='function');
        await btn(p,'计划').tap();await btn(p,'训练').tap();
        await p.evaluate(()=>window.calendarReleaseAbort());
        await p.getByRole('alert').filter({hasText:'训练记录未保存'}).waitFor();
        assert.deepEqual(await read(p),failedBefore);
        assert.deepEqual(await rows(p),beforeRace);
        await orderTrigger(p).tap();
      }
      // Exact typed deletion, cancel, and last member behavior.

      const beforeDelete=await read(p);
      const previous=await rows(p);
      await p.evaluate(()=>{window.calendarPut=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(...args){if(this.name==='state')throw new DOMException('test capacity','QuotaExceededError');return window.calendarPut.apply(this,args);};});
      const moveKey=previous[0]==='跑步'?'ArrowDown':'ArrowUp';
      try{
        await grip(p,'跑步').press(moveKey);
        await p.locator('.day-inline-problem:not([hidden])').waitFor();
        assert.deepEqual(await rows(p),previous);
        assert.deepEqual(await read(p),beforeDelete);
      }finally{await p.evaluate(()=>{IDBObjectStore.prototype.put=window.calendarPut;delete window.calendarPut;});}

      await btn(p,'删除「跑步」').tap(); await btn(lastSheet(p),'取消').tap();
      assert.deepEqual(await read(p),beforeDelete);
      await btn(p,'删除「跑步」').tap(); await btn(lastSheet(p),'删除有氧').tap(); await idle(p);
      const afterDelete=await read(p);
      assert.equal(afterDelete.revision,beforeDelete.revision+1);
      assert.deepEqual(afterDelete.data.workouts,beforeDelete.data.workouts);
      assert.deepEqual(afterDelete.data.cardio,beforeDelete.data.cardio.filter(r=>r.id!=='shared'));
      assert.deepEqual(await rows(p),expected.filter(n=>n!=='跑步'));
      await done(p).tap(); await chip(p,'2028-02-05').tap(); await orderTrigger(p).tap();
      const soloStart=await read(p);
      await btn(p,'删除「Solo」').tap(); await btn(lastSheet(p),'删除训练').tap(); await saved(p);
      assert.equal(await orderTrigger(p).count(),0);
      assert.equal(await rows(p).then(r=>r.length),0);
      const soloEnd=await read(p);
      assert.equal(soloEnd.revision,soloStart.revision+1);
      assert.deepEqual(soloEnd.data.workouts,soloStart.data.workouts.filter(r=>r.id!=='solo'));
      if(width===390){
        // Starting two genuine timers then deleting their latest owner must
        // leave the older timer and unrelated workout state intact.
        await chip(p,other).tap();
        await p.locator('.workout-record').filter({hasText:'Other Two'}).tap();
        await btn(p,'开始训练计时').tap();await saved(p);await btn(p,'返回训练记录').tap();
        await chip(p,date).tap();
        await p.locator('.workout-record').filter({hasText:'Bravo'}).tap();
        await btn(p,'开始训练计时').tap();await saved(p);await btn(p,'返回训练记录').tap();
        await btn(p,'返回计时中的训练：Bravo').waitFor();
        const activeBefore=await read(p);
        await orderTrigger(p).tap();await btn(p,'删除「Bravo」').tap();
        await btn(lastSheet(p),'删除训练').tap();await idle(p);
        const activeAfter=await read(p);
        assert.equal(activeAfter.revision,activeBefore.revision+1);
        assert.deepEqual(activeAfter.data.workouts,activeBefore.data.workouts.filter(r=>r.id!=='bravo'));
        assert.equal(activeAfter.data.workouts.find(r=>r.id==='other-two').running_since,stamp.getTime());
        await btn(p,'返回计时中的训练：Other Two').waitFor();
        await done(p).tap();
      }
      console.log('Same-day ordering on '+engine+' '+width+'px: mixed drag, fallback autosave, typed deletion, atomic save, reload, cross-day, backup passed');
    } finally { await receiver?.close(); await context.close(); }
  }
}
