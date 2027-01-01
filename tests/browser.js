import { manualUpdateFlow } from './manual-update-flow.js';
import { openSettings } from './settings-navigation.js';
import { frozenCatalog, catalogZIP } from './frozen-catalog.js';
import { testDevice, cleanupDevices } from './test-device.js';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { zipSync, unzipSync } from 'fflate';
import { createServer, get as getOrigin } from 'node:http';
import { mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, webkit } from 'playwright';
import { fixture } from './fixture.js';
import { mobileViewportFlow } from './viewport-flow.js';
import { gymLinkFlow } from './link-flow.js';
import { storageRecoveryFlow } from './storage-recovery-flow.js';
import { cableFlow } from './cable-flow.js';
import { freeWeightFlow } from './free-weight-flow.js';
import { strengthSamples, checkStrengthArtwork } from './strength-artwork.js';
import { horizontalFitFlow } from './horizontal-fit-flow.js';
import { cardioFlow } from './cardio-flow.js';
import { workoutFlow } from './workout-flow.js';
import { workoutOrphanFlow } from './workout-orphan-flow.js';
import { workoutMovementLabelFlow } from './workout-movement-label-flow.js';
import { catalogHistoryFlow } from './catalog-history-flow.js';
import { workoutMiniFlow } from './workout-mini-flow.js';
import { pack, unpack } from '../app/archive.js';
import { empty, version } from '../app/model.js';
import { groups, scenarioNames, lanesForBatch, scenariosForShard, scenariosForLane, runTimedScenario } from './browser-groups.js';

const engineName = process.env.ENGINE ?? 'chromium';
assert(['chromium', 'webkit'].includes(engineName), 'Unknown browser engine');
const engine = engineName === 'webkit' ? webkit : chromium;
const batch = process.env.REPFOLIO_BROWSER_BATCH;
const shard = process.env.REPFOLIO_WEBKIT_SHARD;
const lane = process.env.REPFOLIO_BROWSER_LANE;
assert(batch === undefined || shard === undefined, 'Cannot narrow a browser batch to one group');
assert(lane === undefined || batch !== undefined, 'Lane requires a browser batch');

async function runChild(name, env) {
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url)], {
    stdio: 'inherit',
    env: { ...process.env, ...env },
  });
  const [code, signal] = await once(child, 'close');
  if (code !== 0) throw new Error(engineName + ' ' + name + ' failed: ' + (signal || code));
}

if (batch !== undefined && lane === undefined) {
  // Reap all children before propagating any launch error, signal or failure.
  const results = await Promise.allSettled(lanesForBatch(engineName, batch).map((_, i) =>
    runChild(batch + ' lane ' + i, { REPFOLIO_BROWSER_LANE: String(i) })));
  for (const result of results) if (result.status === 'rejected') throw result.reason;
  process.exit(0);
}
if (engine === webkit && batch === undefined && shard === undefined) {
  // Keep local runs sequential, with fresh processes for disconnected cold starts.
  for (const name of groups) await runChild(name, { REPFOLIO_WEBKIT_SHARD: name });
  process.exit(0);
}
const selected = batch === undefined ? scenariosForShard(shard) : scenariosForLane(engineName, batch, lane);
const browser = await engine.launch({ executablePath: process.env.BROWSER_PATH || undefined });
const mime = {
  js: 'text/javascript',
  css: 'text/css',
  html: 'text/html',
  png: 'image/png',
  svg: 'image/svg+xml',
  webmanifest: 'application/manifest+json',
};
// Enforce the production page's CSP during recovery and normal flows.
const staticHeaders = await readFile('dist/_headers', 'utf8');
const referrerPolicy = staticHeaders.match(/^  Referrer-Policy: (.+)$/m)?.[1];
assert(referrerPolicy, 'production referrer policy missing from build');
const csp = staticHeaders.match(/^  Content-Security-Policy: (.+)$/m)?.[1];
assert(csp, 'production CSP missing from build');
let networkDown = false;
let inboxTestEndpoint;

const peerOriginProbe = '/__repfolio_peer_origin_offline_test__';
let blockedPeerOriginProbes = 0;
async function disconnect(context) {
  networkDown = true;
  if (engine === chromium) await context.setOffline(true);
}
const server = createServer(async (req, res) => {
  if (networkDown) {
    if (req.url === peerOriginProbe) blockedPeerOriginProbes++;
    return req.socket.destroy();
  }
  if (inboxTestEndpoint && req.url.startsWith('/api/equipment-inbox/')) {
    try { await inboxTestEndpoint(req,res); }
    catch { res.writeHead(500).end(); }
    return;
  }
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
      'Content-Security-Policy': csp,
      'Referrer-Policy': referrerPolicy,
    });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const base = 'http://127.0.0.1:' + server.address().port + '/';
async function assertPeerOriginDisconnected() {
  // This request belongs to Node, not any browser page. It cannot activate
  // the service worker, populate Cache Storage, or warm the app connection.
  const before = blockedPeerOriginProbes;
  await assert.rejects(new Promise((resolve, reject) => {
    const request = getOrigin(new URL(peerOriginProbe, base), { agent: false }, (response) => {
      response.resume();
      resolve(response.statusCode);
    });
    request.on('error', reject);
  }), { code: 'ECONNRESET' });
  assert.equal(blockedPeerOriginProbes, before + 1);
}
const options = {
  isMobile: true,
  hasTouch: true,
  viewport: { width: 390, height: 844 },
  acceptDownloads: true,
};
const failures = [];
const button = (p, name) => p.getByRole('button', { name, exact: true }).last();
const click = (p, name) => button(p, name).click();
const input = (p, name) => p.getByLabel(name, { exact: true }).filter({ visible: true }).last();
const chooseMachine = (p) => p.locator('dialog[open] .create-type').filter({ hasText: /^器械$/ }).tap();
async function open(context, page) {
  const p = page ?? await context.newPage();
  p.setDefaultTimeout(10000);
  p.on('pageerror', (e) => failures.push(e.message));
  await p.goto(base);
  await p.waitForSelector('body[data-offline=ready]');
  await p.locator('#records-view .workout-calendar').waitFor();
  assert.equal(await p.locator('nav [aria-current="page"]:visible').innerText(), '训练');
  // Catalog fixtures and legacy journeys use the library as their starting screen.
  await click(p.locator('nav'), '动作');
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
async function toMore(p) { await openSettings(p); }
async function toLibrary(p) {
  if (await p.locator('#open-library').isVisible()) await click(p.locator('nav'), '动作');
}
async function openBackup(p) {
  await toMore(p);
  await click(p, '备份与恢复');
}
async function exportBackup(p) {
  const fromLibrary = await p.locator('#library-view').isVisible();
  await openBackup(p);
  await click(p, '生成完整备份');
  const link = p.locator('a[download]');
  await link.waitFor();
  const download = p.waitForEvent('download');
  await link.click();
  const bytes = await readFile(await (await download).path());
  const snapshot = await unpack(new Blob([bytes]), async () => {});
  await click(p, '关闭');
  if (fromLibrary) await toLibrary(p);
  return { bytes, snapshot };
}
async function saved(p) {
  await p.locator('dialog[open]').first().waitFor({ state: 'detached' });
}
async function savedInline(p) {
  await p.locator('.inline-equipment-editor').waitFor({ state: 'detached' });
  assert.equal(await p.locator('dialog[open]').count(), 1);
  await click(p, '关闭');
  await saved(p);
}
async function assertEquipmentManagement(p) {
  const detail = p.locator('dialog.equipment-detail[open]').last();
  assert.equal(await detail.locator('.equipment-meta[open]').count(), 0);
  assert.equal(await detail.locator('.equipment-meta button').count(), 0);
  for (const name of ['编辑器械', '删除器械']) {
    const control = detail.getByRole('button', { name, exact: true });
    assert.equal(await control.count(), 1);
    assert.equal(await control.isVisible(), true);
    assert.equal(await control.evaluate((node) => node.closest('details') === null), true);
  }
}
// These scenarios intentionally switch real tabs/contexts without reloading the
// stale snapshot. Bring the target to the foreground before interacting with it.
async function observedBrowserStep(page, step, run) {
  await page.bringToFront();
  await page.evaluate(() => {
    const controller = new AbortController();
    const events = [];
    window.__repfolioBrowserStep = { events, controller };
    for (const type of ['click', 'submit', 'invalid', 'keydown', 'cancel', 'close']) {
      document.addEventListener(type, (event) => {
        if (type === 'keydown' && event.key !== 'Escape') return;
        if (events.length === 16) events.shift();
        events.push([type, event.target.localName]);
      }, { capture: true, signal: controller.signal });
    }
  });
  try {
    return await run();
  } catch (error) {
    const state = await page.evaluate(() => ({
      visible: document.visibilityState,
      hasFocus: document.hasFocus(),
      activeTag: document.activeElement?.localName,
      page: document.querySelector('.page:not([hidden])')?.id,
      dialogs: Array.from(document.querySelectorAll('dialog[open]'), (dialog) => {
        const message = dialog.querySelector('.error')?.textContent;
        return {
          busy: dialog.ariaBusy === 'true',
          invalid: !!dialog.querySelector('form:invalid'),
          error: !message ? null : message.startsWith('资料已在其他窗口更新') ? 'revision-conflict'
            : message.startsWith('无法打开本机资料') ? 'storage-open-failure'
            : message.startsWith('保存失败') ? 'storage-save-failure' : 'other',
        };
      }),
      events: window.__repfolioBrowserStep?.events,
    })).catch(() => null);
    // Diagnostics are synthetic UI state only, never field values or files.
    console.error('Browser checkpoint:', step, JSON.stringify(state));
    throw error;
  } finally {
    await page.evaluate(() => {
      window.__repfolioBrowserStep?.controller.abort();
      delete window.__repfolioBrowserStep;
    }).catch(() => {});
  }
}
const disposableProfiles = [];
async function installedWebKitPeerSource(backup) {
  // The pinned Playwright build cannot decode its disk Cache Storage records
  // (Playwright #41618/#41701). The cold-navigation leg above this one uses
  // real cached assets in an isolated memory profile. This leg specifically
  // exercises durable IndexedDB across a same-profile peer close while offline.
  const profile = await mkdtemp(join(tmpdir(), 'repfolio-durable-webkit-'));
  const resource = { profile };
  disposableProfiles.push(resource);
  const context = await webkit.launchPersistentContext(profile, {
    ...options, executablePath: process.env.BROWSER_PATH || undefined,
  });
  resource.context = context;
  assert(context.pages().length <= 1, 'disposable profile is not empty at launch');
  const page = await open(context, context.pages()[0]);
  await openBackup(page);
  assert.equal(await input(page, '导入 ZIP').isEnabled(), true);
  await pick(page, backup.bytes);
  await click(page, '确认导入');
  await saved(page);
  const { bytes, snapshot } = await exportBackup(page);
  assert.deepEqual(snapshot.data, backup.snapshot.data); // use notes, links and extensions
  const entries = (archive) => Object.entries(unzipSync(archive))
    .filter(([path]) => path !== 'manifest.json') // export time is intentionally fresh
    .sort(([a], [b]) => a.localeCompare(b));
  assert.deepEqual(entries(bytes), entries(backup.bytes)); // every JSON and original media byte
  assert.deepEqual([...snapshot.media].map(([path, blob]) => [path, blob.type]).sort(),
    [...backup.snapshot.media].map(([path, blob]) => [path, blob.type]).sort());
  // Verify this fixture really landed on disk, not just in a context that
  // accidentally fell back to memory. This is filesystem metadata only.
  const sqlitePaths = (await readdir(profile, { recursive: true })).filter(
    (path) => /(?:^|[\/])IndexedDB\.sqlite3$/.test(path)
  );
  assert(sqlitePaths.length > 0, 'durable WebKit profile did not create an IndexedDB file');
  assert((await Promise.all(sqlitePaths.map((path) => stat(join(profile, path)))))
    .some((entry) => entry.isFile() && entry.size > 0), 'durable IndexedDB was not written');
  const revision = await catalogRevision(page);
  assert.equal(revision, 1);
  return { context, page, revision };
}

function catalogRevision(p) {
  return p.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('repfolio', 2);
    request.onerror = () => reject(request.error);
    request.onupgradeneeded = () => request.transaction.abort();
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('state');
      const record = tx.objectStore('state').get('current');
      tx.oncomplete = () => { db.close(); resolve(record.result?.revision); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  }));
}

