import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {createHash} from 'node:crypto';
import { pack } from '../app/archive.js';
import { fixture } from './fixture.js';
import { testDevice } from './test-device.js';

const basePath = '/api/equipment-inbox/v1/items';
const token = 'a4'.repeat(32); // synthetic credential, never a live secret
const btn = (page, name) => page.getByRole('button', {name, exact:true}).last();
const modal = p => p.locator('dialog[open]').last();
const choose = (p, name) => btn(modal(p),name).tap();
async function committed(p) {
  return p.evaluate(async () => {
    const { data, media, revision } = await (await import('/storage.js')).load();
    const photos = {};
    for (const [key, blob] of media) photos[key] = {
      type: blob.type,
      hash: [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))],
    };
    return {data,photos,revision};
  });
}
async function enterLibrary(p) {
  // Cold reload briefly has no laid-out dock. Wait for its visible state
  // before deciding whether the tab switch is still needed.
  await p.locator('#open-library:visible, #library-current:visible').first().waitFor();
  if (await p.locator('#open-library').isVisible()) await p.locator('#open-library').tap();
  await p.locator('#library-view:visible').waitFor();
}
// Exercise the real native Web Crypto generation, but never return the
// generated secret to Node or logs. Clipboard writes are synthetic only.
async function credentialSetup(p, access) {
  const before = await committed(p);
  const storage = () => p.evaluate(()=>JSON.stringify([Object.entries(localStorage),Object.entries(sessionStorage)]));
  const beforeStorage = await storage();
  const callsBefore = access.length;
  await p.evaluate(()=>{
    const original = Object.getOwnPropertyDescriptor(navigator,'clipboard');
    const state = {writes:0,matches:true,deny:false,randomCalls:[]};
    window.__inboxSetupProbe = state;
    const originalRandom = crypto.getRandomValues;
    const randomDescriptor = Object.getOwnPropertyDescriptor(crypto,'getRandomValues');
    Object.defineProperty(crypto,'getRandomValues',{configurable:true,value:function(array) {
      state.randomCalls.push(array.byteLength);
      return originalRandom.call(this,array);
    }});
    window.__restoreInboxRandom=()=>randomDescriptor
      ? Object.defineProperty(crypto,'getRandomValues',randomDescriptor)
      : delete crypto.getRandomValues;
    Object.defineProperty(navigator,'clipboard',{
      configurable:true,
      value:{writeText:async value=>{
        state.writes++;
        state.matches &&= value === document.querySelector('dialog[open] input[aria-label="收件凭据"]')?.value;
        if (state.deny) throw new DOMException('synthetic denial','NotAllowedError');
      }},
    });
    window.__restoreInboxClipboard=()=>original
      ? Object.defineProperty(navigator,'clipboard',original)
      : delete navigator.clipboard;
  });
  const pairing = async () => {
    await enterLibrary(p);
    await btn(p,'器械收件箱').tap();
    await modal(p).getByRole('heading',{name:'配对收件箱',exact:true}).waitFor();
    return modal(p).getByLabel('收件凭据',{exact:true});
  };
  const assertMasked = async field => assert.equal(await field.evaluate(node=>node.type==='password'&&/^[0-9a-f]{64}$/.test(node.value)),true,'generated credential stays masked');
  try {
    let field = await pairing();
    const details = modal(p).locator('details').filter({hasText:'首次设置'});
    await details.waitFor();
    assert.equal(await details.evaluate(node=>node.open),false,'setup stays collapsed by default');
    assert.equal(await field.evaluate(node=>node.value===''),true);
    await details.locator('summary').tap();
    await choose(p,'生成收件凭据');
    await assertMasked(field);
    assert.deepEqual(await p.evaluate(()=>window.__inboxSetupProbe.randomCalls),[32],'native cryptographic random generation supplies 256 bits');
    assert.equal(await p.evaluate(()=>window.__inboxSetupProbe.writes),0,'generation never touches the clipboard');
    assert.equal(await field.evaluate(node=>['off','new-password'].includes(node.autocomplete)),true);
    await choose(p,'复制收件凭据');
    await p.waitForFunction(()=>window.__inboxSetupProbe.writes===1);
    assert.equal(await p.evaluate(()=>window.__inboxSetupProbe.matches),true);
    await assertMasked(field);
    // A denied native clipboard path must not reveal anything until the
    // user explicitly asks to display/select it.
    await p.evaluate(()=>{window.__inboxSetupProbe.deny=true;});
    await choose(p,'复制收件凭据');
    await p.waitForFunction(()=>window.__inboxSetupProbe.writes===2);
    await btn(modal(p),'显示并选中').waitFor();
    await assertMasked(field);
    await choose(p,'显示并选中');
    assert.equal(await field.evaluate(node=>node.type==='text'&&node.selectionStart===0&&node.selectionEnd===node.value.length&&node.value.length===64),true,'fallback displays and selects the complete key');
    await field.evaluate(node=>node.blur());
    await p.waitForFunction(()=>document.querySelector('dialog[open] input[aria-label="收件凭据"]')?.type==='password');
    // Reveal again, then model a switch away from the app. The visibility
    // event is delivered through the actual DOM listener.
    await choose(p,'显示并选中');
    assert.equal(await field.evaluate(node=>node.type==='text'),true);
    await p.evaluate(()=>{
      const own=Object.fromEntries(['hidden','visibilityState'].map(key=>[key,Object.getOwnPropertyDescriptor(document,key)]));
      Object.defineProperty(document,'hidden',{configurable:true,value:true});
      Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});
      document.dispatchEvent(new Event('visibilitychange'));
      for(const [key,descriptor] of Object.entries(own)) {
        if(descriptor) Object.defineProperty(document,key,descriptor);
        else delete document[key];
      }
    });
    await p.waitForFunction(()=>document.querySelector('dialog[open] input[aria-label="收件凭据"]')?.type==='password');
    assert.equal(await p.evaluate(()=>window.__inboxSetupProbe.writes),2,'fallback reveal does not perform another clipboard write');
    // Retain the detached input only inside the browser long enough to verify
    // that Cancel destroys its secret, then remove the reference.
    await field.evaluate(node=>{window.__inboxOldSetupField=node;});
    await choose(p,'取消');
    await p.waitForFunction(()=>window.__inboxOldSetupField.value==='');
    await p.evaluate(()=>delete window.__inboxOldSetupField);
    field = await pairing();
    assert.equal(await field.evaluate(node=>node.value===''),true,'reopening starts with no credential');
    assert.equal(await modal(p).locator('details').filter({hasText:'首次设置'}).evaluate(node=>node.open),false);
    await choose(p,'取消');
    assert.equal(access.length,callsBefore,'setup generation/preview never contacts inbox');
    assert.equal(await storage(),beforeStorage,'setup does not write device settings');
    assert.deepEqual(await committed(p),before,'setup does not touch IndexedDB');
  } finally {
    await p.evaluate(()=>{window.__restoreInboxClipboard();window.__restoreInboxRandom();delete window.__restoreInboxClipboard;delete window.__restoreInboxRandom;delete window.__inboxSetupProbe;delete window.__inboxOldSetupField;});
  }
}
async function pair(p) {
  await enterLibrary(p);
  await btn(p, '器械收件箱').tap();
  await modal(p).getByRole('heading', {name:'配对收件箱',exact:true}).waitFor();
  const field = modal(p).getByLabel('收件凭据',{exact:true});
  assert.equal(await field.getAttribute('type'),'password');
  await field.fill(token);
  await choose(p,'连接');
  await p.locator('dialog[open]').waitFor({state:'detached'});
  await enterLibrary(p);
}
async function openCandidate(p, name) {
  const badge = p.locator('#inbox-open').filter({has:p.locator('#inbox-pending:visible')});
  await badge.waitFor();
  await badge.tap();
  // The explicit opening refresh may observe newer candidates than the
  // cached badge; wait for either actual row or single-candidate preview.
  const heading = modal(p).getByRole('heading',{name:'确认添加器械',exact:true});
  const row = modal(p).getByRole('button').filter({hasText:name});
  await heading.or(row).first().waitFor();
  if (await row.isVisible()) await row.tap();
  await heading.waitFor();
}
async function assertSnapshotsMatch(first, second) {
  assert.deepEqual(first.data,second.data);
  assert.deepEqual([...first.media.keys()].sort(),[...second.media.keys()].sort());
  for (const [key,blob] of first.media) {
    const other = second.media.get(key);
    assert.equal(other.type,blob.type);
    assert.deepEqual(Buffer.from(await other.arrayBuffer()),Buffer.from(await blob.arrayBuffer()));
  }
}

