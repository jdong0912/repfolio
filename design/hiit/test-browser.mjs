// Local, network-isolated browser proof for the generated file:// tools.
// Run node design/hiit/build.mjs first. No access to an app profile is needed.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium, webkit } from 'playwright';
import { roster, read, here } from './kit.mjs';
import * as Rig from './studio/engine.mjs';
import { studies } from './studio/studies.mjs';
const keysFor = (role) =>
  roster.filter(([, , , roles]) => roles.includes(role)).map(([key]) => key).concat(Object.keys(studies));
const total = keysFor('kou').length + keysFor('dang').length;
const data = JSON.parse(read('parts/index.json'));

async function download(p, selector, expected) {
  const [file] = await Promise.all([p.waitForEvent('download'), p.locator(selector).click()]);
  if (expected) assert.equal(file.suggestedFilename(), expected.file.split('/').at(-1));
  const text = readFileSync(await file.path(), 'utf8');
  await file.delete();
  return text;
}
const open = (p, doc) =>
  p
    .locator('#file')
    .setInputFiles({
      name: 'pose.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(doc)),
    });
const tools = (name) => new URL('out/' + name + '.html', here).href;
async function poseEditor(p) {
  const L = (s) => p.locator(s);
  const click = (s) => L(s).click();
  const role = (c) => click('[data-role="' + c + '"]'),
    tab = (t) => click('[data-tab="' + t + '"]');
  const template = (k) => L('#templates').selectOption(k);
  const settled = async () => {
    await p.waitForFunction(() => document.getElementById('status').textContent);
    await L('#little').evaluate((img) => img.decode());
    assert.equal(await L('#sample').evaluate((el) => el.getBoundingClientRect().width), 48);
  };
  await p.goto(tools('Pose'));
  await settled();
  assert.equal(await L('#knobs button').count(), 5);
  assert.equal(await L('#templates option').count(), roster.length + Object.keys(studies).length);
  await role('dang');
  await template('sandbag-lunge');
  await settled();
  assert(await L('[data-role="dang"]').isDisabled());
  assert.equal(await L('[data-role="kou"]').getAttribute('aria-pressed'), 'true');
  await template('sprint');
  await role('dang');
  await template('wall-ball');
  await tab('body');
  const dot = L('[data-point=elbow1]');
  const start = await dot.boundingBox();
  const x = start.x + start.width * 0.5,
    y = start.y + start.height * 0.5;
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x + 19, y + 10, { steps: 8 });
  await p.mouse.up();
  const doc = JSON.parse(await download(p, '#export'));
  assert.notDeepEqual(doc.offsets.elbow1, [0, 0]);
  assert.equal(await download(p, '#save'), Rig.render(doc).svg);
  await click('#undo');
  assert.equal(await download(p, '#save'), Rig.render(Rig.initial('dang', 'wall-ball')).svg);
  await click('#redo');
  assert.equal(await download(p, '#save'), Rig.render(doc).svg);
  await click('#toggle');
  assert.equal(await L('#knobs').isVisible(), false);
  await click('#toggle');
  await click('[data-canvas=solo]');
  await tab('hands');
  assert.equal(await L('#knobs button').count(), 10);
  await L('#v-prop').selectOption('bell');
  await L('#v-shoe2').focus();
  await p.keyboard.press('ArrowRight');
  await tab('head');
  await L('#v-mood').selectOption('shy');
  await L('#v-face').selectOption('front');
  await click('#fit');
  await settled();
  const edited = JSON.parse(await download(p, '#export'));
  assert.equal(edited.shoe2, 1);
  assert.equal(edited.prop, 'bell');
  assert.equal(edited.face, 'front');
  assert.equal(await download(p, '#save'), Rig.render(edited).svg);
  await click('#reset');
  assert.equal(await L('#reset').isDisabled(), true);
  await open(p, edited);
  await L('#message').getByText('已打开姿势。').waitFor({ state: 'attached' });
  assert.equal(await download(p, '#save'), Rig.render(edited).svg);
  await open(p, { ...edited, face: '<script>' });
  await p.waitForFunction(() => document.getElementById('message').textContent.includes('未能打开'));
  assert.equal(await download(p, '#save'), Rig.render(edited).svg);
  await click('#reset');
  await tab('crop');
  await L('#v-zoom').focus();
  await p.keyboard.press('End');
  await p.waitForFunction(() => document.getElementById('status').textContent === '超出圆角');
  await click('#fit');
  await p.waitForFunction(() => document.getElementById('status').textContent.startsWith('净距约'));
  await click('#reset');

  for (const c of ['kou', 'dang']) {
    await role(c);
    await tab('head');
    for (const key of keysFor(c)) {
      await template(key);
      await settled();
      const reference = read(
        key in studies
          ? 'examples/' + c + '-' + key + '.svg'
          : '../../art/hiit/' + c + '/hiit-' + key + '.svg',
      );
      assert.equal(await download(p, '#save'), reference);
      const status = await L('#status').textContent();
      assert.notEqual(status, '超出圆角', c + ' ' + key);
    }
  }

  for (const id of ['kou-listen', 'dang-ready']) {
    await open(p, JSON.parse(read('examples/' + id + '.json')));
    await p.waitForFunction(
      () =>
        document.getElementById('file').value === '' &&
        document.getElementById('message').textContent.includes('已打开'),
    );
    assert.equal(await download(p, '#save'), read('examples/' + id + '.svg'));
  }
}
async function partLibrary(p) {
  const list = data.parts;
  await p.goto(tools('Parts'));

  for (const role of ['kou', 'dang']) {
    await p.locator('[data-role="' + role + '"]').click();
    for (const pose of data.assemblies.filter((s) => s.owner === role)) {
      await p.locator(pose.exploded ? '#study' : '#ready').click();
      assert.equal(await p.locator('#stage svg>g[data-slug]').count(), 23);
      const measurements = await p.evaluate(
        ({ pose, list }) => {
          const svg = document.querySelector('#stage svg');

          const positions = {};
          for (const item of pose.parts) {
            const g = svg.getElementById(pose.id + '-' + item.id);
            const source = list.find((q) => q.slug === item.slug);
            const m = svg.getScreenCTM().inverse().multiply(g.getScreenCTM());

            positions[item.id] = source.sockets.map(([l, x, y]) => {
              const p = svg.createSVGPoint();
              p.x = x;
              p.y = y;
              const r = p.matrixTransform(m);
              return [r.x, r.y];
            });
          }
          const at = ([id, i]) => positions[id][i];
          const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
          const errors = pose.links.map((t) => Math.abs(t.gap - distance(at(t.from), at(t.to))));
          return {
            n: errors.length,
            error: Math.max(...errors),
            positions: pose.parts.reduce((n, q) => n + q.sockets.length, 0),
            total: pose.parts.length,
          };
        },
        { pose, list },
      );
      assert.equal(measurements.n, 20);
      assert(measurements.error < 0.005, JSON.stringify(measurements));

      assert.equal(await download(p, '#pose-save', pose), read('parts/' + pose.file));
    }
    for (const q of list.filter((q) => q.owner === role || (q.owner === 'common' && role === 'kou'))) {
      const item = p.locator('#grid [data-slug="' + q.slug + '"]');
      await item.click();
      const info = await p.evaluate(() => ({
        title: document.querySelector('#headline').textContent,
        n: document.querySelectorAll('#points div').length,
        dim: document.querySelector('#size').textContent,
        visible: document.querySelector('#viewer').open,
        h: document.querySelector('#viewer').scrollHeight,
        w: document.querySelector('#viewer').scrollWidth,
      }));
      assert.equal(info.title, q.title);
      assert.equal(info.n, q.sockets.length);
      assert(info.dim.startsWith(q.width + ' × ' + q.height));
      assert(info.visible && info.w <= 440 && info.h < 900, JSON.stringify(info));
      assert.equal(await download(p, '#part-save', q), read('parts/' + q.file));

      await p.locator('#close').click();
    }
  }
}
async function review(p) {
  await p.goto(tools('Review'));
  const images = p.locator('#grid img');
  const grid = p.locator('#grid');
  await grid.locator('li').first().waitFor();
  async function check(n, size) {
    assert.equal(await images.count(), n);
    const ok = await images.evaluateAll(async (imgs, side) => {
      await Promise.all(imgs.map((im) => im.decode()));
      return (
        document.documentElement.scrollWidth === innerWidth &&
        imgs.every((im) => im.width === side && im.height === side)
      );
    }, size);
    assert.ok(ok);
  }
  await check(total, 48);
  await p.selectOption('#size', '144');
  await check(total, 144);
  await p.selectOption('#size', '48');
  await open(p, JSON.parse(read('examples/dang-ready.json')));
  await grid.getByText('草稿 1').waitFor();
  await check(keysFor('dang').length + 1, 48);
  await p.locator('#shuffle').click();
  assert.match(await grid.innerText(), /^[\s\d]+$/);
  const order = () => images.evaluateAll((imgs) => imgs.map((im) => im.src));
  const blind = await order();
  await p.locator('#restore').click();
  assert.match(await grid.innerText(), /草稿 1/);
  assert.deepEqual(await order(), blind);
  await p.goto(tools('Review') + '#blind');
  await p.reload();
  await grid.locator('li').first().waitFor();
  assert.match(await grid.innerText(), /^[\s\d]+$/);
  await check(total, 48);
}
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch();
  try {
    const ctx = await browser.newContext({
      viewport: { width: 440, height: 956 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 3,
      acceptDownloads: true,
      locale: 'zh-CN',
      offline: engine === chromium,
    });
    const issues = [];
    ctx.on('request', (r) => {
      if (/^https?:/.test(r.url())) issues.push('network');
    });
    ctx.on('weberror', (e) => issues.push(e.error().message));
    await ctx.route(/^https?:/, (r) => r.abort('internetdisconnected'));
    for (const run of [review, poseEditor, partLibrary]) {
      const p = await ctx.newPage();
      await run(p);
      assert.deepEqual(issues, []);
      await p.close();
      console.log(engine.name(), run.name, 'passed');
    }
  } finally {
    await browser.close();
  }
}
