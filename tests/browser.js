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
  await click(p, '添加与管理');
  await click(p, '备份与恢复');
  await click(p, '生成完整备份');
  const link = p.locator('a[download]');
  await link.waitFor();
  const download = p.waitForEvent('download');
  await link.click();
  const bytes = await readFile(await (await download).path());
  const snapshot = await unpack(new Blob([bytes]), async () => {});
  await click(p, '关闭');
  await click(p, '取消');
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
  await click(p, '导入私人资料');
  await pick(p, Buffer.from(zipSync(unsupported,{level:0})));
  await p.locator('.error:not(:empty)').waitFor();
  assert.equal(await button(p,'确认导入').count(),0);
  assert.equal(await input(p,'导入 ZIP').isEnabled(),true);
  await click(p,'关闭');
  assert.deepEqual((await exportBackup(p)).snapshot.data,initial);
  await click(p,'导入私人资料');
  await pick(p, bytes.subarray(0,125));
  await p.locator('.error:not(:empty)').waitFor();
  assert.equal(await button(p,'确认导入').count(),0);
  await click(p,'关闭');
  assert.deepEqual((await exportBackup(p)).snapshot.data,initial);

  await click(p,'导入私人资料');
  await pick(p,bytes);
  await click(p,'确认导入');
  await saved(p);
  assert.equal(await p.locator('.row').count(),5);
  await assertSnapshot(p,expected.data);
  await click(p,'添加与管理');
  await click(p,'备份与恢复');
  assert.equal(await input(p,'导入 ZIP').isEnabled(), false);
  await click(p,'关闭');
  await click(p,'取消');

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
  await click(v1Page,'导入私人资料');
  await pick(v1Page,Buffer.from(zipSync(v1,{level:0})));
  await click(v1Page,'确认导入');
  await saved(v1Page);
  const migrated=structuredClone(expected.data);
  migrated.actions[0].notes='';
  await assertSnapshot(v1Page,migrated);
  await v1Context.close();
}
async function gymOnlyShortcut() {
  const context = await browser.newContext(options);
  const p = await open(context);
  await click(p, '添加与管理');
  await click(p, '管理健身房');
  await click(p, '添加健身房');
  await input(p, '健身房名称').fill('合成场馆');
  await click(p, '保存');
  await saved(p);
  assert.equal(await button(p, '导入私人资料').count(), 0);
  await click(p, '备份与恢复');
  assert.equal(await input(p, '导入 ZIP').isEnabled(), false);
  assert.equal(await button(p, '生成完整备份').isEnabled(), true);
  await context.close();
}
async function conflictsAndSeed() {
  const context = await browser.newContext(options);
  const p = await open(context);
  const source = fixture();
  source.manifest.kind = 'seed';
  const bytes = Buffer.from(await (await pack(source)).arrayBuffer());
  const otherEmpty = await open(context);
  await click(otherEmpty, '导入私人资料');
  await pick(otherEmpty, bytes);
  await button(otherEmpty, '确认导入').waitFor();
  await click(p, '导入私人资料');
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
  await click(p, '添加与管理');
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
  await click(p, '导入私人资料');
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
    await click(p, choice);
  }
  assert.equal(await rows().count(), 1);
  assert.equal(await rows().first().getAttribute('data-action-ids'), 'b');
  await click(p, '全部清除');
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
  await click(p, '添加与管理');
  await click(p, '备份与恢复');
  assert.equal(await input(p, '导入 ZIP').isEnabled(), false);
  await click(p, '关闭');
  await click(p, '取消');
  assert.deepEqual((await exportBackup(p)).snapshot.data, cleared.snapshot.data);

  networkDown = false;
  const fresh = await browser.newContext(options);
  const clean = await open(fresh);
  await click(clean, '导入私人资料');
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
  await click(p, '添加与管理');
  await click(p, '添加器械');
  await input(p, '器械名称').fill('额外器械');
  await click(p, '保存');
  await saved(p);
  await p.locator('#rows').getByText('额外器械', { exact: true }).click();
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
  await context.close();
}
try {
  await migration();
  networkDown = false;
  await historicalRestore();
  await gymOnlyShortcut();
  await conflictsAndSeed();
  await lifecycle();
  assert.deepEqual(failures, []);
  console.log(
    'PASS',
    engine.name(),
    'install, historical and v1 ZIP recovery, offline upgrade, filters, CRUD, notes and ZIP recovery'
  );
} finally {
  await browser.close();
  server.close();
}