async function persistedCatalogVersion(p) {
  return p.evaluate(() => new Promise((resolve, reject) => {
    const req = indexedDB.open('repfolio');
    req.onerror = reject;
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction('state');
      const get = tx.objectStore('state').get('current');
      tx.oncomplete = () => { db.close(); resolve(get.result?.data.version); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  }));
}
async function currentCatalogOffline() {
  const context = await testDevice(browser, {
    ...options, viewport: { width: 440, height: 956 }, deviceScaleFactor: 3,
  });
  const beforeInstall = await context.newPage();
  await beforeInstall.goto(base + 'legacy');
  await beforeInstall.evaluate(async () => {
    await caches.open('repfolio-install-smoke-v1');
    await caches.open('other-cache');
  });
  await beforeInstall.close();
  const p = await open(context);
  const source = fixture(1);
  const samples = strengthSamples();
  source.data.actions.push(...samples);
  source.data.actions[0].notes = '离线备注\n保留';
  delete source.data.equipment[0].brand;
  delete source.data.equipment[0].model;
  await openBackup(p);
  await pick(p, Buffer.from(await (await pack(source)).arrayBuffer()));
  await click(p, '确认导入');
  await saved(p);
  assert.equal(await persistedCatalogVersion(p), version);
  await p.locator('#rows [data-equipment-id="e0"]').click();
  assert.deepEqual(await p.locator('.copy').allTextContents(), ['离线备注\n保留', '另一个动作']);
  await assertEquipmentManagement(p);
  assert.equal(await p.locator('dialog.equipment-detail .equipment-meta').count(), 0);
  await click(p, '编辑器械');
  assert.equal(await p.locator('dialog[open]').count(), 1);
  assert.equal(await p.locator('dialog[open] form.inline-equipment-editor').count(), 1);
  await input(p, '器械名称').fill('更名后');
  await click(p, '保存');
  await savedInline(p);
  assert.deepEqual(
    await p.evaluate(() =>
      caches.keys().then((keys) => keys.filter((k) => !k.startsWith('repfolio-library-')))
    ),
    ['other-cache']
  );
  await p.close();
  await disconnect(context);
  const reopened = await open(context);
  await checkStrengthArtwork(reopened);
  await reopened.locator('#rows [data-equipment-id="e0"]').click();
  assert.deepEqual(await reopened.locator('.copy').allTextContents(), ['离线备注\n保留', '另一个动作']);
  await click(reopened, '关闭');
  const { snapshot } = await exportBackup(reopened);
  assert.equal(snapshot.data.actions[0].id, 'a0');
  assert.equal(snapshot.data.version, version);
  assert.equal(snapshot.data.future.value, '保持');
  assert.equal(snapshot.data.equipment[0].name, '更名后');
  assert.deepEqual(snapshot.data.actions.slice(-samples.length), samples);
  await context.close();
}
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const historicalDir = new URL('./historical/', import.meta.url);
async function historicalRestore() {
  // Read immutable output of the previous published exporter, never current pack().
  const bytes = Buffer.from(await readFile(new URL('production-6365c80.zip.b64', historicalDir), 'utf8'), 'base64');
  const expected = JSON.parse(await readFile(new URL('production-6365c80.expected.json', historicalDir), 'utf8'));
  assert.equal(sha256(bytes), expected.zipSha256);
  const converted = await frozenCatalog(new URL('production-6365c80.zip.b64', historicalDir), expected);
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
  const context = await testDevice(browser, options);
  let p = await open(context);
  const initial = (await exportBackup(p)).snapshot.data;
  assert.deepEqual(initial, empty());
  const unsupported = structuredClone(original);
  const manifest = json(unsupported, 'manifest.json');
  // A valid STORE ZIP with valid checksums but an unsupported bundle version.
  unsupported['manifest.json'] = encode({...manifest, bundleVersion:999});
  await openBackup(p);
  await pick(p, Buffer.from(zipSync(unsupported,{level:0})));
  await p.locator('.error:not(:empty)').waitFor();
  assert.equal(await button(p,'确认导入').count(),0);
  assert.equal(await input(p,'导入 ZIP').isEnabled(),true);
  await click(p,'关闭');
  assert.deepEqual((await exportBackup(p)).snapshot.data,initial);
  await openBackup(p);
  await pick(p, bytes.subarray(0,125));
  await p.locator('.error:not(:empty)').waitFor();
  assert.equal(await button(p,'确认导入').count(),0);
  await click(p,'关闭');
  assert.deepEqual((await exportBackup(p)).snapshot.data,initial);

  await openBackup(p);
  await pick(p,bytes);
  await p.getByText(/不支持此备份版本|版本不兼容/).waitFor();
  assert.equal(await button(p,'确认导入').count(),0);
  await click(p,'关闭');
  assert.deepEqual((await exportBackup(p)).snapshot.data,initial);
  // Change only the manifest version in a structurally valid ZIP. Even the
  // immediately preceding application format is no longer accepted.
  const current = unzipSync(await catalogZIP(converted));
  const previous = { ...current, 'manifest.json': encode({
    ...json(current, 'manifest.json'), dataVersion: 7,
  }) };
  await openBackup(p);
  await pick(p, Buffer.from(zipSync(previous, { level: 0 })));
  await p.getByText(/不支持此备份版本|版本不兼容/).waitFor();
  assert.equal(await button(p, '确认导入').count(), 0);
  await click(p, '关闭');
  assert.deepEqual((await exportBackup(p)).snapshot.data, initial);
  await openBackup(p);
  await pick(p,await catalogZIP(converted));
  await click(p,'确认导入');
  await saved(p);
  assert.equal(await p.locator('#rows .row').count(), converted.data.equipment.length + converted.data.actions.filter(a => a.equipment_id === null).length + 1);
  await assertSnapshot(p,converted.data);
  await openBackup(p);
  assert.equal(await input(p,'导入 ZIP').isEnabled(), false);
  await click(p,'关闭');
  await toLibrary(p);

  await p.locator('[data-equipment-id="e0"]').click();
  assert.deepEqual(await p.locator('.copy').allTextContents(),
    [expected.data.actions[0].notes, expected.data.actions.find(a=>a.id==='b').notes]);
  await p.getByRole('button',{name:'编辑用法',exact:true}).first().click();
  const edited = '历史恢复后编辑\n继续训练 🏋️ ';
  await input(p,'动作备注').fill(edited);
  await click(p,'保存');
  await savedInline(p);
  await p.close();
  await disconnect(context);
  p=await open(context);
  const updated=structuredClone(converted.data);
  updated.actions[0].notes=edited;
  updated.equipment.find((e) => e.id === 'e0').default_action_id = updated.actions[0].id;
  await assertSnapshot(p,updated);
  await context.close();
  networkDown=false;


}

async function muscleFilterFlow() {
  const context = await testDevice(browser, { ...options, viewport: { width: 320, height: 568 } });
  try {
    const p = await open(context);
    const data = empty();
    data.equipment.push({ id: 'pec', type: 'equipment', brand: 'Synthetic', name: 'Pec Deck', default_action_id: 'fly' });
    data.actions.push(
      { id: 'fly', equipment_id: 'pec', variant: '夹胸', muscle_tags: ['chest'] },
      { id: 'rear', equipment_id: 'pec', variant: '反向飞鸟', muscle_tags: ['shoulders'] },
      { id: 'old', equipment_id: 'pec', variant: '旧划船', muscle_tags: ['back'], archived: true },
      { id: 'free', equipment_id: null, type: 'other', name: '独立肩部动作', muscle_tags: ['shoulders'] },
    );
    data.gyms.push({ id: 'gym', name: '测试馆' });
    data.gym_equipment.push({ gym_id: 'gym', equipment_id: 'pec' });
    await openBackup(p);
    await pick(p, Buffer.from(await (await pack({ data, media: new Map() })).arrayBuffer()));
    await click(p, '确认导入');
    await saved(p);

    const row = p.locator('#rows [data-equipment-id="pec"]');
    const filters = p.locator('#filters');
    const search = p.locator('#search');
    const choose = async (label, option) => {
      await filters.getByRole('button', { name: label, exact: true }).tap();
      await click(p, option);
    };
    const checkRow = async (subtitle) => {
      assert.equal(await row.count(), 1);
      assert.equal((await row.locator('.title').innerText()).trim().replace(/\s+/g, ' '), 'SYNTHETIC Pec Deck');
      assert.equal(await row.locator('.title').textContent(), 'Synthetic Pec Deck');
      assert.equal(await row.locator('.library-brand').textContent(), 'Synthetic');
      assert.equal(await row.locator('.sub').innerText(), subtitle);
      assert.equal(await row.evaluate((node) => getComputedStyle(node).gridTemplateColumns.split(' ').length), 3);
      assert.equal(await row.locator('.arrow').count(), 1);
      assert.equal(await p.locator('#rows .row .part').count(), 0);
    };
    const boundary = p.locator('#rows .row.boundary');
    const bodyweight = p.locator('#rows').getByRole('heading', { name: '其他', exact: true });
    async function expectBodyweight() {
      assert.equal(await bodyweight.count(), 1);
      assert.match(await bodyweight.evaluate((heading) => heading.nextElementSibling.textContent), /独立肩部动作/);
      assert.equal(await boundary.count(), 0, 'the semantic heading replaces the old standalone divider');
    }
    await checkRow('夹胸 / 反向飞鸟');
    await expectBodyweight();
    const standalone = p.locator('#rows [data-action-ids="free"]');
    assert.equal(await standalone.locator('.title').innerText(), '独立肩部动作');
    assert.equal(await standalone.locator('.library-brand').count(), 0);
    const compactHeight = (await standalone.boundingBox()).height;
    assert(compactHeight >= 44 && compactHeight < (await row.boundingBox()).height);
    await choose('部位', '胸');
    await checkRow('夹胸');
    assert.equal(await bodyweight.count(), 0);
    assert.equal(await boundary.count(), 0);
    await choose('部位，胸', '肩');
    await checkRow('反向飞鸟');
    await expectBodyweight();

    await row.tap();
    const detail = p.locator('dialog.equipment-detail[open]');
    const uses = detail.locator('.equipment-use');
    assert.equal(await uses.count(), 2);
    assert.match(await uses.nth(0).locator('.use-title').innerText(), /^夹胸.*默认/);
    assert.match(await uses.nth(1).locator('.use-title').innerText(), /^反向飞鸟/);
    await click(p, '关闭');

    await choose('健身房', '测试馆');
    await choose('品牌', 'Synthetic');
    await search.fill('Pec Deck');
    await checkRow('反向飞鸟');
    await search.fill('夹胸');
    await p.getByRole('heading', { name: '没有匹配的动作', exact: true }).waitFor();
    assert.equal(await row.count(), 0);
    await click(p, '全部清除');
    await checkRow('夹胸 / 反向飞鸟');
    await expectBodyweight();

    await choose('部位', '背');
    assert.equal(await row.count(), 0);
    assert.equal(await bodyweight.count(), 0);
  } finally {
    await context.close();
  }
}

async function currentLibraryTab() {
  const context = await testDevice(browser, options);
  const p = await open(context);
  await openBackup(p);
  await pick(p, Buffer.from(await (await pack(fixture(40))).arrayBuffer()));
  await click(p, '确认导入');
  await saved(p);

  await p.locator('#filters').getByRole('button', { name: '品牌', exact: true }).click();
  await click(p, 'A');
  const search = p.locator('#search');
  await search.tap();
  await search.fill('测试器械');
  await search.evaluate((node) => node.blur());
  const current = p.locator('#library-current');
  assert.equal(await current.innerText(), '动作');
  assert.equal(await p.locator('#library-heading').innerText(), '动作库');
  const snapshot = () => p.evaluate(() => ({
    url: location.href,
    historyLength: history.length,
    scroll: document.querySelector('#content').scrollTop,
    search: document.querySelector('#search').value,
    activeBrand: document.querySelector('#filters .selected .clip').textContent,
    rows: Array.from(document.querySelectorAll('#rows .row'), (row) => row.dataset.equipmentId),
    focus: document.activeElement?.tagName,
  }));

  await p.evaluate(() => (document.querySelector('#content').scrollTop = 420));
  await p.waitForFunction(() => document.querySelector('#content').scrollTop > 0);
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
  await toMore(p);
  assert.equal(await p.locator('#settings-view h1').innerText(), '设置');
  assert.deepEqual(await p.locator('#settings-view li button').allTextContents(), ['日历颜色规则','备份与恢复','抹掉全部数据','检查更新']);
  const geometry = await p.locator('#settings-view li').evaluateAll(nodes => nodes.map(li => {
    const button = li.querySelector('button'), label = button.querySelector('span');
    const icon = button.querySelector('svg').getBoundingClientRect();
    const text = label.getBoundingClientRect();
    const {top,bottom,height} = button.getBoundingClientRect();
    return [top,bottom,height,text.x,icon.right <= text.left && icon.top >= top &&
      icon.bottom <= bottom && label.scrollWidth <= label.clientWidth && text.right <= innerWidth];
  }));
  assert(geometry.every(row => row[4]), 'settings icon tiles leave room for the complete action label');
  assert(geometry.every(r => r[2] >= 44 && r[2] === geometry[0][2] &&
    r[3] === geometry[0][3]), 'four equally sized and aligned settings rows');
  assert(geometry.slice(0,3).every((r,i) => !i || r[0] === geometry[i - 1][1]),
    'three continuous original settings rows');
  assert(geometry[3][0] > geometry[2][1], 'check update is a separate settings group');
  await toLibrary(p);
  assert.deepEqual(await snapshot(), { ...before, focus: 'H1' });

  // Search and the independent backup control remain explicitly operable.
  await search.tap();
  assert.equal(await search.evaluate((node) => document.activeElement === node), true);
  await search.fill('测试器械0');
  assert.equal(await p.locator('#rows .row').count(), 1);
  await openBackup(p);
  await p.getByRole('dialog', { name: '备份与恢复' }).waitFor();
  await click(p, '关闭');
  await context.close();
}

async function dialogInitialFocus() {
  const context = await testDevice(browser, { ...options, viewport: { width: 320, height: 568 } });
  const p = await open(context);
  const source = fixture();
  source.data.equipment[0].name = 'Extra Long Synthetic Dual Pectoral Fly / Rear Deltoid';
  const machineTitle = 'A ' + source.data.equipment[0].name;
  await openBackup(p);
  await pick(p, Buffer.from(await (await pack(source)).arrayBuffer()));
  await click(p, '确认导入');
  await saved(p);

  const top = () => p.locator('dialog[open]').last();
  async function assertNoFocusRing(locator) {
    const state = await locator.evaluate((node) => {
      const css = getComputedStyle(node);
      return { active: node === document.activeElement, outline: css.outlineStyle, width: css.outlineWidth };
    });
    assert.deepEqual(state, { active: true, outline: 'none', width: '0px' });
  }
  async function headingHasFocus(title) {
    const heading = top().getByRole('heading', { name: title, exact: true });
    await heading.waitFor();
    await assertNoFocusRing(heading);
    assert.equal(await top().locator('button:focus').count(), 0);
    assert.equal(await top().locator('button:focus-visible').count(), 0);
  }
  async function checkSheet(trigger, title, dismiss) {
    await trigger.tap();
    await headingHasFocus(title);
    await p.keyboard.press('Escape');
    await top().getByRole('heading', { name: title, exact: true }).waitFor({ state: 'hidden' });

    await trigger.focus();
    await assertNoFocusRing(trigger);
    await p.keyboard.press('Enter');
    await headingHasFocus(title);
    const close = top().getByRole('button', { name: dismiss, exact: true });
    await p.keyboard.press('Tab');
    assert.equal(await close.evaluate((node) => node.matches(':focus-visible')), true);
    await assertNoFocusRing(close);
    await p.keyboard.press('Tab');
    assert.equal(await top().evaluate((node) =>
      node.contains(document.activeElement) &&
      document.activeElement !== node.querySelector('.bar button')), true);
    await p.keyboard.press('Shift+Tab');
    assert.equal(await close.evaluate((node) => node === document.activeElement), true);
    await p.locator('#search').evaluate((node) => node.focus());
    assert.equal(await close.evaluate((node) => node === document.activeElement), true);
    await p.keyboard.press('Enter');
    await top().getByRole('heading', { name: title, exact: true }).waitFor({ state: 'hidden' });
    assert.equal(await trigger.evaluate((node) => node === document.activeElement), true);
  }

  const row = p.locator('#rows [data-equipment-id="e0"]');
  await checkSheet(row, machineTitle, '关闭');
  await checkSheet(p.locator('#filters').getByRole('button', { name: '品牌', exact: true }), '选择品牌', '取消');
  await toMore(p);
  await assertNoFocusRing(p.locator('#settings-heading'));
  await checkSheet(p.locator('#backup'), '备份与恢复', '关闭');
  await p.locator('#backup').tap();
  await click(p, '生成完整备份');
  const download = top().getByRole('link', { name: '保存备份文件', exact: true });
  await download.focus();
  await assertNoFocusRing(download);
  await click(p, '关闭');
  await saved(p);

  await p.locator('#open-gyms').tap();
  await assertNoFocusRing(p.locator('#gyms-heading'));
  await checkSheet(button(p, '添加健身房'), '添加健身房', '取消');
  await toLibrary(p);
  await assertNoFocusRing(p.locator('#library-heading'));
  await checkSheet(p.locator('#add'), '新建动作', '取消');
  await p.locator('#add').tap();
  await chooseMachine(p);
  const name = input(p, '器械名称');
  await name.focus();
  await p.keyboard.type('Synthetic42');
  assert.equal(await name.inputValue(), 'Synthetic42');
  assert.deepEqual(await name.evaluate((node) => ({
    active: node === document.activeElement, caret: node.selectionStart,
    ring: getComputedStyle(node).outlineStyle,
  })), { active: true, caret: 11, ring: 'solid' });
  await click(p, '取消');
  await saved(p);
  const search = p.locator('#search');
  await search.tap();
  assert.equal(await search.evaluate((node) =>
    node === document.activeElement && getComputedStyle(node.parentElement).boxShadow !== 'none'), true);
  await search.evaluate((node) => node.blur());
  await row.tap();
  const detail = p.getByRole('dialog', { name: machineTitle, exact: true });
  await assertEquipmentManagement(p);
  const remove = detail.getByRole('button', { name: '删除器械', exact: true });
  await remove.focus();
  await assertNoFocusRing(remove);
  const triggerBox = await remove.boundingBox();
  await p.keyboard.press('Enter');
  const confirmation = detail.locator('.inline-equipment-editor');
  const confirmDelete = confirmation.getByRole('button', { name: '确认删除器械', exact: true });
  await confirmDelete.waitFor();
  const confirmBox = await confirmDelete.boundingBox();
  assert(triggerBox && confirmBox && confirmBox.x + confirmBox.width < triggerBox.x,
    'Repeated taps at the delete trigger must not reach the confirmation');
  assert.equal(await p.locator('dialog[open]').count(), 1);
  const cancel = confirmation.getByRole('button', { name: '取消', exact: true });
  await assertNoFocusRing(cancel);
  await p.keyboard.press('Enter');
  await confirmation.waitFor({ state: 'detached' });
  await assertNoFocusRing(remove);
  await p.keyboard.press('Escape');
  await saved(p);
  assert.equal(await p.locator('#rows .row').count(), 5);
  await context.close();
}

async function scrollIsolation() {
  const context = await testDevice(browser, options);
  const p = await open(context);
  const source = fixture(56);
  source.data.equipment[0].name = '超长器械标题'.repeat(40);
  source.data.actions[0].variant = '— Chest Fly / — Reverse Fly';
  source.data.actions[1].variant = ' \t—  ';
  for (const action of source.data.actions) action.notes = '长备注\n'.repeat(80);
  await openBackup(p);
  await pick(p, Buffer.from(await (await pack(source)).arrayBuffer()));
  await click(p, '确认导入');
  await saved(p);
  const content = p.locator('#content');
  const dock = p.locator('.dock');
  const top = () => p.locator('dialog[open]').last();
  const offset = () => content.evaluate((node) => node.scrollTop);
  const assertShell = async () => {
    const r = await content.evaluate((node) => ({
      dock: document.querySelector('.dock').getBoundingClientRect().toJSON(),
      content: node.getBoundingClientRect().toJSON(),
      clearance: parseFloat(getComputedStyle(node).scrollPaddingBottom),
      viewportBottom: visualViewport.offsetTop + visualViewport.height,
      width: visualViewport.width,
      documentScroll: window.scrollY,
    }));
    assert.equal(r.documentScroll, 0);
    assert(Math.abs(r.dock.bottom - r.viewportBottom) <= 2);
    assert(Math.abs(r.content.bottom - r.viewportBottom) <= 2);
    assert(Math.abs(r.content.bottom - r.clearance - r.dock.top) <= 2);
    assert(r.dock.left >= 0 && r.dock.right <= r.width + 1);
  };
  const assertSheet = async () => {
    const r = await top().evaluate((node) => ({
      sheet: node.getBoundingClientRect().toJSON(),
      bottom: visualViewport.offsetTop + visualViewport.height,
      width: visualViewport.width,
    }));
    assert(r.sheet.top >= -1 && r.sheet.bottom <= r.bottom + 2);
    assert(r.sheet.left >= 0 && r.sheet.right <= r.width + 1);
    assert.equal(await dock.isVisible(), false);
    assert.equal(await content.evaluate((node) => getComputedStyle(node).overflowY), 'hidden');
  };
  const settle = () => p.evaluate(() => new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(resolve))));
  // The list paints behind the glass, but its final action must scroll
  // entirely clear of the dock and be reachable without a second gesture.
  await p.setViewportSize({ width: 440, height: 956 });
  await settle();
  await assertShell();
  const end = await content.evaluate((node) => {
    const bar = getComputedStyle(document.querySelector('nav'));
    const blur = bar.backdropFilter || bar.webkitBackdropFilter;
    const supported = CSS.supports('backdrop-filter', 'blur(1px)') || CSS.supports('-webkit-backdrop-filter', 'blur(1px)');
    const reduced = matchMedia('(prefers-reduced-transparency: reduce)').matches;
    const last = node.querySelector('#rows .row:last-child');
    node.scrollTop = node.scrollHeight;
    const r = last.getBoundingClientRect();
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    const gap = document.querySelector('.dock').getBoundingClientRect().top - r.bottom;
    node.scrollTop = 0;
    return { gap, reachable: last.contains(hit), blur, expected: supported && !reduced };
  });
  assert.equal(!!end.blur?.includes('blur('), end.expected, 'use glass when supported, including WebKit without the media query');
  assert(end.reachable && end.gap >= 0, 'last library row must clear the floating dock');
  for (const [width, height] of [[320,568],[844,390],[1024,768],[390,844]]) {
    await p.setViewportSize({ width, height });
    await settle();
    await assertShell();
    await p.locator('#filters').getByRole('button', { name: '品牌', exact: true }).tap();
    await assertSheet();
    // A tap at the top dismisses the picker but must not hit the library or apply a filter.
    await p.touchscreen.tap(2, 2);
    await saved(p);
    const brandFilter = p.locator('#filters').getByRole('button', { name: '品牌', exact: true });
    assert.equal(await brandFilter.isVisible(), true);
    await brandFilter.tap();
    await p.keyboard.press('Escape');
    await saved(p);
    await toMore(p);
    await assertShell();
    await toLibrary(p);
  }

  await p.locator('#filters').getByRole('button', { name: '品牌', exact: true }).tap();
  await click(p, 'A');
  await p.locator('#search').fill('测试');
  await p.locator('#search').evaluate((node) => node.blur());
  const startDock = await dock.boundingBox();
  if (engine === chromium) {
    const cdp = await context.newCDPSession(p);
    await cdp.send('Input.dispatchTouchEvent', { type:'touchStart', touchPoints:[{x:190,y:680}] });
    for (const y of [620, 555, 475, 395, 315, 235]) {
      await cdp.send('Input.dispatchTouchEvent', { type:'touchMove', touchPoints:[{x:190,y}] });
    }
    await cdp.send('Input.dispatchTouchEvent', { type:'touchEnd', touchPoints:[] });
    await p.waitForFunction(() => document.querySelector('#content').scrollTop > 0);
    await cdp.detach();
    // A trusted CDP swipe may keep flinging after touchEnd. Capture the
    // list position only after momentum, before testing dialog isolation.
    await content.evaluate((node) => new Promise((resolve) => {
      let previous = node.scrollTop, stableFrames = 0;
      function settleSwipe() {
        const top = node.scrollTop;
        stableFrames = top === previous ? stableFrames + 1 : 0;
        previous = top;
        if (stableFrames >= 12) resolve();
        else requestAnimationFrame(settleSwipe);
      }
      requestAnimationFrame(settleSwipe);
    }));
  } else {
    // Playwright's mobile WebKit exposes taps but neither synthetic wheel nor swipe.
    await content.evaluate((node) => { node.scrollTop = 850; });
    await p.waitForFunction(() => document.querySelector('#content').scrollTop > 0);
  }
  assert.deepEqual(await dock.boundingBox(), startDock);
  const row = p.locator('#rows .row').nth(12);
  // An intersecting row can be hidden behind the sticky filters. locator.tap()
  // would scroll it a second time, before pointerdown, invalidating a snapshot
  // taken before the actual gesture. Tap an explicitly visible hit target.
  const hit = await row.evaluate((node) => {
    node.scrollIntoView({ block: 'center', behavior: 'instant' });
    const rect = node.getBoundingClientRect();
    const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
    return { x, y, visible: node.contains(document.elementFromPoint(x, y)) };
  });
  assert(hit.visible, 'scroll isolation requires an unobscured row');
  const before = await offset();
  assert(before > 200);
  await p.touchscreen.tap(hit.x, hit.y);
  await assertSheet();
  const parent = top();
  const parentElement = await parent.elementHandle();
  const action = parent.getByRole('button', {name:'＋ 添加用法',exact:true});
  await action.tap();
  await assertSheet();
  assert.equal(await top().getByText('所属健身房', { exact:true }).count(), 0);
  assert.equal(await p.locator('dialog[open]').count(), 1);
  await p.setViewportSize({ width:390, height:360 });
  await settle();
  await assertSheet();
  await top().getByLabel('动作备注', { exact:true }).tap();
  await assertSheet();
  await p.setViewportSize({ width:390, height:844 });
  await settle();
  await click(p, '取消');
  assert.equal(await p.locator('dialog[open]').count(), 1);
  assert.equal(await parentElement.evaluate((node) => node.isConnected), true);
  for (const edge of [0, 'bottom']) {
    await top().evaluate((node, edge) => { node.scrollTop = edge === 'bottom' ? node.scrollHeight : 0; }, edge);
    const rect = await top().boundingBox();
    await p.mouse.move(rect.x + 12, rect.y + rect.height / 2);
    if (engine === chromium) await p.mouse.wheel(0, edge === 'bottom' ? 1200 : -1200);
    else await p.keyboard.press(edge === 'bottom' ? 'PageDown' : 'PageUp');
    await settle();
    assert.equal(await offset(), before);
    await p.touchscreen.tap(2, Math.floor(rect.y + rect.height - 3));
    assert.equal(await top().isVisible(), true);
  }
  await click(p, '关闭');
  await saved(p);
  assert.equal(await offset(), before);
  assert.equal(await p.locator('#search').inputValue(), '测试');
  assert.equal(await p.locator('#filters .selected .clip').innerText(), 'A');
  assert.deepEqual(await dock.boundingBox(), startDock);

  await click(p, '全部清除');
  const special = p.locator('[data-equipment-id="e0"]');
  assert.equal(await special.locator('.sub').innerText(), 'Chest Fly / Reverse Fly / 对握');
  await special.tap();
  await assertSheet();
  assert.equal(await top().getByRole('heading', { name:'Chest Fly / Reverse Fly 胸 · 默认' }).count(), 1);
  assert.equal(await top().locator('.detail-actions > .action').count(), 2);
  assert.equal(await top().locator('.equipment-meta').evaluate((node) => node.open), false);
  await top().getByRole('button',{ name:'编辑用法', exact:true }).first().tap();
  assert.equal(await input(p,'动作变式（可选）').inputValue(),'— Chest Fly / — Reverse Fly');
  assert.equal(await top().getByText('所属健身房', { exact:true }).count(), 0);
  await click(p, '保存');
  await savedInline(p);
  const ornamental = p.locator('[data-equipment-id="e1"]');
  assert.equal(await ornamental.locator('.sub').count(), 0);
  await ornamental.tap();
  assert.equal(await top().getByRole('heading', { name: '主练 · 肩', exact: true }).count(), 1);
  await top().getByRole('button', { name: '编辑用法', exact: true }).tap();
  assert.equal(await input(p, '动作变式（可选）').inputValue(), source.data.actions[1].variant);
  await click(p, '取消');
  await click(p, '关闭');
  const { snapshot: { data: after }, bytes } = await exportBackup(p);
  const rawActions = JSON.parse(Buffer.from(unzipSync(bytes)['data/actions.json']).toString('utf8'));
  assert.equal(rawActions[0].variant, source.data.actions[0].variant);
  assert.equal(rawActions[1].variant, source.data.actions[1].variant);
  assert.deepEqual(after.gym_equipment, source.data.gym_equipment);
  await context.close();
}