export async function inboxBrowserFlow({browser,options,open,openBackup,exportBackup,pick,saved,setInboxEndpoint}) {
  const context = await testDevice(browser,options);
  let restored;
  try {
    const newImage = await readFile('dist/icon-512.png');
    const image = {mime:'image/png',base64:newImage.toString('base64')};
    const first = {
      version:1,id:'00000000-0000-4000-8000-000000000101',
      brand:'Synthetic Inbox', name:'合成划船机', model:'IB-1',
      actions:[{name:'正握划船',muscle:'back'},{name:'对握划船',muscle:'back'}],
      image, gym:'测试馆',
    };
    const duplicate = {...first,id:'00000000-0000-4000-8000-000000000102',
      name:'禁止覆盖同型号器械',model:'ib-1'};
    const extra = {...first,id:'00000000-0000-4000-8000-000000000103',
      name:'另外的合成器械',model:'IB-2',gym:'不存在的馆'};
    const invalid = {...first,id:'00000000-0000-4000-8000-000000000104',model:'IB-3',
      name:'无效候选图片',image:{mime:'image/png',base64:'aW52YWxpZA=='}};
    const queue = new Map([[first.id,first]]);
    const tag = id => '"'+createHash('sha256').update(id).digest('hex')+'"';
    const access = [];
    const wrong = [];
    let receiptMode = 'legacy';
    let dropFirstAck = true;
    let offline = false;
    let page;
    // Route only the same-origin API. Exercise the regular PWA transport and
    // native IndexedDB, not an injected app method or in-memory catalog.
    setInboxEndpoint(async (req,res) => {
      const url = new URL(req.url,'http://127.0.0.1');
      const method = req.method;
      const bodyChunks = [];
      for await (const chunk of req) bodyChunks.push(chunk);
      const bodySize = bodyChunks.reduce((size,chunk)=>size+chunk.length,0);
      const respond = (status,headers={},body='') => res.writeHead(status,headers).end(body);
      const key = url.pathname.startsWith(basePath + '/') ? url.pathname.slice(basePath.length + 1) : '';
      access.push({method,key});
      // Inspect native wire headers, never normalize Origin: null to the app origin.
      const expectedOrigin = 'http://127.0.0.1:' + req.socket.localPort;
      if ((method !== 'GET' || req.headers.origin !== undefined) && req.headers.origin !== expectedOrigin ||
          (req.headers.referer !== undefined && req.headers.referer !== expectedOrigin + '/') || req.headers['x-repfolio-inbox'] !== '1') {
        wrong.push({method,path:url.pathname,reason:'unexpected origin, referrer or marker'});
        return respond(403);
      }
      const pairPath = '/api/equipment-inbox/pair';
      if (url.pathname === pairPath && method === 'POST') {
        if (req.headers.authorization !== 'Bearer '+token || bodySize !== 0 || url.search) {
          wrong.push({method,path:url.pathname});
          return respond(400);
        }
        // This loopback fixture uses HTTP for the existing browser test
        // server; the production proxy separately requires Secure + HttpOnly.
        return respond(204,{
          'Set-Cookie':'repfolio_inbox='+token+'; HttpOnly; SameSite=Strict; Path=/api/equipment-inbox/',
          'Cache-Control':'no-store',
        });
      }
      if (url.pathname === pairPath && method === 'DELETE') {
        if (req.headers.authorization || req.headers['x-repfolio-inbox'] !== '1' || bodySize !== 0 || url.search) {
          wrong.push({method,path:url.pathname});
          return respond(400);
        }
        if (offline) return respond(503);
        return respond(204,{
          'Set-Cookie':'repfolio_inbox=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/api/equipment-inbox/',
          'Cache-Control':'no-store',
        });
      }
      if (req.headers.authorization || req.headers['x-repfolio-inbox'] !== '1' ||
          !(req.headers.cookie||'').split(/; */).includes('repfolio_inbox='+token) || bodySize !== 0 ||
          url.search || !(method === 'GET' || method === 'DELETE') ||
          !(url.pathname === basePath || queue.has(key))) {
        wrong.push({method,path:url.pathname});
        return respond(400,{},'unexpected request');
      }
      if (key && queue.get(key)?.version === 2 && req.headers['x-repfolio-candidate-version'] !== '2') return respond(404);
      if (offline) return req.socket.destroy();
      const json = (body,status=200) => respond(status,{'Content-Type':'application/json','Cache-Control':'no-store'},JSON.stringify(body));
      if (method === 'GET' && !key) {
        return json({items:[...queue.values()].map(({id,name,brand,model}) =>
          ({id,name,brand,model,expiresAt:Date.now()+86400000}))});
      }
      if (method === 'GET') {
        const strong=tag(key);
        const modes={
          legacy:{ETag:strong}, weakOnly:{ETag:'W/'+strong}, missing:{},
          malformed:{ETag:strong,'X-Repfolio-Receipt':'bad'},
          mismatch:{ETag:strong,'X-Repfolio-Receipt':'"'+'f'.repeat(64)+'"'},
          weak:{ETag:'W/'+strong,'X-Repfolio-Receipt':strong}, stripped:{'X-Repfolio-Receipt':strong},
        };
        return respond(200,{'Content-Type':'application/json','Cache-Control':'no-store',...modes[receiptMode]},JSON.stringify(queue.get(key)));
      }
      if (req.headers['if-match'] !== tag(key)) {
        wrong.push({method,key,reason:'ack missing payload version'});
        return json({},412);
      }
      if (key === duplicate.id) {
        // Explicitly ignored duplicate, not imported or replaced.
        queue.delete(key);
        return respond(204,{'Cache-Control':'no-store'});
      }
      // Test observation occurs while the app waits for the remote ack;
      // native DB state, both local media and actions must already be durable.
      const observed = await committed(page);
      const remote = queue.get(key);
      const machine = observed.data.equipment.find(m=>m.model===remote.model);
      if (!machine || !observed.photos[machine.image] ||
          machine.type !== (remote.kind ?? 'equipment') ||
          observed.data.actions.filter(a=>a.equipment_id===machine.id).length !== (remote.actions?.length ?? 0)) {
        wrong.push({method,key,reason:'ack before local commit'});
        return json({},409);
      }
      if (dropFirstAck && key === first.id) {
        dropFirstAck = false;
        return json({},503);
      }
      queue.delete(key);
      return respond(204,{'Cache-Control':'no-store'});
    });
    page = await open(context);
    const seed = fixture(1);
    await openBackup(page);
    await pick(page,Buffer.from(await (await pack(seed)).arrayBuffer()));
    await btn(page,'确认导入').tap();
    await saved(page);
    const before = await committed(page);
    // An unpaired build must not attempt any request, including on navigation.
    await enterLibrary(page);
    assert.equal(await page.locator('#inbox-open').isVisible(),true);
    assert.equal(await page.locator('#inbox-pending').isVisible(),false);
    assert.deepEqual(access,[]);
    await credentialSetup(page,access);
    await pair(page);
    assert(!await page.evaluate(token=>document.cookie.includes(token)||JSON.stringify({...localStorage}).includes(token)||JSON.stringify({...sessionStorage}).includes(token),token),'receiver credential not script-readable');
    await openCandidate(page,first.name);
    await modal(page).getByText(first.model,{exact:true}).waitFor();
    await modal(page).getByText(first.actions[0].name,{exact:false}).waitFor();
    await modal(page).locator('img').first().evaluate(img=>img.decode());
    assert.equal(await modal(page).locator('img').first().evaluate(img=>img.naturalWidth>0),true);
    await choose(page,'取消');
    assert.deepEqual(await committed(page),before,'preview cancellation must not change DB/media/revision');
    assert.equal(access.filter(a=>a.method==='DELETE').length,0);
    // Browser-visible HTTP validators may be weak or absent after CDN compression.
    // Reject malformed/conflicting receipts even when an otherwise usable ETag exists.
    for (const bad of ['weakOnly','missing','malformed','mismatch']) {
      receiptMode=bad;
      await page.locator('#inbox-open').filter({has:page.locator('#inbox-pending:visible')}).tap();
      await modal(page).locator('.error').filter({hasText:'无法验证候选版本'}).waitFor();
      await choose(page,'关闭');
      assert.deepEqual(await committed(page),before);
      assert.equal(access.filter(a=>a.method==='DELETE').length,0);
    }
    receiptMode='weak';
    await openCandidate(page,first.name);
    await modal(page).getByText(first.model,{exact:true}).waitFor();
    await choose(page,'取消');
    receiptMode='stripped';
    // Cancel may return to list rather than action library.
    if (await modal(page).getByRole('heading',{name:'器械收件箱',exact:true}).isVisible()) {
      await modal(page).getByRole('button').filter({hasText:first.name}).tap();
    } else await openCandidate(page,first.name);
    // An aborted native transaction must write neither catalog, media nor ack.
    await page.evaluate(() => {
      const original = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (...args) {
        const req = original.apply(this,args);
        if (this.name === 'state' && this.transaction.mode === 'readwrite') {
          IDBObjectStore.prototype.put = original;
          this.transaction.abort();
        }
        return req;
      };
    });
    await choose(page,'加入动作库');
    await modal(page).locator('.error').filter({hasText:/保存失败|未保存|未写入/}).waitFor();
    assert.deepEqual(await committed(page),before);
    assert.equal(access.filter(a=>a.method==='DELETE').length,0);

    const firstAck = page.waitForResponse(r=>r.request().method()==='DELETE'&&r.url().endsWith(first.id));
    await choose(page,'加入动作库');
    assert.equal((await firstAck).status(),503);
    const added = await committed(page);
    const machine = added.data.equipment.find(e=>e.model===first.model);
    assert(machine && machine.id !== first.id && machine.type==='equipment');
    assert.equal(added.data.equipment.length,before.data.equipment.length+1);
    assert.equal(added.data.actions.length,before.data.actions.length+2);
    assert.deepEqual(added.data.equipment.find(e=>e.id==='e0'),before.data.equipment[0]);
    assert.deepEqual(added.data.actions.filter(a=>a.equipment_id==='e0'),before.data.actions);
    assert.deepEqual(added.data.future,before.data.future);
    assert.deepEqual(added.data.gym_equipment.filter(l=>l.equipment_id==='e0'),before.data.gym_equipment);
    assert(added.data.gym_equipment.some(l=>l.equipment_id===machine.id&&l.gym_id==='g'));
    assert.deepEqual(added.photos['media/sample.png'],before.photos['media/sample.png']);
    assert(added.photos[machine.image]);
    assert.deepEqual(wrong,[]);
    // Simulate relaunch after DB commit and lost acknowledgement: no second
    // local insertion and no repeated model/feature changes are permitted.
    await page.reload();
    await enterLibrary(page);
    await openCandidate(page,first.name);
    await modal(page).getByText('已添加到本机',{exact:false}).waitFor();
    const secondAck = page.waitForResponse(r=>r.request().method()==='DELETE'&&r.url().endsWith(first.id));
    await choose(page,'确认收件');
    assert.equal((await secondAck).status(),204);
    assert.deepEqual(await committed(page),added,'ack retry must not create duplicates or mutate saved records');
    // No pending candidates no longer removes access to the inbox. Open
    // the permanent entrance, confirm its empty state and manage pairing.
    await page.getByRole('button',{name:'器械收件箱',exact:true}).waitFor();
    assert.equal(await page.locator('#inbox-pending').isVisible(),false);
    await page.locator('#inbox-open').tap();
    await modal(page).getByText('没有待收器械。',{exact:true}).waitFor();
    await choose(page,'管理收件箱');
    await choose(page,'重新配对');
    await modal(page).getByRole('heading',{name:'配对收件箱',exact:true}).waitFor();
    await choose(page,'取消');
    assert.deepEqual(await committed(page),added,'management and cancelled re-pair make no local catalog edits');

    // Duplicate brand/model with a fresh delivery ID cannot overwrite or ack.
    queue.set(duplicate.id,duplicate);
    queue.set(extra.id,extra);
    await page.reload();
    await enterLibrary(page);
    const pending = page.getByRole('button',{name:'器械收件箱，2 件待收',exact:true});
    await pending.tap();
    await choose(page,'管理收件箱');
    await choose(page,'查看待收器械');
    await modal(page).getByRole('button').filter({hasText:duplicate.name}).tap();
    await modal(page).getByText('动作库已有同品牌、同型号的器械。未修改现有资料。',{exact:false}).waitFor();
    assert.equal(await btn(modal(page),'加入动作库').count(),0);
    assert.equal(await btn(modal(page),'确认收件').count(),0);
    assert.deepEqual(await committed(page),added);
    assert.equal(access.filter(a=>a.method==='DELETE'&&a.key===duplicate.id).length,0);

    // A second tab can commit while an intake preview is open. The stale
    // writer cannot erase that change, and a failed attempt cannot consume
    // its relay item. Exercise the real gym editor in the other tab.
    await page.reload();
    await enterLibrary(page);
    await openCandidate(page,extra.name);
    const writer = await open(context);
    try {
      await writer.bringToFront();
      await writer.locator('#open-gyms').tap();
      await writer.locator('.gym-row[data-gym-id="g"]').tap();
      await btn(writer,'编辑健身房').tap();
      await modal(writer).getByLabel('健身房名称',{exact:true}).fill('合成异步修改');
      await btn(writer,'保存').tap();
      await saved(writer);
      const concurrent = await committed(writer);
      assert.equal(concurrent.data.gyms[0].name,'合成异步修改');
      await page.bringToFront();
      await choose(page,'加入动作库');
      await modal(page).locator('.error').filter({hasText:/其他窗口|重新打开|再次操作|重试/}).waitFor();
      assert.deepEqual(await committed(page),concurrent,'stale intake must preserve concurrent edit');
      assert.equal(access.filter(a=>a.method==='DELETE'&&a.key===extra.id).length,0);
      await writer.close();
      await page.reload();
      await enterLibrary(page);
      await openCandidate(page,extra.name);
      const extraAck = page.waitForResponse(r=>r.request().method()==='DELETE'&&r.url().endsWith(extra.id));
      await choose(page,'加入动作库');
      assert.equal((await extraAck).status(),204);
      const completed = await committed(page);
      const newcomer = completed.data.equipment.find(e=>e.model===extra.model);
      assert(newcomer);
      assert.equal(completed.data.gyms[0].name,'合成异步修改');
      assert(!completed.data.gym_equipment.some(l=>l.equipment_id===newcomer.id),'unknown gym must never be invented or associated');
    } finally {
      if (!writer.isClosed()) await writer.close();
    }

    // Confirmed discard of a duplicate should only remove the inbox row,
    // never change the existing machine, images or local revision.
    const beforeIgnore = await committed(page);
    await page.reload();
    await enterLibrary(page);
    await openCandidate(page,duplicate.name);
    await choose(page,'忽略此项');
    const ignoreAck = page.waitForResponse(r=>r.request().method()==='DELETE'&&r.url().endsWith(duplicate.id));
    await choose(page,'确认忽略');
    assert.equal((await ignoreAck).status(),204);
    assert.deepEqual(await committed(page),beforeIgnore);
    assert(!queue.has(duplicate.id));

    // Import through the real mobile detail sheet, not the model helper.
    const cable={version:2,kind:'cable',id:'00000000-0000-4000-8000-000000000105',
      brand:'Synthetic Inbox',name:'合成绳索站',model:'IB-C',image};
    queue.set(cable.id,cable);
    await page.reload(); await enterLibrary(page);
    await openCandidate(page,cable.name);
    await modal(page).getByText('绳索站 · 使用动作库中的共享绳索动作',{exact:true}).waitFor();
    const cableAck=page.waitForResponse(r=>r.request().method()==='DELETE'&&r.url().endsWith(cable.id));
    await choose(page,'加入动作库'); assert.equal((await cableAck).status(),204);
    const afterCable=await committed(page), station=afterCable.data.equipment.find(e=>e.model===cable.model);
    assert.equal(station.type,'cable'); assert(!Object.hasOwn(station,'default_action_id'));
    assert.deepEqual(afterCable.data.actions,beforeIgnore.data.actions); assert(afterCable.photos[station.image]);

    // A malformed candidate must remain a remote item; opening the preview
    // must not write a local record or discard the item.
    queue.set(invalid.id,invalid);
    const afterExtra = await committed(page);
    await page.reload();
    await enterLibrary(page);
    await page.locator('#inbox-open').filter({has:page.locator('#inbox-pending:visible')}).tap();
    await modal(page).locator('.error').filter({hasText:/格式|图片|无效/}).waitFor();
    assert.deepEqual(await committed(page),afterExtra);
    assert.equal(access.filter(a=>a.method==='DELETE'&&a.key===invalid.id).length,0);

    // Unavailable relay must not block ordinary offline app launch/export.
    offline = true;
    await page.reload();
    await enterLibrary(page);
    await page.locator('#rows').getByText(first.name,{exact:false}).waitFor();
    const backup = await exportBackup(page);
    const restoredContext = await testDevice(browser,options);
    restored = restoredContext;
    const restoredPage = await open(restoredContext);
    await openBackup(restoredPage); await pick(restoredPage,backup.bytes);
    await btn(restoredPage,'确认导入').tap(); await saved(restoredPage);
    const roundtrip = await exportBackup(restoredPage);
    await assertSnapshotsMatch(backup.snapshot,roundtrip.snapshot);
    assert(!JSON.stringify(roundtrip.snapshot.data).includes(token),'pairing secret not in catalog');
    assert.equal(Buffer.from(roundtrip.bytes).includes(token),false,'pairing secret not in ZIP');
    // localStorage may become read-only at any moment (including after a
    // prior pair saved its marker). Disconnect must honor the user's intent
    // immediately, even when both writes and removals now throw.
    async function breakPairingStorage() {
      await page.evaluate(()=>{
        const methods={setItem:Storage.prototype.setItem,removeItem:Storage.prototype.removeItem};
        window.__inboxRestoreStorage=()=>{
          Storage.prototype.setItem=methods.setItem;
          Storage.prototype.removeItem=methods.removeItem;
        };
        for (const name of ['setItem','removeItem']) {
          Storage.prototype[name]=function(key,...rest) {
            if (this===localStorage && key==='repfolio.inbox.paired.v1') throw new DOMException('synthetic quota failure','QuotaExceededError');
            return methods[name].call(this,key,...rest);
          };
        }
        const fetch=window.fetch;
        window.__inboxFetches=[];
        window.__inboxFetchInFlight=0;
        window.fetch=function(input,init) {
          const url=new URL(input instanceof Request ? input.url : String(input),location.href);
          if (!url.pathname.startsWith('/api/equipment-inbox/')) return fetch.call(this,input,init);
          window.__inboxFetches.push([init?.method || 'GET',url.pathname]);
          window.__inboxFetchInFlight++;
          return fetch.call(this,input,init).finally(()=>window.__inboxFetchInFlight--);
        };
        window.__inboxRestoreFetch=()=>window.fetch=fetch;
      });
    }
    const reads = () => page.evaluate(()=>window.__inboxFetches.filter(([method])=>method==='GET').length);
    const nudge = async () => {
      await page.clock.setFixedTime(new Date(Date.now()+10000));
      await enterLibrary(page);
      await page.evaluate(async()=>{
        window.dispatchEvent(new Event('focus'));
        window.dispatchEvent(new Event('online'));
        await new Promise(resolve=>requestAnimationFrame(resolve));
      });
      await page.waitForFunction(()=>window.__inboxFetchInFlight===0);
    };
    async function openDisconnect() {
      await enterLibrary(page);
      await page.locator('#inbox-open').tap();
      await choose(page,'管理收件箱');
      await btn(modal(page),'断开此设备').waitFor();
      await breakPairingStorage();
    }
    const pairDelete = () => page.waitForResponse(r=>r.request().method()==='DELETE'&&r.url().endsWith('/api/equipment-inbox/pair'));
    const hasCookie = async () => (await context.cookies()).some(c=>c.name==='repfolio_inbox'&&c.value===token);
    const undoInjection = () => page.evaluate(()=>{
      window.__inboxRestoreStorage();window.__inboxRestoreFetch();
    });

    offline=false;
    await page.bringToFront();
    await page.reload();await enterLibrary(page);
    await page.getByRole('button',{name:'器械收件箱，1 件待收',exact:true}).waitFor();
    await openDisconnect();
    const successfulLogout=pairDelete();
    await choose(page,'断开此设备');
    assert.equal((await successfulLogout).status(),204,'online logout must reach server despite storage failure');
    await page.waitForFunction(()=>!document.querySelector('dialog[open]') || !document.querySelector('dialog[open][aria-busy=true]'));
    // Cookie removal is browser-observed, not a server-side assertion.
    assert.equal(await hasCookie(),false,'online logout must clear HttpOnly credential');
    if (await modal(page).isVisible()) await choose(page,'关闭');
    await nudge();
    assert.equal(await reads(),0,'online disconnect must stop automatic reads even when the paired marker could not be changed');
    assert.equal(await page.locator('#inbox-pending').isVisible(),false);
    assert.equal(await page.locator('#inbox-open').isEnabled(),true);
    assert.equal(await page.locator('#inbox-open').isVisible(),true);
    await undoInjection();
    // Re-pair explicitly in the running PWA; a stopped in-memory state must
    // not prevent intentional re-pairing, and the marker will be set normally.
    await pair(page);
    assert.equal(await hasCookie(),true);
    await page.getByRole('button',{name:'器械收件箱，1 件待收',exact:true}).waitFor();
    await openDisconnect();
    offline=true;
    const failedLogout=pairDelete();
    await choose(page,'断开此设备');
    assert.equal((await failedLogout).status(),503);
    await modal(page).locator('.error').filter({hasText:/断开.*联网|联网.*断开/}).waitFor();
    assert.equal(await hasCookie(),true,'fixture simulates an offline cookie clear that cannot yet complete');
    // A later online signal must retry revocation only, not read the inbox.
    await choose(page,'关闭');
    await nudge();
    assert.equal(await reads(),0,'offline disconnect must stop reads before cookie revocation can succeed');
    offline=false;
    const retriedLogout=pairDelete();
    await page.evaluate(()=>window.dispatchEvent(new Event('online')));
    assert.equal((await retriedLogout).status(),204);
    await page.waitForFunction(()=>window.__inboxFetchInFlight===0);
    assert.equal(await hasCookie(),false);
    await nudge();
    assert.equal(await reads(),0,'online retry must never re-pair or resume inbox reads');
    assert.equal(await page.locator('#inbox-pending').isVisible(),false);
    assert.equal(await page.locator('#inbox-open').isEnabled(),true);
    assert.equal(await page.locator('#inbox-open').isVisible(),true);
    await undoInjection();
    assert.deepEqual(await committed(page),afterExtra,'disconnect never changes local data or media');
    assert.deepEqual(wrong,[]);
    console.log('equipment inbox: authenticated transport, cancel, atomic rollback, lost ack, duplicate and stale writer, offline, backup roundtrip passed');
  } finally {
    setInboxEndpoint(undefined);
    await restored?.close();
    await context.close();
  }
}
