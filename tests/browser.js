import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { zipSync, unzipSync } from 'fflate';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { chromium, webkit } from 'playwright';
import { fixture } from './fixture.js';
import { pack, unpack } from '../app/archive.js';

const engine = process.env.ENGINE === 'webkit' ? webkit : chromium;
const browser = await engine.launch({ executablePath: process.env.BROWSER_PATH || undefined });
const mime = {
  js: 'text/javascript',
  css: 'text/css',
  html: 'text/html',
  png: 'image/png',
  webmanifest: 'application/manifest+json',
};
let networkDown = false;
async function disconnect(context) {
  networkDown = true;
  if (engine === chromium) await context.setOffline(true);
}
const server = createServer(async (req, res) => {
  if (networkDown) return req.socket.destroy();
  const path = req.url === '/' ? 'index.html' : req.url.slice(1);
  if (path === 'legacy') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    return res.end('<!doctype html><title>old shell</title>');
  }
  if (!/^[a-z0-9.-]+$/.test(path)) return res.writeHead(404).end();
  try {
    const body = await readFile('dist/' + path);
    res.writeHead(200, {
      'Content-Type': mime[path.split('.').pop()] || 'text/plain',
      'Cache-Control': 'no-cache',
    });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const base = 'http://127.0.0.1:' + server.address().port + '/';
const options = {
  isMobile: true,
  hasTouch: true,
  viewport: { width: 390, height: 844 },
  acceptDownloads: true,
};
const failures = [];
const button = (p, name) => p.getByRole('button', { name, exact: true }).last();
const click = (p, name) => button(p, name).click();
const input = (p, name) => p.getByLabel(name, { exact: true }).last();
async function open(context) {
  const p = await context.newPage();
  p.setDefaultTimeout(10000);
  p.on('pageerror', (e) => failures.push(e.message));
  await p.goto(base);
  await p.waitForSelector('body[data-offline=ready]');
  await p.waitForSelector('#search:enabled');
  await p.getByRole('heading', { name: '动作库', exact: true }).waitFor();
  return p;
}
async function pick(p, buffer) {
  await p.locator('dialog[open] input[type=file]').last().setInputFiles({
    name: 'example.zip',
    mimeType: 'application/zip',
    buffer,
  });
}
async function exportBackup(p) {
  await click(p, '备份与恢复');
  await click(p, '生成完整备份');
  const link = p.locator('a[download]');
  await link.waitFor();
  const download = p.waitForEvent('download');
  await link.click();
  const bytes = await readFile(await (await download).path());
  const snapshot = await unpack(new Blob([bytes]), async () => {});
  await click(p, '关闭');
  return { bytes, snapshot };
}
async function saved(p) {
  await p.locator('dialog[open]').first().waitFor({ state: 'detached' });
}
async function migration() {
  const context = await browser.newContext(options);
  const legacy = await context.newPage();
  await legacy.goto(base + 'legacy');
  await legacy.evaluate(async () => {
    await caches.open('repfolio-install-smoke-v1');
    await caches.open('other-cache');
    await new Promise((resolve, reject) => {
      const req = indexedDB.open('repfolio', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('state');
      req.onerror = reject;
      req.onsuccess = () => {
        const tx = req.result.transaction('state', 'readwrite');
        tx.objectStore('state').put(
          {
            revision: 4,
            data: {
              version: 1,
              extension: { value: 42 },
              equipment: [{ id: 'e', name: '旧器械' }],
              actions: [
                { id: 'a', equipment_id: 'e', muscle_tags: ['back'], notes: '离线旧备注\n保留' },
              ],
            },
          },
          'current'
        );
        tx.oncomplete = () => {
          req.result.close();
          resolve();
        };
      };
    });
  });
  await legacy.close();
  const p = await open(context);
  await p.locator('.row').click();
  assert.equal(await p.locator('.copy').innerText(), '离线旧备注\n保留');
  await click(p, '编辑器械');
  await input(p, '器械名称').fill('更名后');
  await click(p, '保存');
  await saved(p);
  assert.deepEqual(
    await p.evaluate(() =>
      caches.keys().then((keys) => keys.filter((k) => !k.startsWith('repfolio-library-')))
    ),
    ['other-cache']
  );
  await p.close();
  await disconnect(context);
  const reopened = await open(context);
  await reopened.locator('.row').click();
  assert.equal(await reopened.locator('.copy').innerText(), '离线旧备注\n保留');
  await click(reopened, '关闭');
  const { snapshot } = await exportBackup(reopened);
  assert.equal(snapshot.data.actions[0].id, 'a');
  assert.equal(snapshot.data.version, 2);
  assert.equal(snapshot.data.extension.value, 42);
  assert.equal(snapshot.data.equipment[0].name, '更名后');
  await context.close();
}
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const historicalDir = new URL('./historical/', import.meta.url);
async function historicalRestore() {
  // Read immutable output of the previous published exporter, never current pack().
  const bytes = Buffer.from(await readFile(new URL('production-6365c80.zip.b64', historicalDir), 'utf8'), 'base64');
  const expected = JSON.parse(await readFile(new URL('production-6365c80.expected.json', historicalDir), 'utf8'));
  assert.equal(sha256(bytes), expected.zipSha256);
  const original = unzipSync(bytes);
  const json = (files, name) => JSON.parse(Buffer.from(files[name]).toString('utf8'));
  const encode = value => Buffer.from(JSON.stringify(value));
  async function assertSnapshot(p, data) {
    // Verify independent recorded entity values and original media bytes from the real UI export.
    const { snapshot, bytes } = await exportBackup(p);
    assert.deepEqual(snapshot.data, data);
    const exported = unzipSync(bytes);
    const paths = Object.keys(exported).filter(name => name.startsWith('media/')).sort();
    assert.deepEqual(paths, Object.keys(expected.media).sort());
    for (const path of paths) assert.equal(sha256(exported[path]), expected.media[path]);
  }
  const context = await browser.newContext(options);
  let p = await open(context);
  const initial = (await exportBackup(p)).snapshot.data;
  assert.deepEqual(initial, {version:2, equipment:[], actions:[], gyms:[], gym_equipment:[]});
  const unsupported = structuredClone(original);
  const manifest = json(unsupported, 'manifest.json');
  // A valid STORE ZIP with valid checksums but an unsupported bundle version.
  unsupported['manifest.json'] = encode({...manifest, bundleVersion:999});
  await click(p, '备份与恢复');
  await pick(p, Buffer.from(zipSync(unsupported,{level:0})));
  await p.locator('.error:not(:empty)').waitFor();
  assert.equal(await button(p,'确认导入').count(),0);
  assert.equal(await input(p,'导入 ZIP').isEnabled(),true);
  await click(p,'关闭');
  assert.deepEqual((await exportBackup(p)).snapshot.data,initial);
  await click(p,'备份与恢复');
  await pick(p, bytes.subarray(0,125));
  await p.locator('.error:not(:empty)').waitFor();
  assert.equal(await button(p,'确认导入').count(),0);
  await click(p,'关闭');
  assert.deepEqual((await exportBackup(p)).snapshot.data,initial);

  await click(p,'备份与恢复');
  await pick(p,bytes);
  await click(p,'确认导入');
  await saved(p);
  assert.equal(await p.locator('.row').count(),5);
  await assertSnapshot(p,expected.data);
  await click(p, '备份与恢复');
  assert.equal(await input(p,'导入 ZIP').isEnabled(), false);
  await click(p,'关闭');

  await p.locator('[data-equipment-id="e0"]').click();
  assert.deepEqual(await p.locator('.copy').allTextContents(),
    [expected.data.actions[0].notes, expected.data.actions.find(a=>a.id==='b').notes]);
  await p.getByRole('button',{name:'编辑备注',exact:true}).first().click();
  const edited = '历史恢复后编辑\n继续训练 🏋️ ';
  await input(p,'动作备注').fill(edited);
  await click(p,'保存');
  await saved(p);
  await p.close();
  await disconnect(context);
  p=await open(context);
  const updated=structuredClone(expected.data);
  updated.actions[0].notes=edited;
  await assertSnapshot(p,updated);
  await context.close();
  networkDown=false;

  // V1 contract fixture, not a previously shipped backup. Preserve historical
  // images/IDs and simulate a v1 omission of notes with correct file hashes.
  const v1=structuredClone(original);
  const older=json(v1,'data/catalog.json');
  older.version=1;
  v1['data/catalog.json']=encode(older);
  const actions=json(v1,'data/actions.json');
  delete actions[0].notes;
  v1['data/actions.json']=encode(actions);
  const schema=json(v1,'schema.json');
  schema.properties.version.const=1;
  v1['schema.json']=encode(schema);
  const olderManifest=json(v1,'manifest.json');
  olderManifest.dataVersion=1;
  for (const name of Object.keys(olderManifest.files)) olderManifest.files[name]=sha256(v1[name]);
  v1['manifest.json']=encode(olderManifest);
  const v1Context=await browser.newContext(options);
  const v1Page=await open(v1Context);
  await click(v1Page,'备份与恢复');
  await pick(v1Page,Buffer.from(zipSync(v1,{level:0})));
  await click(v1Page,'确认导入');
  await saved(v1Page);
  const migrated=structuredClone(expected.data);
  migrated.actions[0].notes='';
  await assertSnapshot(v1Page,migrated);
  await v1Context.close();
}
async function currentLibraryTab() {
  const context = await browser.newContext(options);
  const p = await open(context);
  await click(p, '备份与恢复');
  await pick(p, Buffer.from(await (await pack(fixture(40))).arrayBuffer()));
  await click(p, '确认导入');
  await saved(p);

  await p.locator('#filters').getByRole('button', { name: '品牌', exact: true }).click();
  await click(p, 'A');
  const search = p.locator('#search');
  await search.tap();
  await search.fill('测试器械');
  await search.evaluate((node) => node.blur());
  const current = p.locator('nav [aria-current="page"]');
  assert.equal(await current.innerText(), '动作库');
  const snapshot = () => p.evaluate(() => ({
    url: location.href,
    historyLength: history.length,
    scroll: window.scrollY,
    search: document.querySelector('#search').value,
    activeBrand: document.querySelector('#filters .selected .clip').textContent,
    rows: Array.from(document.querySelectorAll('.row'), (row) => row.dataset.equipmentId),
    focus: document.activeElement?.tagName,
  }));

  await p.evaluate(() => window.scrollTo(0, 420));
  await p.waitForFunction(() => window.scrollY > 0);
  const before = await snapshot();
  assert.equal(new URL(before.url).hash, '');
  assert.equal(before.activeBrand, 'A');
  assert.equal(before.search, '测试器械');
  assert.equal(before.rows.length, 20);
  assert.equal(before.focus, 'BODY');
  let navigations = 0;
  p.on('framenavigated', (frame) => {
    if (frame === p.mainFrame()) navigations++;
  });
  await current.tap();
  await p.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
  assert.deepEqual(await snapshot(), before);
  assert.equal(navigations, 0);

  // Search and the independent backup control remain explicitly operable.
  await search.tap();
  assert.equal(await search.evaluate((node) => document.activeElement === node), true);
  await search.fill('测试器械0');
  assert.equal(await p.locator('.row').count(), 1);
  await click(p, '备份与恢复');
  await p.getByRole('dialog', { name: '备份与恢复' }).waitFor();
  await click(p, '关闭');
  await context.close();
}

async function gymOnlyShortcut() {
  const context = await browser.newContext(options);
  const p = await open(context);
  const source = { data: { version: 2, equipment: [], actions: [],
    gyms: [{ id: 'g-only', name: '合成场馆' }], gym_equipment: [] }, media: new Map() };
  assert.equal(await p.getByRole('button', { name: '备份与恢复', exact: true }).count(), 1);
  await click(p, '备份与恢复');
  await pick(p, Buffer.from(await (await pack(source)).arrayBuffer()));
  await click(p, '确认导入');
  await saved(p);
  assert.equal(await p.getByRole('button', { name: '备份与恢复', exact: true }).count(), 1);
  await click(p, '备份与恢复');
  assert.equal(await input(p, '导入 ZIP').isEnabled(), false);
  assert.equal(await button(p, '生成完整备份').isEnabled(), true);
  await click(p, '关闭');
  await p.locator('#filters').getByRole('button', { name: '健身房', exact: true }).click();
  assert.equal(await button(p, '合成场馆').isVisible(), true);
  assert.equal(await button(p, '管理健身房').count(), 0);
  await click(p, '取消');
  assert.deepEqual((await exportBackup(p)).snapshot.data, source.data);
  await context.close();
}

async function createFlow() {
  const context = await browser.newContext(options);
  const p = await open(context);
  const dialogs = p.locator('dialog[open]');
  const toggle = p.getByRole('checkbox', {name:'无器械', exact:true});
  const equipmentName = input(p, '器械名称');
  const freeName = input(p, '动作名称');
  async function verifyForm() {
    assert.equal(await dialogs.count(), 1);
    assert.equal(await dialogs.getByRole('heading', {name:'新建动作', exact:true}).count(), 1);
    assert.equal(await toggle.isChecked(), false);
    assert.equal(await toggle.evaluate(node => node === node.form.elements[0]), true);
    assert.equal(await p.evaluate(() => document.activeElement?.type), 'checkbox');
    assert.equal(await equipmentName.isVisible(), true);
    assert.equal(await freeName.isVisible(), false);
    assert.equal(await freeName.isEnabled(), false);
    assert.equal(await dialogs.getByRole('button',{name:'备份与恢复',exact:true}).count(),0);
    assert.equal(await dialogs.getByText('所属健身房',{exact:true}).count(),0);
    assert.equal(await dialogs.getByText('新健身房名称',{exact:true}).count(),0);
  }
  assert.equal(await p.getByRole('button',{name:'备份与恢复',exact:true}).count(),1);
  await click(p,'新建动作');
  await verifyForm();
  if (process.env.REPFOLIO_SCREENSHOTS) {
    await p.screenshot({path:process.env.REPFOLIO_SCREENSHOTS+'/create-equipment.png'});
    await toggle.check();
    await p.screenshot({path:process.env.REPFOLIO_SCREENSHOTS+'/create-free.png'});
    await toggle.uncheck();
  }
  await click(p,'取消');
  await click(p,'手动添加');
  await verifyForm();
  await click(p,'保存');
  assert.equal(await equipmentName.evaluate(n=>n.validity.valueMissing),true);
  await toggle.check();
  assert.equal(await equipmentName.isEnabled(),false);
  assert.equal(await equipmentName.isVisible(),false);
  await click(p,'保存');
  assert.equal(await freeName.evaluate(n=>n.validity.valueMissing),true);
  await freeName.fill('合成徒手草稿');
  await input(p,'主力部位').selectOption('core');
  await input(p,'动作备注').fill('共用备注\n第二行');
  await input(p,'选择动作图片').setInputFiles('dist/icon-512.png');
  await dialogs.locator('.create-group:not([hidden]) .preview img').waitFor();
  await toggle.uncheck();
  assert.equal(await freeName.isEnabled(),false);
  await equipmentName.fill('合成器械');
  await input(p,'品牌').fill('合成品牌');
  await input(p,'型号').fill('X-1');
  await input(p,'动作变式（可选）').fill('对握');
  await input(p,'选择器械图片').setInputFiles('dist/icon-192.png');
  await dialogs.locator('.create-group:not([hidden]) .preview img').waitFor();
  await toggle.check();
  assert.equal(await freeName.inputValue(),'合成徒手草稿');
  assert.equal(await input(p,'主力部位').inputValue(),'core');
  assert.equal(await input(p,'动作备注').inputValue(),'共用备注\n第二行');
  assert.equal(await input(p,'选择动作图片').evaluate(n=>n.files.length),1);
  await toggle.uncheck();
  assert.equal(await equipmentName.inputValue(),'合成器械');
  assert.equal(await input(p,'选择器械图片').evaluate(n=>n.files.length),1);
  await click(p,'保存');
  await saved(p);
  const first=(await exportBackup(p)).snapshot;
  assert.equal(first.data.equipment.length,1);
  assert.equal(first.data.actions.length,1);
  assert.equal(first.data.equipment[0].name,'合成器械');
  assert.equal(first.data.actions[0].equipment_id,first.data.equipment[0].id);
  assert.equal(first.data.actions[0].notes,'共用备注\n第二行');
  assert.deepEqual(first.data.actions[0].muscle_tags,['core']);
  assert.equal(first.data.actions[0].variant,'对握');
  assert.equal(first.media.size,1);
  assert.equal(sha256(new Uint8Array(await first.media.values().next().value.arrayBuffer())),
    sha256(await readFile('dist/icon-192.png')));
  await click(p,'新建动作');
  await verifyForm();
  // Blank required machine name must not block a free-action submission.
  await equipmentName.fill('');
  await input(p,'品牌').fill('不应入库');
  await input(p,'选择器械图片').setInputFiles('dist/icon-192.png');
  await dialogs.locator('.create-group:not([hidden]) .preview img').waitFor();
  await toggle.check();
  await freeName.fill('合成徒手');
  await input(p,'动作备注').fill('独立备注');
  await input(p,'主力部位').selectOption('back');
  await input(p,'选择动作图片').setInputFiles('dist/icon-512.png');
  await dialogs.locator('.create-group:not([hidden]) .preview img').waitFor();
  await click(p,'保存');
  await saved(p);
  const final=(await exportBackup(p)).snapshot;
  assert.deepEqual(final.data.equipment,first.data.equipment);
  assert.equal(final.data.actions.length,2);
  const free=final.data.actions.find(a=>a.equipment_id===null);
  assert.equal(free.name,'合成徒手');
  assert.deepEqual(free.muscle_tags,['back']);
  assert.equal(free.notes,'独立备注');
  assert.equal(final.media.size,2);
  assert.equal(sha256(new Uint8Array(await final.media.get(free.thumbnail).arrayBuffer())),
    sha256(await readFile('dist/icon-512.png')));
  assert.deepEqual(final.data.gyms,[]);
  assert.deepEqual(final.data.gym_equipment,[]);
  await p.reload();
  await p.waitForSelector('#search:enabled');
  assert.deepEqual((await exportBackup(p)).snapshot.data,final.data);
  await context.close();
}

async function conflictsAndSeed() {
  const context = await browser.newContext(options);
  const p = await open(context);
  const source = fixture();
  source.manifest.kind = 'seed';
  const bytes = Buffer.from(await (await pack(source)).arrayBuffer());
  const otherEmpty = await open(context);
  await click(otherEmpty, '备份与恢复');
  await pick(otherEmpty, bytes);
  await button(otherEmpty, '确认导入').waitFor();
  await click(p, '备份与恢复');
  await pick(p, bytes);
  await click(p, '确认导入');
  await saved(p);
  await click(otherEmpty, '确认导入');
  await otherEmpty.getByText('资料已在其他窗口更新', { exact: false }).waitFor();
  await otherEmpty.close();
  const stale = await open(context);
  await p.locator('.row').first().click();
  await click(p, '添加备注');
  await input(p, '动作备注').fill('已确认备注');
  await click(p, '保存');
  await saved(p);
  await stale.locator('.row').first().click();
  await click(stale, '添加备注');
  await input(stale, '动作备注').fill('旧窗口');
  await click(stale, '保存');
  await stale.getByText('资料已在其他窗口更新', { exact: false }).waitFor();
  await click(p, '备份与恢复');
  assert.equal(await input(p, '导入 ZIP').isEnabled(), false);
  await p.getByText('本机已有资料，只能在空白库导入。', { exact: false }).waitFor();
  await p.reload();
  await p.locator('.row').first().click();
  assert.equal(await p.locator('.copy').first().textContent(), '已确认备注');
  await context.close();
}
async function lifecycle() {
  const context = await browser.newContext(options);
  let p = await open(context);
  const manifest = await (await context.request.get(base + 'manifest.webmanifest')).json();
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.id, '/');
  for (const [src, size] of [
    ['/apple-touch-icon.png', 180],
    ...manifest.icons.map((i) => [i.src, Number(i.sizes.split('x')[0])]),
  ]) {
    const body = await (await context.request.get(new URL(src, base).href)).body();
    assert.equal(body.readUInt32BE(16), size);
    assert.equal(body.readUInt32BE(20), size);
  }
  await click(p, '备份与恢复');
  await pick(p, Buffer.from(await (await pack(fixture())).arrayBuffer()));
  await click(p, '确认导入');
  await saved(p);
  const rows = () => p.locator('.row');
  assert.equal(await rows().count(), 4);
  await p.locator('#search').evaluate((node) => {
    node.dispatchEvent(new CompositionEvent('compositionstart'));
    node.value = '未完成';
    node.dispatchEvent(new Event('input'));
  });
  assert.equal(await rows().count(), 4);
  await p
    .locator('#search')
    .evaluate((node) => node.dispatchEvent(new CompositionEvent('compositionend')));
  assert.equal(await rows().count(), 0);
  await click(p, '全部清除');
  for (const [key, choice] of [
    ['部位', '背'],
    ['健身房', '测试馆 · 北区'],
    ['品牌', 'A'],
  ]) {
    await p.locator('#filters').getByRole('button', { name: key, exact: true }).click();
    assert.equal(await button(p, '管理健身房').count(), 0);
    await click(p, choice);
  }
  assert.equal(await rows().count(), 1);
  assert.equal(await rows().first().getAttribute('data-action-ids'), 'b');
  assert.equal(await p.getByRole('button',{name:'备份与恢复',exact:true}).count(),1);
  const filteredExport=(await exportBackup(p)).snapshot;
  assert.deepEqual(filteredExport.data,fixture().data);
  assert.equal(filteredExport.media.size,1);
  assert.equal(await rows().count(),1);
  await click(p, '全部清除');
  await rows().first().click();
  await click(p,'编辑器械');
  assert.equal(await p.getByRole('checkbox',{name:'测试馆 · 北区',exact:true}).isChecked(),true);
  assert.equal(await p.locator('dialog[open]').getByText('新健身房名称',{exact:true}).count(),0);
  await click(p,'保存');
  await saved(p);
  assert.deepEqual((await exportBackup(p)).snapshot.data.gym_equipment,fixture().data.gym_equipment);
  await rows().first().click();
  await p.getByText('暂无备注').waitFor();
  const long = ' 多行\n座椅 <b> & 🏋️\n' + '中文'.repeat(2500) + ' ';
  await click(p, '添加备注');
  await input(p, '动作备注').fill(long);
  await click(p, '保存');
  await saved(p);
  await p.close();
  await disconnect(context);
  p = await open(context);
  await rows().first().click();
  assert.deepEqual(await p.locator('.copy').allTextContents(), [long, '另一个动作']);
  await p.getByRole('button', { name: '编辑备注' }).first().click();
  await click(p, '清空备注');
  await click(p, '取消');
  await click(p, '关闭');
  await rows().first().click();
  await p.getByRole('button', { name: '编辑备注' }).first().click();
  assert.equal(await input(p, '动作备注').inputValue(), long);
  await input(p, '动作备注').fill('更新\n值');
  await click(p, '保存');
  await saved(p);
  const { bytes, snapshot } = await exportBackup(p);
  assert.equal(snapshot.data.actions[0].notes, '更新\n值');
  assert.deepEqual(snapshot.data.actions[0].future, [1, 2]);
  assert.equal(snapshot.data.actions.at(-1).notes, '另一个动作');
  await rows().first().click();
  await p.getByRole('button', { name: '编辑备注' }).first().click();
  await click(p, '清空备注');
  await click(p, '保存');
  await saved(p);
  await p.reload();
  await p.waitForSelector('#search:enabled');
  const cleared = await exportBackup(p);
  assert.equal(cleared.snapshot.data.actions[0].notes, '');
  await click(p, '备份与恢复');
  assert.equal(await input(p, '导入 ZIP').isEnabled(), false);
  await click(p, '关闭');
  assert.deepEqual((await exportBackup(p)).snapshot.data, cleared.snapshot.data);

  networkDown = false;
  const fresh = await browser.newContext(options);
  const clean = await open(fresh);
  await click(clean, '备份与恢复');
  assert.equal(await input(clean, '导入 ZIP').isEnabled(), true);
  await pick(clean, bytes.subarray(0, 125));
  await clean.locator('.error:not(:empty)').waitFor();
  await pick(clean, bytes);
  await button(clean, '确认导入').waitFor();
  await click(clean, '取消');
  assert.equal(await input(clean, '导入 ZIP').isEnabled(), true);
  await pick(clean, bytes);
  await click(clean, '确认导入');
  await saved(clean);
  assert.deepEqual((await exportBackup(clean)).snapshot.data, snapshot.data);
  await fresh.close();
  await click(p, '新建动作');
  await input(p, '器械名称').fill('额外器械');
  await click(p, '保存');
  await saved(p);
  await p.locator('#rows').getByText('额外器械', { exact: true }).click();
  assert.equal(await p.locator('dialog[open]').getByRole('button',{name:'备份与恢复',exact:true}).count(),0);
  await click(p, '添加动作变式');
  await input(p, '动作变式（可选）').fill('单侧');
  await click(p, '保存');
  await saved(p);
  await p.locator('#rows').getByText('额外器械', { exact: true }).click();
  await p.getByRole('button', { name: '删除动作' }).last().click();
  await click(p, '取消');
  await click(p, '关闭');
  assert.equal(await rows().count(), 5);
  await p.locator('#rows').getByText('额外器械', { exact: true }).click();
  await click(p, '删除器械');
  await click(p, '删除器械');
  await saved(p);
  assert.equal(await rows().count(), 4);
  const remaining=(await exportBackup(p)).snapshot;
  assert.deepEqual(remaining.data.gyms,fixture().data.gyms);
  assert.deepEqual(remaining.data.gym_equipment,fixture().data.gym_equipment);
  await context.close();
}
try {
  await migration();
  networkDown = false;
  await historicalRestore();
  await currentLibraryTab();
  await gymOnlyShortcut();
  await createFlow();
  await conflictsAndSeed();
  await lifecycle();
  assert.deepEqual(failures, []);
  console.log(
    'PASS',
    engine.name(),
    'install, direct create modes, global backup, historical and v1 ZIP recovery, offline upgrade, filters, CRUD, notes and ZIP recovery'
  );
} finally {
  await browser.close();
  server.close();
}