async function eraseLibrary() {
  const context = await testDevice(browser, options);
  let p = await open(context);
  const expected = JSON.parse(await readFile(new URL('production-6365c80.expected.json', historicalDir),'utf8'));
  const converted = await frozenCatalog(new URL('production-6365c80.zip.b64', historicalDir), expected);
  const old = await catalogZIP(converted);
  await openBackup(p);
  await pick(p, old);
  await click(p, '确认导入');
  await saved(p);
  const stale = await open(context);
  const begin = (page) => observedBrowserStep(page, 'open erase confirmation', async () => {
    await toMore(page);
    const more = page.locator('#settings-view');
    await more.waitFor({ state: 'visible' });
    await more.getByRole('button', { name: '抹掉全部数据', exact: true }).click();
    await page.getByRole('dialog', { name: '抹掉全部数据', exact: true })
      .getByRole('button', { name: '继续', exact: true }).click();
    const dialog = page.getByRole('dialog', {name:'确认抹掉全部数据'});
    assert.equal(await dialog.locator('h2').evaluate((node) => node === document.activeElement), true);
    return dialog;
  });
  const raw = (page, addOrphans = false) => page.evaluate(async (inject) => {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open('repfolio');
      req.onerror = reject;
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction(['state','media'], inject ? 'readwrite' : 'readonly');
        const state = tx.objectStore('state');
        const media = tx.objectStore('media');
        if (inject) {
          state.put({hidden:true}, 'unused-metadata');
          media.put({bytes:new Uint8Array([1,2,3]).buffer,type:'image/png'}, 'media/orphan.png');
        }
        const record = state.get('current');
        const stateKeys = state.getAllKeys();
        const mediaKeys = media.getAllKeys();
        tx.oncomplete = () => {
          db.close();
          resolve({ record:record.result, stateKeys:stateKeys.result, mediaKeys:mediaKeys.result });
        };
        tx.onabort = reject;
      };
    });
  }, addOrphans);

  const before = await raw(p);
  const phrase = '抹掉全部数据';
  const first = await begin(p);
  const entry = first.getByRole('textbox');
  const eraseAction = first.getByRole('button',{name:phrase,exact:true});
  const cannotErase = async () => {
    assert.equal(await eraseAction.isEnabled(), false);
    await eraseAction.evaluate(node => node.click());
    assert.deepEqual(await raw(p), before);
  };
  await cannotErase();
  for (const wrong of ['抹掉', phrase + ' ']) {
    await entry.fill(wrong);
    await cannotErase();
  }
  await entry.fill(phrase);
  assert.equal(await eraseAction.isEnabled(),true);
  await entry.press('Enter');
  assert.deepEqual(await raw(p),before);
  await entry.evaluate(node => node.dispatchEvent(new Event('compositionstart')));
  await cannotErase();
  await entry.evaluate(node => node.dispatchEvent(new Event('compositionend')));
  assert.equal(await eraseAction.isEnabled(),true);
  // Recheck at activation; even a stale enabled DOM state cannot authorize a write.
  await entry.evaluate(node => { node.value = ''; });
  await eraseAction.evaluate(node => node.click());
  assert.deepEqual(await raw(p),before);
  await entry.fill(phrase);
  await p.keyboard.press('Escape');
  await first.waitFor({state:'hidden'});
  const warning = p.getByRole('dialog',{name:phrase,exact:true});
  await warning.getByRole('button',{name:'继续',exact:true}).tap();
  assert.equal(await entry.inputValue(),'');
  await cannotErase();
  await entry.fill(phrase);
  await click(p, '取消');
  await click(p, '取消');
  assert.deepEqual(await raw(p), before);

  await begin(p);
  await stale.bringToFront();
  await stale.locator('[data-equipment-id="e0"]').tap();
  await stale.getByRole('button',{name:'编辑用法',exact:true}).first().click();
  await input(stale,'动作备注').fill('另一窗口的新资料');
  await click(stale,'保存');
  await savedInline(stale);
  const newer = await raw(stale);
  await p.bringToFront();
  await p.getByRole('dialog',{name:'确认抹掉全部数据'}).getByRole('textbox').fill(phrase);
  await click(p, '抹掉全部数据');
  await p.getByText('资料已在其他窗口更新',{exact:false}).waitFor();
  assert.deepEqual(await raw(p), newer);
  await p.close();
  p = await open(context);
  await stale.bringToFront();
  await stale.locator('[data-equipment-id="e0"]').tap();
  await stale.getByRole('button',{name:'编辑用法',exact:true}).first().click();
  await input(stale,'动作备注').fill('抹掉后不能复活资料');
  const populated = await raw(p, true);
  assert(populated.mediaKeys.includes('media/orphan.png'));
  const confirm = await begin(p);
  assert.equal(await confirm.getByRole('textbox').inputValue(),'');
  // Abort a write after its state clear is queued. Neither store may change
  // and a retry requires a fresh phrase.
  await p.evaluate(() => {
    const original = IDBObjectStore.prototype.clear;
    IDBObjectStore.prototype.clear = function () {
      const req = original.call(this);
      if (this.name === 'media') {
        IDBObjectStore.prototype.clear = original;
        req.addEventListener('success', () => this.transaction.abort(), {once:true});
      }
      return req;
    };
  });
  await confirm.getByRole('textbox').fill(phrase);
  await confirm.getByRole('button',{name:phrase,exact:true}).tap();
  await confirm.getByText(/保存失败/).waitFor();
  assert.deepEqual(await raw(p), populated);
  assert.equal(await confirm.getByRole('textbox').inputValue(),'');
  assert.equal(await confirm.getByRole('button',{name:phrase,exact:true}).isEnabled(),false);
  await confirm.getByRole('textbox').fill(phrase);
  // Two input events in the same task cannot produce two commits.
  await confirm.getByRole('button',{name:'抹掉全部数据',exact:true}).evaluate((node) => {
    node.click();
    node.click();
  });
  await saved(p);
  const cleared = {
    record: {revision:newer.record.revision + 1, data:empty()},
    stateKeys:['current'],mediaKeys:[],
  };
  assert.deepEqual(await raw(p), cleared);
  await observedBrowserStep(stale, 'reject stale save and dismiss the inline editor sheet', async () => {
    await click(stale, '保存');
    await stale.getByText('资料已在其他窗口更新',{exact:false}).waitFor();
    const dialogs = stale.locator('dialog[open]');
    assert.equal(await dialogs.count(), 1);
    await stale.keyboard.press('Escape');
    await saved(stale);
  });
  await (await begin(stale)).getByRole('textbox').fill(phrase);
  await click(stale, '抹掉全部数据');
  await stale.getByText('资料已在其他窗口更新',{exact:false}).waitFor();
  assert.deepEqual(await raw(stale), cleared);
  await stale.close();

  await p.close();
  await disconnect(context);
  p = await open(context);
  assert.deepEqual(await raw(p), cleared);
  await openBackup(p);
  assert.equal(await input(p, '导入 ZIP').isEnabled(), true);
  await pick(p, old);
  await click(p, '确认导入');
  await saved(p);
  const restored = await exportBackup(p);
  assert.deepEqual(restored.snapshot.data, converted.data);
  const zipped = unzipSync(restored.bytes);
  for (const [path, digest] of Object.entries(expected.media)) assert.equal(sha256(zipped[path]), digest);
  await context.close();
  networkDown = false;
}

