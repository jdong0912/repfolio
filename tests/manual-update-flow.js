import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { openSettings } from './settings-navigation.js';
import { testDevice } from './test-device.js';
import { pack } from '../app/archive.js';
import { createWorkout } from '../app/workout-model.js';
import { fixture } from './fixture.js';

// One throwaway origin can serve old, broken and final releases. Only the old
// version stamps change; the final worker and all its assets are the CI artifact.
export async function manualUpdateFlow(browser, options, previousDir) {
  const current = JSON.parse(await readFile('dist/app-version.json')).release;
  const previous = previousDir ? JSON.parse(await readFile(previousDir + '/app-version.json')).release :
    (current === '0123456789abcdef' ? '1023456789abcdef' : '0123456789abcdef');
  assert.notEqual(previous,current);
  let build = 'old', offline = false, holdAsset;
  const types = {html:'text/html',js:'text/javascript',css:'text/css',json:'application/json',png:'image/png',svg:'image/svg+xml'};
  const server = createServer(async (request,response) => {
    if(offline) return request.socket.destroy();
    const name = request.url === '/' ? 'index.html' : request.url.slice(1);
    if(!/^[a-zA-Z0-9.-]+$/.test(name) || (build === 'broken' && name === 'icon-192.png')) return response.writeHead(503).end();
    if (build === 'new' && name === 'icon-192.png' && holdAsset) {
      holdAsset.arrived(); await holdAsset.release;
    }
    try {
      let file = await readFile((build === 'old' && previousDir ? previousDir : 'dist')+'/'+name);
      if (build === 'old' && !previousDir && ['sw.js','app-version.json','index.html'].includes(name))
        file = file.toString().replace(current,previous);
      response.writeHead(200,{'Content-Type':types[name.split('.').at(-1)] ?? 'application/octet-stream','Cache-Control':'no-store'}).end(file);
    } catch { response.writeHead(404).end(); }
  }).listen(0,'127.0.0.1');
  await once(server,'listening');
  const base = 'http://127.0.0.1:'+server.address().port;
  const ctx = await testDevice(browser,options);
  const open = async () => {
    const p = await ctx.newPage();
    p.setDefaultTimeout(10000);
    await p.goto(base);
    await p.locator('body[data-offline=ready]').waitFor();
    await p.locator('#open-settings').waitFor();
    return p;
  };
  const check = async (page,text) => {
    await openSettings(page);
    await page.getByRole('button',{name:'检查更新',exact:true}).click();
    await page.locator('dialog[open] [role=status]').filter({hasText:text}).waitFor();
    await page.locator('dialog[open]').getByRole('button',{name:'关闭',exact:true}).click();
  };
  const snapshot = p => p.evaluate(async()=>{
    const {loadBackupSnapshot}=await import('/storage.js');
    const {data,revision,media}=await loadBackupSnapshot(0);
    return {data,revision,media:await Promise.all([...media].map(async([id,blob])=>[id,[...new Uint8Array(await blob.arrayBuffer())]]))};
  });
  try {
    const p = await open();
    await openSettings(p);
    await p.locator('#backup').click();
    const source = fixture();
    source.data.workouts = [{...createWorkout(),name:'合成训练',running_since:Date.now()}];
    await p.locator('dialog[open] input[type=file]').setInputFiles({name:'synthetic.zip',mimeType:'application/zip',
      buffer:Buffer.from(await (await pack(source)).arrayBuffer())});
    await p.getByRole('button',{name:'确认导入',exact:true}).click();
    await p.locator('#library-view:visible').waitFor();
    const before = await snapshot(p);
    assert.equal(before.data.workouts[0].name,'合成训练');
    await check(p,'已是最新版');
    offline = true;
    await check(p,'未能确认最新版');
    offline = false;
    const peer = await open();
    await peer.locator('#open-gyms').click();
    await peer.getByRole('button',{name:'添加健身房',exact:true}).click();
    const draft = peer.locator('dialog[open] input').first();
    await draft.fill('合成未保存草稿');
    build = 'broken';
    await check(p,'未能确认最新版');
    assert.equal(await p.locator('html').getAttribute('data-release'),previous);
    assert.deepEqual(await snapshot(p),before);
    build = 'new';
    // A held precache resource must keep the status pending; don't equate
    // registration.update() returning with an installed, usable offline set.
    const arrived=Promise.withResolvers(), release=Promise.withResolvers();
    holdAsset={arrived:arrived.resolve,release:release.promise};
    const checking=check(p,'新版已准备好');
    try {
      await Promise.race([arrived.promise, checking]); // propagate a UI failure
      assert(!await p.getByText(/新版已准备好/).count());
      assert.equal(await draft.inputValue(),'合成未保存草稿');
    } finally { release.resolve(); holdAsset=null; }
    await checking;
    assert.equal(await p.locator('html').getAttribute('data-release'),previous);
    assert.equal(await draft.inputValue(),'合成未保存草稿');
    assert.deepEqual(await snapshot(p),before);
    // An arbitrary reload in the peer must not have happened. Only after all
    // clients leave does the browser naturally activate the completely cached B.
    await p.close(); await peer.close();
    const back=await open();
    await check(back,'已是最新版');
    assert.equal(await back.locator('html').getAttribute('data-release'),current);
    assert.deepEqual(await snapshot(back),before);
    offline=true;
    await back.reload();
    await back.locator('#open-settings').waitFor();
    assert.deepEqual(await snapshot(back),before);
    assert.equal(await back.locator('html').getAttribute('data-release'),current);
  } finally {
    await ctx.close();
    server.closeAllConnections();
    await new Promise(resolve=>server.close(resolve));
  }
}
