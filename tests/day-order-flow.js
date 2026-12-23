import assert from 'node:assert/strict';
import { fixture } from './fixture.js';
import { pack } from '../app/archive.js';
import { createWorkout } from '../app/workout-model.js';
import { createCardio } from '../app/cardio-model.js';
import { testDevice } from './test-device.js';

const stamp = new Date('2028-02-02T12:00:00Z');
const date = '2028-02-02', other = '2028-02-03';
const btn = (p, name) => p.getByRole('button', {name, exact:true});
const orderTrigger = p => btn(p, '调整当天训练顺序');
const dialog = p => p.getByRole('dialog', {name:'当天训练顺序', exact:true});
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
  ];
  snapshot.data.workouts[0].elapsed_ms = 20000;
  snapshot.data.workouts[0].actions = [{
    kind:'historical_orphan',id:'orphan',name:'测试动作',source_label:'源记录',
    sets:[{id:'set1',weight:40,reps:10,unit:'kg',warmup:true,done:true}],
  }];
  snapshot.data.cardio = [
    {...createCardio('run',new Date(500)), ...gym,id:'shared',date,duration_s:2400,distance_km:3},
    {...createCardio('stairs',new Date(400)), ...gym,id:'stairs',date,duration_s:1200,floors:80},
    {...createCardio('run',new Date(350)), ...gym,id:'other-run',date:other,duration_s:600},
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
    const context = await testDevice(browser,{...options,viewport:{width,height:700},timezoneId:'UTC'});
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
      async function dragRunFirst() {
        const source = await grip(p,'跑步').boundingBox();
        const first = await grip(p,'Alpha').boundingBox();
        const x = Math.round(source.x+source.width/2);
        const y0 = Math.round(source.y+source.height/2);
        const y1 = Math.round(first.y+first.height/4);
        if (client) {
          const touch = (type,y) => sendTouch(type,y === undefined ? [] : [{x,y,id:1}]);
          await touch('touchStart', y0);
          for(let i=1;i<=6;i++) await touch('touchMove',Math.round(y0+i*(y1-y0)/6));
          await touch('touchEnd');
        } else {
          await p.mouse.move(x,y0); await p.mouse.down();
          await p.mouse.move(x,y1,{steps:6}); await p.mouse.up();
        }
      }
      await dragRunFirst();
      const handleLabels = async () => (await handles.evaluateAll(nodes => nodes.map(n=>n.getAttribute('aria-label'))))
        .map(label => label.slice('调整 '.length,-' 的顺序'.length));
      const dragged = ['跑步','Alpha','Bravo','Charlie','爬楼机'];
      async function invalidGesture(reason,before) {
        // A trusted gesture after a captured drag must never convert a
        // long press, multiple fingers, scrolling or cancellation into Done.
        const box = await btn(dialog(p),'完成').boundingBox();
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
        const live = await p.locator('dialog[open]').evaluateAll(ds=>ds.map(d=>({busy:d.ariaBusy})));
        assert.equal(live.length,1,reason + ' must not close the order draft');
        assert.notEqual(live[0].busy,'true',reason + ' must not start saving');
        assert.deepEqual(await handleLabels(),dragged,reason + ' must not modify the draft');
        assert.deepEqual(await read(p),before,reason + ' must not write');
      }
      assert.deepEqual(await handleLabels(),dragged);
      assert.deepEqual(await read(p),start,'draft reorder must not write');
      await btn(dialog(p),'取消').tap();
      await saved(p);
      assert.deepEqual(await rows(p),initial);
      assert.deepEqual(await read(p),start,'cancel preserves all persisted data');

      if (client && width === 320) {
        // Re-arm the post-drag click repair separately for every negative
        // gesture; an earlier rejected contact cannot mask a later regression.
        for (const reason of ['Multiple fingers','Scroll gesture',...(engine==='chromium'? ['Cancelled touch'] : [])]) {
          await orderTrigger(p).tap();
          await dragRunFirst();
          assert.deepEqual(await handleLabels(),dragged);
          await invalidGesture(reason,start);
          await btn(dialog(p),'取消').tap(); await saved(p);
          assert.deepEqual(await rows(p),initial);
          assert.deepEqual(await read(p),start);
        }
      }

      await orderTrigger(p).tap();
      await grip(p,'跑步').tap();
      await btn(lastSheet(p),'向上移').tap();
      const afterMenu = ['Alpha','Bravo','跑步','Charlie','爬楼机'];
      assert.deepEqual(await handleLabels(),afterMenu);
      await grip(p,'跑步').press('ArrowUp');
      const expected = ['Alpha','跑步','Bravo','Charlie','爬楼机'];
      assert.deepEqual(await handleLabels(),expected);
      assert.deepEqual(await read(p),start,'keyboard draft must not write before Done');
      if (process.env.REPFOLIO_DAY_ORDER_SCREENSHOTS)
        await p.screenshot({path:process.env.REPFOLIO_DAY_ORDER_SCREENSHOTS+'/'+engine+'-'+width+'-order.png'});
      await btn(dialog(p),'完成').tap(); await saved(p);
      await checkOrder(p,date,expected);
      const committed = await read(p);
      assert.equal(committed.revision,start.revision+1,'one Done persists one atomic revision');
      const {session_day_order,...otherData} = committed.data;
      assert.deepEqual(otherData,start.data,'sessions, action sets, times, links, and extension fields unchanged');
      assert.deepEqual(session_day_order,{[date]:expected.map(name=>ids[name])});
      await checkOrder(p,other,expectedOther);
      await checkOrder(p,date,expected);
      await p.reload();
      await checkOrder(p,date,expected);
      assert.deepEqual(await read(p),committed);
      if (process.env.REPFOLIO_DAY_ORDER_SCREENSHOTS)
        await p.screenshot({path:process.env.REPFOLIO_DAY_ORDER_SCREENSHOTS+'/'+engine+'-'+width+'-persisted.png'});

      // Touch completion must also work immediately after an actual drag,
      // not just after a fallback move or a prior Cancel.
      if (width === 320) {
        await orderTrigger(p).tap();
        await dragRunFirst();
        assert.deepEqual(await handleLabels(),dragged);
        assert.deepEqual(await read(p),committed);
        if (client) {
          // A subsequent short Done must work immediately even after the
          // rejected long press, with exactly one durable revision.
          await invalidGesture('Long press',committed);
        }
        // A subsequent ordinary short tap must still work, exactly once.
        await btn(dialog(p),'完成').tap(); await saved(p);
        await checkOrder(p,date,dragged);
        const stored = await read(p);
        assert.equal(stored.revision,committed.revision+1);
        assert.deepEqual(stored.data,{...committed.data,session_day_order:{[date]:dragged.map(name=>ids[name])}});
      }

      // A real full ZIP export and restore in an independent installed store,
      // not simply a re-read of the originating tab's IndexedDB.
      if (width === 390) {
        const backup = await exportBackup(p);
        assert.deepEqual(backup.snapshot.data, committed.data);
        receiver = await testDevice(browser,{...options,viewport:{width,height:700},timezoneId:'UTC'});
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

        // An actual same-origin newer write must not be overwritten by a
        // stale order draft. Keep the draft and display the revision conflict.
        await btn(p,'训练').tap();
        await checkOrder(p,date,expected);
        await orderTrigger(p).tap();
        await grip(p,'跑步').press('ArrowUp');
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
          await btn(dialog(p),'完成').tap();
          await dialog(p).getByRole('alert').filter({hasText:/资料已在其他窗口更新/}).waitFor();
          assert.deepEqual(await read(p),winner);
          await btn(dialog(p),'取消').tap(); await saved(p);
          await p.reload();
          await checkOrder(p,date,expected);
        } finally { await peer.close(); }

      }
      console.log('Same-day ordering on '+engine+' '+width+'px: mixed drag/cancel, fallback draft, atomic save, reload, cross-day, backup passed');
    } finally { await receiver?.close(); await context.close(); }
  }
}