async function gymOnlyShortcut() {
  const context = await testDevice(browser, options);
  const p = await open(context);
  const source = { data: { version, equipment: [], actions: [],
    gyms: [{ id: 'g-only', name: '合成场馆' }], gym_equipment: [] }, media: new Map() };
  assert.equal(await p.locator('#backup').count(), 1);
  assert.equal(await p.locator('#backup').isVisible(), false);
  await openBackup(p);
  await pick(p, Buffer.from(await (await pack(source)).arrayBuffer()));
  await click(p, '确认导入');
  await saved(p);
  assert.equal(await p.locator('#backup').count(), 1);
  assert.equal(await p.locator('#backup').isVisible(), false);
  await openBackup(p);
  assert.equal(await input(p, '导入 ZIP').isEnabled(), false);
  assert.equal(await button(p, '生成完整备份').isEnabled(), true);
  await click(p, '关闭');
  await toLibrary(p);
  await p.locator('#filters').getByRole('button', { name: '健身房', exact: true }).click();
  assert.equal(await button(p, '合成场馆').isVisible(), true);
  assert.equal(await button(p, '管理健身房').count(), 0);
  await click(p, '取消');
  assert.deepEqual((await exportBackup(p)).snapshot.data, source.data);
  await context.close();
}

async function createFlow(width = 320) {
  const context = await testDevice(browser, { ...options, viewport: { width, height: 844 } });
  const p = await open(context);
  const panel = p.locator('dialog[open]').last();
  const select = (type) => panel.locator('.create-type').filter({ hasText: new RegExp('^' + type + '$') }).tap();
  const show = (label) => panel.getByLabel(label, { exact: true }).filter({ visible: true });
  const noHeadings = (view = panel) => view.getByText(/^(动作资料|器械资料|动作详情|用法)$/).count();
  async function fields(expected, gapLimit = 38) {
    assert.equal(await noHeadings(), 0);
    const used = panel.locator('fieldset:not([hidden]) :is(input:not([type=radio]):not([type=file]),select,textarea)');
    assert.deepEqual(await used.evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-label'))), expected);
    assert.equal(await panel.locator('fieldset[hidden]:not([disabled])').count(), 0);
    assert.equal(await panel.evaluate(n=>n.scrollWidth<=n.clientWidth+1), true);
    const gap = await panel.evaluate(n=>n.querySelector('fieldset:not([hidden]) .field').getBoundingClientRect().top
      - n.querySelector('.create-type-row').getBoundingClientRect().bottom);
    assert(gap>=8 && gap<=gapLimit, 'unheaded first field gap: '+gap);
    const dividers = await panel.locator('.create-mode-fields:not([hidden])').evaluateAll(groups =>
      groups.map(node=>parseFloat(getComputedStyle(node).borderBlockStartWidth)).filter(Boolean));
    assert.deepEqual(dividers, expected.includes('器械名称') && expected.includes('主力部位') ? [1] : []);
  }
  async function shot(label, lower = false) {
    if (!process.env.REPFOLIO_CREATE_SHOTS) return;
    await panel.evaluate((n,lower)=>{ n.scrollTop=lower ? n.scrollHeight : 0; },lower);
    await p.locator('#message:empty').waitFor({state:'attached'});
    await p.screenshot({path:process.env.REPFOLIO_CREATE_SHOTS+'/'+label+'-'+browser.browserType().name()+'-'+width+'.png'});
  }
  try {
    await click(p, '新建');
    assert.deepEqual(await panel.locator('.create-type span').allTextContents(),
      ['哑铃', '杠铃', '史密斯', '绳索', '器械', '其他']);
    assert.equal(await panel.locator('input[type=radio]:checked').count(), 0);
    assert.equal(await button(panel, '保存').isDisabled(), true);
    const saveColors = () => button(panel, '保存').evaluate(node => {
      const style = getComputedStyle(node);
      return [style.color, style.backgroundColor, style.backgroundImage];
    });
    const inactive = await saveColors();
    for (const [i, caption] of ['哑铃', '杠铃', '史密斯', '其他'].entries()) {
      if (i) await click(p, '新建');
      await select(caption);
      await fields(['动作名称','主力部位','动作备注']);
      if (!i) {
        assert.notDeepEqual(await saveColors(), inactive, 'Save changes appearance when a type enables it');
        await shot('dumbbell-new');
        await show('动作名称').focus();
        assert.equal(await show('动作名称').evaluate(n=>document.activeElement===n), true);
        await p.keyboard.insertText('键盘暂存');
        assert.equal(await show('动作名称').inputValue(),'键盘暂存');
        await show('动作名称').fill('');
        await p.touchscreen.tap(8,12);
        assert.equal(await panel.count(), 1, 'only explicit Cancel can close this form');
      }
      assert.equal(await show('品牌').count(), 0);
      assert.equal(await show('型号').count(), 0);
      assert.equal(await show('器械名称').count(), 0);
      assert.equal(await panel.locator('fieldset:not([hidden]) input[type=file]').count(), 1);
      await click(panel, '保存');
      assert.equal(await show('动作名称').evaluate((input) => input.validity.valueMissing), true);
      await show('动作名称').fill(caption + '合成动作');
      await show('主力部位').selectOption('core');
      await show('动作备注').fill('原文备注');
      assert.equal(await panel.evaluate((node) => node.scrollWidth <= node.clientWidth), true);
      await click(panel, '保存');
      await saved(p);
    }
    await click(p, '新建');
    await select('器械');
    await fields(['器械名称','品牌','型号','用法名称（可选）','主力部位','动作备注']);
    const useName = show('用法名称（可选）');
    await panel.getByRole('group', {name:'默认动作',exact:true}).waitFor();
    assert.equal(await useName.getAttribute('placeholder'),'如正握、对握');
    await shot('equipment-new-top');
    await shot('equipment-new-fields',true);
    const machineName = 'Synthetic Selection Series Long Shoulder Press';
    await show('器械名称').fill(machineName);
    await show('品牌').fill('合成品牌');
    await show('型号').fill('X-1');
    await useName.fill('  正握  ');
    await show('主力部位').selectOption('chest');
    await show('动作备注').fill('默认动作备注');
    await select('哑铃');
    assert.equal(await useName.count(),0);
    assert.equal(await show('动作备注').inputValue(),'');
    assert.equal(await show('主力部位').inputValue(),'');
    await show('动作备注').fill('独立草稿');
    await select('绳索');
    await panel.getByRole('heading', {name:'新建 Cable Station', exact:true}).waitFor();
    await fields(['器械名称','品牌','型号']);
    await shot('cable-new');
    assert.equal(await show('器械名称').inputValue(), 'Cable Station');
    assert.equal(await show('品牌').inputValue(), '');
    assert.equal(await show('型号').inputValue(), '');
    assert.equal(await show('主力部位').count(), 0);
    await select('器械');
    assert.equal(await show('器械名称').inputValue(), machineName);
    assert.equal(await useName.inputValue(),'  正握  ');
    assert.equal(await show('动作备注').inputValue(),'默认动作备注');
    assert.equal(await show('主力部位').inputValue(),'chest');
    await click(panel, '保存');
    await saved(p);
    const { snapshot } = await exportBackup(p);
    assert.equal(snapshot.data.equipment.length, 1);
    assert.equal(snapshot.data.equipment[0].type, 'equipment');
    assert.equal(snapshot.data.equipment[0].brand, '合成品牌');
    assert.equal(snapshot.data.actions.length, 5);
    const defaults = snapshot.data.actions.find((a) => a.id === snapshot.data.equipment[0].default_action_id);
    assert.equal(defaults.equipment_id, snapshot.data.equipment[0].id);
    assert.equal(defaults.variant,'正握');
    assert.equal(defaults.notes,'默认动作备注');
    assert(snapshot.data.actions.filter(a=>a.equipment_id===null).every(a=>!Object.hasOwn(a,'variant')));
    assert.equal(Object.hasOwn(defaults, 'type'), false);
    assert.deepEqual(snapshot.data.actions.slice(0, 4).map((a) => a.type),
      ['dumbbell', 'barbell', 'smith', 'other']);
    assert(snapshot.data.actions.slice(0, 4).every((a) => a.notes === '原文备注' && a.equipment_id === null));
    const machine = p.locator('#rows [data-equipment-id="' + snapshot.data.equipment[0].id + '"]');
    assert.equal(await p.locator('#rows .title .note, #rows [aria-label="有备注"]').count(),0);
    const title = machine.locator('.title');
    assert.equal(await title.textContent(),'合成品牌 ' + machineName);
    const wraps = await title.evaluate(n=>{
      const range = document.createRange();
      range.selectNodeContents(n.lastChild);
      return new Set([...range.getClientRects()].map(r=>Math.round(r.top))).size;
    });
    assert(wraps > 1,'noted machine label wraps naturally without a marker');
    assert.deepEqual(await title.evaluate(n => [...n.children].map(child => child.className)), ['library-brand']);
    assert.equal(await title.locator('.library-brand').evaluate(n => getComputedStyle(n).display), 'block');
    if(process.env.REPFOLIO_CREATE_SHOTS) await machine.screenshot({
      path:process.env.REPFOLIO_CREATE_SHOTS+'/noted-row-'+browser.browserType().name()+'-'+width+'.png',
    });
    await machine.tap();
    await panel.getByText('默认动作备注',{exact:true}).waitFor();
    await panel.getByRole('heading',{name:/^正握/}).waitFor();
    await panel.getByText('器械资料',{exact:true}).waitFor();
    await click(p,'编辑器械');
    await panel.getByRole('heading',{name:'编辑器械',exact:true}).waitFor();
    assert.equal(await noHeadings(panel.locator('.equipment-identity-editor')),0);
    await show('器械名称').fill('未保存器械名');
    await p.touchscreen.tap(8,12);
    assert.equal(await show('器械名称').inputValue(),'未保存器械名');
    await click(p,'取消');
    await panel.getByText('器械资料',{exact:true}).waitFor();
    await click(p,'关闭');
    await p.locator('#rows .row').filter({hasText:'哑铃合成动作'}).tap();
    await click(p,'编辑动作');
    await panel.getByRole('heading',{name:'编辑动作',exact:true}).waitFor();
    assert.equal(await noHeadings(),0);
    await show('动作备注').fill('已编辑备注');
    await shot('dumbbell-edit');
    await click(p,'保存');
    await saved(p);

    await click(p,'新建');
    await select('器械');
    await useName.fill('不能进入绳索的草稿');
    await select('绳索');
    await fields(['器械名称','品牌','型号']);
    await show('器械名称').fill('合成 Cable Station');
    await click(p,'保存');
    await saved(p);
    const last=(await exportBackup(p)).snapshot.data;
    assert.equal(last.equipment.length,2);
    assert.equal(last.actions.length,5);
    assert.equal(last.equipment.find(e=>e.type==='cable').name,'合成 Cable Station');
    assert.equal(last.equipment.find(e=>e.type==='equipment').name,machineName);
    assert.equal(last.actions.find(e=>e.type==='dumbbell').notes,'已编辑备注');
    console.log('compact create/edit: named fields, native keyboard and required validation, safe dismissal, exact saved types at '+width);
  } finally { await context.close(); }
}

async function conflictsAndSeed() {
  const context = await testDevice(browser, options);
  const p = await open(context);
  const source = fixture();
  source.manifest.kind = 'seed';
  const bytes = Buffer.from(await (await pack(source)).arrayBuffer());
  const otherEmpty = await open(context);
  await openBackup(otherEmpty);
  await pick(otherEmpty, bytes);
  await button(otherEmpty, '确认导入').waitFor();
  await openBackup(p);
  await pick(p, bytes);
  await click(p, '确认导入');
  await saved(p);
  await click(otherEmpty, '确认导入');
  await otherEmpty.getByText('资料已在其他窗口更新', { exact: false }).waitFor();
  await otherEmpty.close();
  const stale = await open(context);
  await p.locator('#rows .row').first().click();
  await p.getByRole('button', { name:'编辑用法', exact:true }).first().click();
  await input(p, '动作备注').fill('已确认备注');
  await click(p, '保存');
  await savedInline(p);
  await stale.locator('#rows .row').first().click();
  await stale.getByRole('button', { name:'编辑用法', exact:true }).first().click();
  await input(stale, '动作备注').fill('旧窗口');
  await click(stale, '保存');
  await stale.getByText('资料已在其他窗口更新', { exact: false }).waitFor();
  await openBackup(p);
  assert.equal(await input(p, '导入 ZIP').isEnabled(), false);
  await p.getByText('本机已有资料，只能在空白库导入。', { exact: false }).waitFor();
  await p.reload();
  await click(p.locator('nav'), '动作');
  await p.locator('#rows .row').first().click();
  assert.equal(await p.locator('.copy').first().textContent(), '已确认备注');
  await context.close();
}
async function lifecycle() {
  // Explicit private-cache leg; the installed-device test exercises disk CacheStorage.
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
  await openBackup(p);
  await pick(p, Buffer.from(await (await pack(fixture())).arrayBuffer()));
  await click(p, '确认导入');
  await saved(p);
  const rows = () => p.locator('#rows .row');
  assert.equal(await rows().count(), 5);
  await p.locator('#search').evaluate((node) => {
    node.dispatchEvent(new CompositionEvent('compositionstart'));
    node.value = '未完成';
    node.dispatchEvent(new Event('input'));
  });
  assert.equal(await rows().count(), 5);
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
  assert.equal(await p.locator('#backup').count(), 1);
  assert.equal(await p.locator('#backup').isVisible(), false);
  const filteredExport=(await exportBackup(p)).snapshot;
  assert.deepEqual(filteredExport.data,fixture().data);
  assert.equal(filteredExport.media.size,1);
  assert.equal(await rows().count(),1);
  await click(p, '全部清除');
  await rows().first().click();
  await click(p, '编辑所在健身房');
  assert.equal(await p.locator('dialog[open] input[value="g"]').isChecked(), true);
  await click(p, '取消');
  await assertEquipmentManagement(p);
  await click(p, '编辑器械');
  assert.equal(await p.locator('dialog[open]').getByRole('checkbox').count(), 0);
  assert.equal(await p.locator('dialog[open]').getByText('新健身房名称',{exact:true}).count(),0);
  await click(p,'保存');
  await savedInline(p);
  assert.deepEqual((await exportBackup(p)).snapshot.data.gym_equipment,fixture().data.gym_equipment);
  await rows().first().click();
  assert.equal(await p.getByText('暂无备注').count(), 0);
  const long = ' 多行\n座椅 <b> & 🏋️\n' + '中文'.repeat(2500) + ' ';
  await p.getByRole('button', { name:'编辑用法', exact:true }).first().click();
  await input(p, '动作备注').fill(long);
  await click(p, '保存');
  await savedInline(p);
  await p.close();
  await disconnect(context);
  p = await open(context);
  await rows().first().click();
  assert.deepEqual(await p.locator('.copy').allTextContents(), [long, '另一个动作']);
  await p.getByRole('button', { name: '编辑用法' }).first().click();
  await click(p, '清空备注');
  await click(p, '取消');
  await click(p, '关闭');
  await rows().first().click();
  await p.getByRole('button', { name: '编辑用法' }).first().click();
  assert.equal(await input(p, '动作备注').inputValue(), long);
  await input(p, '动作备注').fill('更新\n值');
  await click(p, '保存');
  await savedInline(p);
  const { bytes, snapshot } = await exportBackup(p);
  assert.equal(snapshot.data.actions[0].notes, '更新\n值');
  assert.deepEqual(snapshot.data.actions[0].future, [1, 2]);
  assert.equal(snapshot.data.actions.at(-1).notes, '另一个动作');
  await rows().first().click();
  await p.getByRole('button', { name: '编辑用法' }).first().click();
  await click(p, '清空备注');
  await click(p, '保存');
  await savedInline(p);
  await p.reload();
  await click(p.locator('nav'), '动作');
  await p.waitForSelector('#search:enabled');
  const cleared = await exportBackup(p);
  assert.equal(cleared.snapshot.data.actions[0].notes, '');
  await openBackup(p);
  assert.equal(await input(p, '导入 ZIP').isEnabled(), false);
  await click(p, '关闭');
  assert.deepEqual((await exportBackup(p)).snapshot.data, cleared.snapshot.data);
  await toLibrary(p);

  networkDown = false;
  let peerContext = context;
  let persistedRevision;
  if (engine === webkit) {
    const disk = await installedWebKitPeerSource(cleared);
    peerContext = disk.context;
    p = disk.page;
    persistedRevision = disk.revision;
    await context.close();
  }
  const peer = await open(peerContext);
  // The restored copy belongs to an independent device. On WebKit also give
  // it a different browser process, not merely a context, so opening the
  // second device cannot interrupt the original device's local transport.
  const restoreBrowser = engine === webkit
    ? await webkit.launch({ executablePath: process.env.BROWSER_PATH || undefined }) : browser;
  const fresh = await restoreBrowser.newContext(options);
  const clean = await open(fresh);
  await openBackup(clean);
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

  // Open the peer while connected, just as for concurrent editing. Then
  // disconnect, close the peer, and verify the original can still save offline.
  // The independent gym and association tests exercise full cold-start offline
  // navigation; this separately guards writes after a same-profile tab closes.
  // Keep the restored device alive through this check; don't warm or
  // reconnect the source while asserting the save after the peer is closed.
  if (engine === webkit) {
    assert.deepEqual(peerContext.pages(), [p, peer]);
    assert.equal(await p.locator('#library-view').isVisible(), true);
    assert.equal(await peer.locator('#library-view').isVisible(), true);
    assert.deepEqual([new URL(p.url()).origin, new URL(peer.url()).origin],
      [new URL(base).origin, new URL(base).origin]);
    assert.deepEqual(await Promise.all([catalogRevision(p), catalogRevision(peer)]),
      [persistedRevision, persistedRevision]);
  }
  await disconnect(peerContext);
  if (engine === webkit) await assertPeerOriginDisconnected();
  await peer.close();
  await observedBrowserStep(p, 'save additional machine after closing same-profile tab', async () => {
    await p.locator('#library-view:not([hidden]) #add').click();
    await chooseMachine(p);
    const editor = p.getByRole('dialog', { name: '新建器械', exact: true });
    const name = editor.getByLabel('器械名称', { exact: true }).filter({ visible: true });
    await name.fill('额外器械');
    await editor.getByLabel('主力部位', { exact: true }).selectOption('chest');
    assert.equal(await name.inputValue(), '额外器械');
    await editor.getByRole('button', { name: '保存', exact: true }).click();
    await saved(p);
    await p.locator('#rows').getByText('额外器械', { exact: true }).waitFor();
    if (engine === webkit) {
      assert.equal(await p.locator('#rows').getByText('额外器械', { exact: true }).count(), 1);
      assert.equal(await catalogRevision(p), persistedRevision + 1);
    }
  });
  await p.locator('#rows').getByText('额外器械', { exact: true }).click();
  assert.equal(await p.locator('dialog[open]').getByRole('button',{name:'备份与恢复',exact:true}).count(),0);
  await click(p, '＋ 添加用法');
  assert.equal(await p.getByText('所属健身房', { exact: true }).count(), 0);
  await input(p, '用法名称').fill('单侧');
  await click(p, '保存');
  await savedInline(p);
  await p.locator('#rows').getByText('额外器械', { exact: true }).click();
  await p.getByRole('button', { name: '编辑用法', exact: true }).last().click();
  await click(p, '删除用法');
  assert.equal(await p.locator('dialog[open]').count(), 1);
  await click(p, '取消');
  await click(p, '取消');
  await click(p, '关闭');
  assert.equal(await rows().count(), 6);
  await p.locator('#rows').getByText('额外器械', { exact: true }).click();
  await assertEquipmentManagement(p);
  await click(p, '删除器械');
  await click(p, '确认删除器械');
  await saved(p);
  assert.equal(await rows().count(), 5);
  const remaining=(await exportBackup(p)).snapshot;
  assert.deepEqual(remaining.data.gyms,fixture().data.gyms);
  assert.deepEqual(remaining.data.gym_equipment,fixture().data.gym_equipment);
  if (engine === webkit) {
    assert.equal(await catalogRevision(p), persistedRevision + 3); // create, add a use, then delete
    assert.equal(await p.locator('#rows').getByText('额外器械', { exact: true }).count(), 0);
  }
  await peerContext.close();
  await fresh.close();
  if (restoreBrowser !== browser) await restoreBrowser.close();
  networkDown = false;
}
async function gymOnlyStorageEdit() {
  const context = await testDevice(browser, options);
  try {
    const p = await open(context);
    const original = { id: 'synthetic-local-gym', name: '本地场馆', city: '旧城市', notes: '旧备注',
      extension: { keep: 7 }, cover_image: null };
    const source = { data: { ...empty(), gyms: [original] }, media: new Map() };
    await openBackup(p);
    await pick(p, Buffer.from(await (await pack(source)).arrayBuffer()));
    await click(p, '确认导入');
    await saved(p);
    await p.locator('#open-gyms').click();
    await p.locator('[data-gym-id="synthetic-local-gym"]').click();
    await click(p, '编辑健身房');
    await input(p, '城市（可选）').fill('新城市');
    await click(p, '保存');
    await saved(p);
    assert.equal(await persistedCatalogVersion(p), version);
    const { snapshot } = await exportBackup(p);
    assert.deepEqual(snapshot.data.gyms, [{ ...original, city: '新城市' }]);
  } finally {
    await context.close();
  }
}
async function gymTabFlow() {
  const context = await testDevice(browser, options);
  let p = await open(context);
  const goGyms = () => p.locator('#open-gyms').click();
  try {
    // Restore freshly packed current data from the global Backup UI.
    const expected = JSON.parse(await readFile(new URL('production-6365c80.expected.json', historicalDir), 'utf8'));
    const cover = await readFile('dist/icon-192.png');
    const converted = await frozenCatalog(new URL('production-6365c80.zip.b64', historicalDir), expected);
    const original = converted.data;
    const bytes = await catalogZIP(converted);
    await openBackup(p);
    await pick(p, bytes);
    await click(p, '确认导入');
    await saved(p);
    await goGyms();
    await p.getByRole('heading', { name: '健身房', exact: true }).waitFor();
    assert.equal(await p.locator('#gyms-view').getByRole('searchbox', { name: '搜索健身房名称', exact: true }).isVisible(), true);
    assert.equal(await p.locator('#gyms-view').getByRole('button', { name: '备份与恢复', exact: true }).count(), 0);

    const linked = () => p.locator('[data-gym-id="g"]');
    const topGym = () => p.locator('dialog[open]').last();
    assert.equal(await linked().locator('.gym-avatar[aria-hidden="true"]').count(), 1);
    assert.equal(await linked().locator('img').count(), 0);
    await linked().click();
    assert.equal(await topGym().locator('.gym-cover .gym-avatar').count(), 1);
    const detail = p.locator('dialog[open]').last();
    const ids = await detail.locator('[data-equipment-id]').evaluateAll((rows) => rows.map((row) => row.dataset.equipmentId));
    assert.deepEqual([...ids].sort(), original.gym_equipment.filter((l) => l.gym_id === 'g').map((l) => l.equipment_id).sort());
    assert.equal(await detail.getByRole('button', { name: '管理器械', exact: true }).isVisible(), true);
    assert(ids.some(id => original.actions.some(action => action.equipment_id === id && action.notes?.trim())),
      'gym inventory must include equipment with a saved note');
    assert.equal(await detail.locator('.gym-equipment .title .note, .gym-equipment [aria-label="有备注"]').count(), 0);
    for (const id of ids) {
      await detail.locator(`[data-equipment-id="${id}"]`).click();
      const machine = topGym();
      // Gym → equipment is a read-only route, including notes and nested details.
      assert.equal(await machine.getByRole('button', { name: '关闭', exact: true }).isVisible(), true);
      assert.deepEqual(await machine.getByRole('button').allTextContents(), ['关闭']);
      assert.equal(await machine.locator('input, select, textarea, form').count(), 0);
      const metadata = machine.locator('details.equipment-meta');
      if (await metadata.count()) {
        await metadata.locator('summary').tap();
        assert.equal(await metadata.evaluate((node) => node.open), true);
        assert.equal(await metadata.locator('button').count(), 0);
        assert.equal(await machine.locator('.equipment-management').count(), 0);
      }
      assert.deepEqual(await machine.locator('.use-note').allTextContents(),
        original.actions.filter((action) => action.equipment_id === id && action.notes?.trim()).map((action) => action.notes));
      assert.equal(await machine.locator('.equipment-use').count(),
        original.actions.filter((action) => action.equipment_id === id).length);
      await click(p, '关闭');
    }
    assert.equal(await detail.getByRole('button', { name: '编辑健身房', exact: true }).isVisible(), true);
    await click(p, '关闭');
    const viewed = (await exportBackup(p)).snapshot.data;
    assert.deepEqual(viewed, { ...original, version });

    // The existing Action Library entry retains ordinary equipment editing.
    await toLibrary(p);
    await p.locator('#rows [data-equipment-id="e0"]').click();
    await assertEquipmentManagement(p);
    const machine = topGym();
    const metadata = machine.locator('.equipment-meta');
    await metadata.locator('summary').tap();
    assert.equal(await metadata.evaluate((node) => node.open), true);
    const editMachine = machine.getByRole('button', { name: '编辑器械', exact: true });
    await editMachine.tap();
    const editor = machine.locator('form.inline-equipment-editor');
    assert.equal(await p.locator('dialog[open]').count(), 1);
    await input(p, '器械名称').fill('不保存的器械草稿');
    await editor.getByRole('button', { name: '取消', exact: true }).tap();
    await editor.waitFor({ state: 'detached' });
    assert.equal(await metadata.evaluate((node) => node.open), true);
    assert.equal(await editMachine.evaluate((node) => node === document.activeElement), true);
    assert.equal(await machine.getByRole('heading', { name: 'A 测试器械0', exact: true }).count(), 1);
    await click(p, '关闭');

    await goGyms();
    await linked().click();
    await click(p, '编辑健身房');
    assert.equal(await topGym().locator('.preview .gym-avatar').count(), 1);
    assert.equal(await topGym().locator('input:focus').count(), 0);
    assert.equal(await topGym().locator('form input').count(), 3);
    assert.equal(await p.locator('dialog[open]').last().locator('textarea').count(), 0);
    await input(p, '城市（可选）').fill('上海');
    await input(p, '健身房名称').fill('V3 合成场馆');
    await input(p, '封面照片（可选）').setInputFiles({ name: 'synthetic.png', mimeType: 'image/png', buffer: cover });
    await p.locator('dialog[open]').last().locator('.preview img').waitFor();
    await click(p, '保存');
    await saved(p);
    assert.equal(await linked().getByText('V3 合成场馆', { exact: true }).count(), 1);
    await click(p, '添加健身房');
    assert.equal(await topGym().locator('.preview .gym-avatar').count(), 1);
    assert.equal(await topGym().locator('input:focus').count(), 0);
    await click(p, '保存');
    assert.equal(await input(p, '健身房名称').evaluate((el) => el.validity.valueMissing), true);
    await input(p, '健身房名称').fill('   ');
    await click(p, '保存');
    assert.equal(await input(p, '健身房名称').evaluate((el) => el.validity.patternMismatch), true);
    await input(p, '封面照片（可选）').setInputFiles({
      name: 'invalid.png', mimeType: 'image/png', buffer: Buffer.from('invalid test photo'),
    });
    await topGym().getByRole('alert').getByText('请选择 JPEG、PNG 或 WebP 图片').waitFor();
    assert.equal(await topGym().locator('.preview .gym-avatar').count(), 1);
    await input(p, '城市（可选）').fill('北京');
    await input(p, '健身房名称').fill('新合成馆');
    await click(p, '保存');
    await saved(p);
    const firstGym = p.locator('#gyms-view [data-gym-id]').first();
    assert.equal(await firstGym.getByText('新合成馆', { exact: true }).count(), 1);
    assert.equal(await firstGym.locator('.gym-avatar').count(), 1);
    await firstGym.click();
    assert.equal(await topGym().locator('.gym-cover .gym-avatar').count(), 1);
    await p.getByText('还没有关联器械。', { exact: true }).waitFor();
    await click(p, '关闭');

    // Reopen offline and get the full V3 ZIP through the sole backup entrance.
    await p.close();
    await disconnect(context);
    p = await open(context);
    await goGyms();
    await linked().locator('img').waitFor();
    const { bytes: v3Zip, snapshot } = await exportBackup(p);
    const gym = snapshot.data.gyms.find((g) => g.id === 'g');
    assert.equal(snapshot.manifest.dataVersion, version);
    assert.equal(snapshot.manifest.bundleVersion, 1);
    assert.equal(gym.notes, original.gyms[0].notes);
    assert.deepEqual(snapshot.data.gym_equipment, original.gym_equipment);
    assert.equal(sha256(unzipSync(v3Zip)[gym.cover_image]), sha256(cover));

    // A pending removal can be canceled, or saved atomically without a
    // filename/cover surviving and without editing the old gym's metadata.
    await goGyms();
    await linked().click();
    await click(p, '编辑健身房');
    assert.equal(await topGym().locator('.preview img').count(), 1);
    await click(p, '移除封面');
    assert.equal(await topGym().locator('.preview .gym-avatar').count(), 1);
    await click(p, '取消');
    assert.equal(await topGym().locator('.gym-cover img').count(), 1);
    await click(p, '编辑健身房');
    await click(p, '移除封面');
    await click(p, '保存');
    await saved(p);
    assert.equal(await linked().locator('.gym-avatar').count(), 1);
    const removed = (await exportBackup(p)).snapshot;
    assert.deepEqual(removed.data.gyms.find((g) => g.id === 'g'), { ...gym, cover_image: null });
    assert.deepEqual(removed.data.gym_equipment, original.gym_equipment);
    assert.equal(removed.media.has(gym.cover_image), false);
    await goGyms();
    await linked().click();
    await click(p, '编辑健身房');
    assert.equal(await topGym().locator('.preview .gym-avatar').count(), 1);
    await input(p, '封面照片（可选）').setInputFiles({ name: 'replacement.png', mimeType: 'image/png', buffer: cover });
    await topGym().locator('.preview img').waitFor();
    await click(p, '保存');
    await saved(p);
    const restored = await exportBackup(p);
    const updatedGym = restored.snapshot.data.gyms.find((g) => g.id === 'g');
    assert.equal(sha256(unzipSync(restored.bytes)[updatedGym.cover_image]), sha256(cover));
    await goGyms();
    await linked().click();
    await click(p, '删除健身房');
    await click(p, '取消');
    assert.equal(await p.locator('dialog[open]').count(), 1);
    await click(p, '删除健身房');
    await click(p, '删除健身房');
    await saved(p);
    assert.equal(await linked().count(), 0);
    const after = (await exportBackup(p)).snapshot;
    assert.deepEqual(after.data.equipment, original.equipment);
    assert.deepEqual(after.data.actions, original.actions);
    assert.deepEqual(after.data.gym_equipment, original.gym_equipment.filter((l) => l.gym_id !== 'g'));
    assert.equal(after.media.has(updatedGym.cover_image), false);
  } finally {
    await context.close();
    networkDown = false;
  }
}

async function photoDecodeFallback() {
  const context = await testDevice(browser, options);
  try {
    const p = await open(context);
    const result = await p.evaluate(async () => {
      const { verifyPhoto, photoSelection } = await import('/photos.js');
      const good = await (await fetch('/icon-192.png')).blob();
      // Valid PNG signature, but no image data to decode.
      const corrupt = new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], { type: 'image/png' });
      const nativeDecode = HTMLImageElement.prototype.decode;
      const nativeBitmap = globalThis.createImageBitmap;
      const rejected = async (blob) => {
        try {
          await verifyPhoto(blob);
          return false;
        } catch {
          return true;
        }
      };
      let bitmaps = 0, closed = 0;
      try {
        HTMLImageElement.prototype.decode = async () => {
          throw new DOMException('Synthetic detached decoder failure', 'EncodingError');
        };
        globalThis.createImageBitmap = async (blob) => {
          bitmaps++;
          const bitmap = await nativeBitmap.call(globalThis, blob);
          return {
            width: bitmap.width,
            height: bitmap.height,
            close() { closed++; bitmap.close(); },
          };
        };
        const selected = await photoSelection(good);
        const originalImage = selected.file === good && /^media\/[a-zA-Z0-9_-]+\.png$/.test(selected.key);
        const corruptRejected = await rejected(corrupt);
        const realDecoderStats = { bitmaps, closed };
        const wrongType = await rejected(new Blob([good], { type: 'image/jpeg' }));
        const wrongTypeSkippedDecoder = bitmaps === realDecoderStats.bitmaps;
        const tooLargeFile = await rejected(new Blob([good, new Uint8Array(10 * 1024 * 1024)], { type: 'image/png' }));
        const tooLargeSkippedDecoder = bitmaps === realDecoderStats.bitmaps;

        // Isolate the unchanged pixel budget without allocating an oversized bitmap.
        let overLimitClosed = 0;
        globalThis.createImageBitmap = async () => ({
          width: 8001, height: 4000, close() { overLimitClosed++; },
        });
        const overLimitRejected = await rejected(good);
        globalThis.createImageBitmap = undefined;
        const absentBitmapRejected = await rejected(good);

        let unexpectedFallback = 0;
        globalThis.createImageBitmap = async () => { unexpectedFallback++; };
        HTMLImageElement.prototype.decode = async () => {
          throw new DOMException('Synthetic non-decoder failure', 'InvalidStateError');
        };
        const unexpectedErrorRejected = await rejected(good);

        HTMLImageElement.prototype.decode = nativeDecode;
        const primaryStillWorks = await verifyPhoto(good) === 'png';
        return {
          originalImage, corruptRejected, realDecoderStats,
          wrongType, wrongTypeSkippedDecoder, tooLargeFile, tooLargeSkippedDecoder,
          overLimitRejected, overLimitClosed, absentBitmapRejected,
          unexpectedErrorRejected, unexpectedFallback, primaryStillWorks,
        };
      } finally {
        HTMLImageElement.prototype.decode = nativeDecode;
        globalThis.createImageBitmap = nativeBitmap;
      }
    });
    assert.deepEqual(result, {
      originalImage: true, corruptRejected: true, realDecoderStats: { bitmaps: 2, closed: 1 },
      wrongType: true, wrongTypeSkippedDecoder: true, tooLargeFile: true, tooLargeSkippedDecoder: true,
      overLimitRejected: true, overLimitClosed: 1, absentBitmapRejected: true,
      unexpectedErrorRejected: true, unexpectedFallback: 0, primaryStillWorks: true,
    });
  } finally {
    await context.close();
  }
}


async function equipmentPhotosFlow() {
  const context = await testDevice(browser, { ...options, viewport: { width: 320, height: 568 } });
  try {
    const p = await open(context);
    const data = empty();
    data.equipment.push(
      { id: 'machine', type: 'equipment', name: '测试器械图', image: 'media/machine.png', default_action_id: 'front' },
      { id: 'without-photo', type: 'equipment', name: '无图测试器械', default_action_id: 'without-use' },
    );
    data.actions.push(
      { id: 'front', equipment_id: 'machine', variant: '夹胸', muscle_tags: ['chest'], notes: '默认动作备注' },
      { id: 'rear', equipment_id: 'machine', variant: '反向飞鸟', muscle_tags: ['shoulders'], image: 'media/action.png' },
      { id: 'without-use', equipment_id: 'without-photo', muscle_tags: ['shoulders'], image: 'media/action.png' },
      { id: 'free-photo', equipment_id: null, type: 'other', name: '徒手图片动作', muscle_tags: ['shoulders'], image: 'media/action.png' },
    );
    const bytes = await readFile('dist/icon-192.png');
    const actionBytes = await readFile('dist/icon-512.png');
    const media = new Map([
      ['media/machine.png', new Blob([bytes], { type: 'image/png' })],
      ['media/action.png', new Blob([actionBytes], { type: 'image/png' })],
    ]);
    await openBackup(p);
    await pick(p, Buffer.from(await (await pack({ data, media })).arrayBuffer()));
    await click(p, '确认导入');
    await saved(p);
    const row = p.locator('#rows [data-equipment-id="machine"]');
    const without = p.locator('#rows [data-equipment-id="without-photo"]');
    const free = p.locator('#rows .row').filter({ hasText: '徒手图片动作' });
    const width = (img) => img.evaluate(async (image) => {
      await image.decode();
      return image.naturalWidth;
    });
    const noPhoto = async (target) => {
      assert.equal(await target.locator('.thumb img[src^="blob:"]').count(), 0);
      assert.equal(await target.locator('.thumb img, .thumb svg').count(), 1);
    };
    assert.equal(await width(row.locator('.thumb img')), 192);
    await noPhoto(without);
    assert.equal(await width(free.locator('.thumb img')), 512);
    await p.locator('#filters').getByRole('button', { name: '部位', exact: true }).tap();
    await click(p, '肩');
    assert.equal(await row.locator('.sub').innerText(), '反向飞鸟');
    assert.equal(await width(row.locator('.thumb img')), 192);
    await noPhoto(without);

    const detail = p.locator('dialog.equipment-detail[open]');
    await row.tap();
    assert.equal(await width(detail.locator('.equipment-hero:not(.action-photo-display) img')), 192);
    assert.equal(await detail.locator('.equipment-use img[src^="blob:"]').count(), 0);
    await detail.locator('.equipment-use').filter({ hasText: '反向飞鸟' })
      .getByRole('button', { name: '编辑用法', exact: true }).tap();
    let editor = detail.locator('.inline-equipment-editor');
    assert.equal(await editor.locator('input[type=file]').count(), 0);
    await input(p, '动作备注').fill('只更新用法备注');
    await click(p, '保存');
    await editor.waitFor({ state: 'detached' });
    await click(p, '＋ 添加用法');
    assert.equal(await editor.locator('input[type=file]').count(), 0);
    await input(p, '用法名称').fill('新用法');
    await click(p, '保存');
    await editor.waitFor({ state: 'detached' });

    await click(p, '编辑器械');
    editor = detail.locator('.equipment-identity-editor');
    const asset = editor.locator('.equipment-photo-panel');
    const photo = asset.locator('.preview img');
    const remove = asset.getByRole('button', { name: '移除图片', exact: true });
    const footer = editor.locator('.inline-equipment-footer');
    assert.equal(await width(photo), 192);
    assert.equal(await asset.locator('label').innerText(), '更换图片');
    assert.equal(await footer.getByRole('button').count(), 2);
    assert.equal(await footer.getByRole('button', { name: '移除图片', exact: true }).count(), 0);
    for (const size of [{ width: 320, height: 568 }, { width: 390, height: 844 }]) {
      await p.setViewportSize(size);
      for (const region of [asset, footer]) assert.equal(await region.evaluate((el) => el.scrollWidth <= el.clientWidth), true);
      const cancel = await footer.getByRole('button', { name: '取消', exact: true }).boundingBox();
      const save = await footer.getByRole('button', { name: '保存', exact: true }).boundingBox();
      assert(cancel && save && cancel.height >= 48 && save.height >= 48 &&
        Math.abs(cancel.width - save.width) < 2 && cancel.x + cancel.width + 5 <= save.x);
    }
    if (process.env.REPFOLIO_SCREENSHOTS) {
      await footer.scrollIntoViewIfNeeded();
      await p.screenshot({ path: process.env.REPFOLIO_SCREENSHOTS + '/equipment-photo-editor.png' });
    }
    await remove.tap();
    assert.equal(await photo.count(), 0);
    await asset.getByText('保存后移除', { exact: true }).waitFor();
    await footer.getByRole('button', { name: '取消', exact: true }).tap();
    assert.equal(await width(detail.locator('.equipment-hero:not(.action-photo-display) img')), 192);

    await click(p, '编辑器械');
    const chosen = p.waitForEvent('filechooser');
    await asset.locator('label').tap();
    await (await chosen).setFiles('dist/icon-512.png');
    await p.waitForFunction(() => document.querySelector('.equipment-identity-editor .equipment-photo-panel img')?.naturalWidth === 512);
    await footer.getByRole('button', { name: '保存', exact: true }).tap();
    await editor.waitFor({ state: 'detached' });
    assert.equal(await width(detail.locator('.equipment-hero:not(.action-photo-display) img')), 512);
    await click(p, '关闭');

    await free.tap();
    assert.equal(await width(p.locator('dialog[open] img[src^="blob:"]')), 512);
    await click(p, '编辑动作');
    assert.equal(await p.locator('dialog[open]').last().locator('input[type=file]').count(), 1);
    await input(p, '动作备注').fill('只更新徒手备注');
    await click(p, '保存');
    await saved(p);

    const { snapshot } = await exportBackup(p);
    assert.equal(snapshot.data.equipment.find((eq) => eq.id === 'machine').default_action_id, 'front');
    assert.deepEqual(snapshot.data.actions.find((action) => action.id === 'front'), data.actions[0]);
    const use = snapshot.data.actions.find((action) => action.id === 'rear');
    const standalone = snapshot.data.actions.find((action) => action.id === 'free-photo');
    assert.deepEqual(use, { ...data.actions[1], notes: '只更新用法备注' });
    assert.deepEqual(standalone, { ...data.actions[3], notes: '只更新徒手备注' });
    assert.equal(snapshot.data.actions.find((action) => action.variant === '新用法').image ?? null, null);
    assert.deepEqual(Buffer.from(await snapshot.media.get('media/action.png').arrayBuffer()), actionBytes);
    assert.equal(snapshot.media.has('media/machine.png'), false);
    const replacement = snapshot.data.equipment.find((eq) => eq.id === 'machine').image;
    assert.deepEqual(Buffer.from(await snapshot.media.get(replacement).arrayBuffer()), actionBytes);
  } finally {
    await context.close();
  }
}

async function equipmentUsesFlow() {
  const context = await testDevice(browser, options);
  try {
    const p = await open(context);
    await click(p, '新建');
    await chooseMachine(p);
    await input(p, '用法名称（可选）').fill('取消的草稿');
    await click(p,'取消');
    await click(p,'新建');
    await chooseMachine(p);
    assert.equal(await input(p, '用法名称（可选）').inputValue(),'');
    await input(p, '用法名称（可选）').fill('   ');
    await input(p, '器械名称').fill('Default Flow');
    await click(p, '保存');
    assert.equal(await input(p, '主力部位').evaluate((node) => node.validity.valueMissing), true);
    await input(p, '主力部位').selectOption('chest');
    await click(p, '保存');
    await saved(p);
    const detail = p.locator('.equipment-detail');
    const row = p.locator('#rows').getByText('Default Flow', { exact: true });
    await row.click();
    assert.equal(await detail.locator('.action').count(), 1);
    assert.equal(await detail.getByRole('button', { name: '编辑用法', exact: true }).count(), 1);
    assert.equal(await detail.getByRole('heading', { name: '主练 · 胸', exact: true }).count(), 1);
    assert.equal(await detail.locator('.uses-title, .use-context, .use-note, .action-photo-display, .equipment-hero img[src^="blob:"]').count(), 0);
    await click(p, '编辑用法');
    assert.equal(await detail.getByRole('button', { name: '删除用法', exact: true }).count(), 0);
    await click(p, '取消');
    await click(p, '关闭');
    const first = (await exportBackup(p)).snapshot.data;
    const original = first.equipment[0].default_action_id;
    assert.equal(original, first.actions[0].id);
    assert.equal(first.actions[0].variant,null);
    await row.click();

    await click(p, '＋ 添加用法');
    assert.equal(await p.locator('dialog[open]').count(), 1);
    await input(p, '用法名称').fill('单侧');
    await click(p, '取消');
    assert.equal(await detail.locator('.action').count(), 1);
    await click(p, '＋ 添加用法');
    await input(p, '用法名称').fill('单侧');
    await input(p, '动作备注').fill('备用用法的历史备注');
    await click(p, '保存');
    await detail.getByRole('heading', { name: /^单侧 / }).waitFor();
    assert.equal(await p.locator('dialog[open]').count(), 1);
    assert.equal(await detail.locator('.action').count(), 2);
    const alternate = detail.locator('.equipment-use').last();
    assert.match(await detail.locator('.equipment-use').first().locator('.use-context').textContent(), /默认/);
    assert.doesNotMatch(await alternate.locator('.use-context').textContent(), /默认/);
    assert.equal(await alternate.getByText('备用用法的历史备注', { exact: true }).count(), 1);
    assert.equal(await detail.getByText('暂无备注').count(), 0);
    await alternate.getByRole('button', { name: '编辑用法', exact: true }).click();
    await input(p, '用法名称').fill('未保存的草稿');
    await click(p, '删除用法');
    assert.equal(await p.locator('dialog[open]').count(), 1);
    await click(p, '取消');
    assert.equal(await input(p, '用法名称').inputValue(), '未保存的草稿');
    assert.equal(await detail.locator('.action').count(), 2);
    await click(p, '删除用法');
    await click(p, '确认删除用法');
    await detail.getByRole('heading', { name: /^单侧 / }).waitFor({ state: 'detached' });
    assert.equal(await detail.locator('.action').count(), 1);
    await click(p, '关闭');
    const last = (await exportBackup(p)).snapshot.data;
    assert.equal(last.equipment[0].default_action_id, original);
    assert.deepEqual(last.actions[0], first.actions[0]);
    assert.equal(last.actions[1].archived, true);
    assert.equal(last.actions[1].notes, '备用用法的历史备注');
  } finally {
    await context.close();
  }
}

const scenarios = {
  async photoDecodeFallback() {
    await photoDecodeFallback();
  },
  async currentCatalogOffline() {
    await currentCatalogOffline();
    networkDown = false;
  },
  async historicalRestore() {
    await historicalRestore();
  },
  async currentLibraryTab() {
    await currentLibraryTab();
  },
  async muscleFilterFlow() {
    await muscleFilterFlow();
  },
  async freeWeightFlow() {
    await freeWeightFlow({ browser, options, open, openBackup, exportBackup, pick, saved });
  },
  async dialogInitialFocus() {
    await dialogInitialFocus();
  },
  async scrollIsolation() {
    await scrollIsolation();
  },
  async eraseLibrary() {
    await eraseLibrary();
  },
  async capacityOverviewFlow() {
    const { capacityOverviewFlow } = await import('./capacity-overview-flow.js');
    await capacityOverviewFlow({browser,options,open,openBackup,pick,saved});
  },
  async largeBackupFlow() {
    const { largeBackupFlow } = await import('./large-backup-flow.js');
    await largeBackupFlow({browser,options,open,openBackup,saved});
  },
  async momentsFlow() {
    const { momentsFlow } = await import('./moments-flow.js');
    await momentsFlow({browser, options, open, openBackup, pick, saved, exportBackup});
  },
  async photoCompressionFlow() {
    const { photoCompressionFlow } = await import('./moment-photo-compression-flow.js');
    await photoCompressionFlow({browser, options, open, openBackup, pick, saved, exportBackup});
  },
  async primaryHeadingsFlow() {
    const { primaryHeadingsFlow } = await import('./primary-headings-flow.js');
    await primaryHeadingsFlow({browser, options, open, openBackup, pick, saved, catalogRevision});
  },
  async gymVisitsFlow() {
    const { gymVisitsFlow } = await import('./gym-visits-flow.js');
    await gymVisitsFlow({browser, options, open, openBackup, pick, saved, exportBackup});
  },
  async gymOnlyShortcut() {
    await gymOnlyShortcut();
  },
  async gymOnlyStorageEdit() {
    await gymOnlyStorageEdit();
  },
  async gymTabFlow() {
    await gymTabFlow();
  },
  async createFlow320() {
    await createFlow(320);
  },
  async createFlow390() {
    await createFlow(390);
  },
  async equipmentUsesFlow() {
    await equipmentUsesFlow();
  },
  async equipmentPhotosFlow() {
    await equipmentPhotosFlow();
  },
  async gymMomentsFlow() {
    const { gymMomentsFlow } = await import('./gym-moments-flow.js');
    await gymMomentsFlow({browser,options,open,openBackup,pick,saved,exportBackup,disconnect,
      async connect(context) {
        networkDown = false;
        if (engine === chromium) await context.setOffline(false);
      },
    });
  },
  async gymSessionHistoryFlow() {
    const { gymSessionHistoryFlow } = await import('./gym-session-history-flow.js');
    await gymSessionHistoryFlow({browser, options, open, openBackup, pick, saved, disconnect,
      async connect(context) {
        networkDown = false;
        if (engine === chromium) await context.setOffline(false);
      },
    });
  },
  async conflictsAndSeed() {
    await conflictsAndSeed();
  },
  async gymFiltersFlow() {
    const { gymFiltersFlow } = await import('./gym-filters-flow.js');
    await gymFiltersFlow({browser, options, open, openBackup, pick, saved});
  },
  async gymNotesFlow() {
    const { gymNotesFlow } = await import('./gym-notes-flow.js');
    await gymNotesFlow({ browser, options, open, openBackup, exportBackup, pick, saved, disconnect,
      async connect(context) {
        networkDown = false;
        if (engine === chromium) await context.setOffline(false);
      },
    });
  },
  async gymOrderFlow() {
    const { gymOrderFlow } = await import('./gym-order-flow.js');
    await gymOrderFlow({
      browser, options, open, openBackup, exportBackup, pick, saved, disconnect,
      async connect(context) {
        networkDown = false;
        if (engine === chromium) await context.setOffline(false);
      },
    });
  },
  async hiitExerciseFlow() {
    const { hiitExerciseFlow } = await import('./hiit-exercise-flow.js');
    await hiitExerciseFlow({browser,options,open,openBackup,exportBackup,pick,saved,catalogRevision,disconnect,connect:async context=>{networkDown=false;if(engine===chromium)await context.setOffline(false);}});
  },
  async backupFreshnessFlow() {
    const { backupFreshnessFlow } = await import('./backup-freshness-flow.js');
    await backupFreshnessFlow({browser, options, open, openBackup, pick, saved});
  },
  async storageRecoveryFlow() {
    await storageRecoveryFlow({
      browser, options, open, openBackup, exportBackup, pick, saved, disconnect,
      async connect(context) {
        networkDown = false;
        if (engine === chromium) await context.setOffline(false);
      },
    });
  },
  async lifecycle() {
    await lifecycle();
    await manualUpdateFlow(browser, options);
  },
  async mobileViewportFlow() {
    await mobileViewportFlow(browser, options, open);
  },
  async gymLinkFlow() {
    await gymLinkFlow({
      browser, options, open, openBackup, exportBackup, pick, saved, disconnect,
      async connect(context) {
        networkDown = false;
        if (engine === chromium) await context.setOffline(false);
      },
    });
  },
  async inboxBrowserFlow() {
    const { inboxBrowserFlow } = await import('./inbox-browser-flow.js');
    await inboxBrowserFlow({browser,options,open,openBackup,exportBackup,pick,saved,setInboxEndpoint:handler=>{inboxTestEndpoint=handler;}});
  },
  async actionImageFlow() {
    const { actionImageFlow } = await import('./action-image-flow.js');
    await actionImageFlow({ browser, options, base, open, openBackup, exportBackup, pick, saved });
  },
  async cableFlow() {
    await cableFlow({
      browser, options, base, open, openBackup, exportBackup, pick, saved, persistedCatalogVersion, disconnect,
      async connect(context) {
        networkDown = false;
        if (engine === chromium) await context.setOffline(false);
      },
    });
  },
  async catalogHistoryFlow() {
    await catalogHistoryFlow({browser,options,open,openBackup,exportBackup,saved,pick});
  },
  async workoutMiniFlow() {
    await workoutMiniFlow({browser, options, open, openBackup, exportBackup, pick, saved, catalogRevision, disconnect,
      async connect(context) {
        networkDown = false;
        if (engine === chromium) await context.setOffline(false);
      },
    });
  },
  async workoutMovementLabelFlow() {
    await workoutMovementLabelFlow({ browser, options, open, openBackup, exportBackup, saved, pick, disconnect,
      async connect(context) {
        networkDown = false;
        if (engine === chromium) await context.setOffline(false);
      },
    });
  },
  async overlayFlow() {
    const { overlayFlow } = await import('./overlay-flow.js');
    await overlayFlow({ browser, options, open, openBackup, saved, pick });
  },
  async workoutOrphanFlow() {
    await workoutOrphanFlow({ browser, options, open, openBackup, exportBackup, saved, pick });
    console.log('history-only movement: restore, display, isolation, and round trip passed');
  },
  async planTrainingFlow() {
    const {planTrainingFlow}=await import('./plan-training-flow.js');
    await planTrainingFlow({browser,options,open,openBackup,pick,saved,exportBackup,disconnect,async connect(context) {
      networkDown=false;
      if(engine===chromium)await context.setOffline(false);
    }});
  },
  async listEditAlignment() {
    const {listEditAlignment}=await import('./list-edit-alignment.js');
    await listEditAlignment({browser,options,open,openBackup,pick,saved});
  },
  async dayOrderFlow() {
    const { dayOrderFlow } = await import('./day-order-flow.js');
    await dayOrderFlow({browser, options, open, openBackup, exportBackup, pick, saved});
  },
  async workoutFlow() {
    await workoutFlow({
      assertPeerOriginDisconnected, catalogRevision, browser, options, open, openBackup, exportBackup, pick, saved, disconnect,
      async connect(context) {
        networkDown = false;
        if (engine === chromium) await context.setOffline(false);
      },
    });
  },
  async planFlow() {
    const { planFlow } = await import('./plan-flow.js');
    await planFlow({browser,options,open,openBackup,pick,saved,exportBackup,disconnect,async connect(context) {
      networkDown = false;
      if (engine === chromium) await context.setOffline(false);
    }});
  },
  async venuePlanFlow() {
    const { venuePlanFlow } = await import('./venue-plan-flow.js');
    await venuePlanFlow({browser,options,open,openBackup,pick,saved,exportBackup,disconnect,async connect(context) {
      networkDown = false;
      if (engine === chromium) await context.setOffline(false);
    }});
  },
  async venueFromIdeaFlow() {
    const { venueFromIdeaFlow } = await import('./venue-from-idea-flow.js');
    await venueFromIdeaFlow({browser,options,open,openBackup,pick,saved,exportBackup,disconnect,async connect(context) {
      networkDown = false;
      if (engine === chromium) await context.setOffline(false);
    }});
  },
  async horizontalFitFlow() {
    await horizontalFitFlow({ browser, options, open, openBackup, pick, saved });
  },
  async cardioFlow() {
    await cardioFlow({
      browser, options, open, openBackup, exportBackup, pick, saved, disconnect, assertPeerOriginDisconnected,
      async connect(context) {
        networkDown = false;
        if (engine === chromium) await context.setOffline(false);
      },
    });
  },
  async hiitTimerFlow() {
    const { hiitTimerFlow, trainingWodEntryFlow } = await import('./hiit-timer-flow.js');
    await hiitTimerFlow({browser,options,open,openBackup,exportBackup,pick,saved,catalogRevision});
    await trainingWodEntryFlow({browser,options,open,openBackup,exportBackup,pick,saved,catalogRevision});
  },
};

try {
  // A stale batch name must never produce a green run with no matching flow.
  assert.deepEqual(Object.keys(scenarios), scenarioNames);
  for (const name of selected) await runTimedScenario(engineName, name, scenarios[name]);
  assert.deepEqual(failures, []);
  console.log(
    'PASS',
    engine.name(), batch === undefined ? (shard || 'full suite') : batch + ' lane ' + lane
  );
} finally {
  try {
    for (const { profile, context } of disposableProfiles) {
      try {
        await context?.close();
      } finally {
        await rm(profile, { recursive: true, force: true });
      }
    }
  } finally {
    await cleanupDevices();
    await browser.close();
    server.close();
  }
}
