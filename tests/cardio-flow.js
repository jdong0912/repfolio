import assert from 'node:assert/strict';
import { pack } from '../app/archive.js';
import { createCardio } from '../app/cardio-model.js';
import { createWorkout } from '../app/workout-model.js';
import { fixture } from './fixture.js';
import { testDevice, restartInstalledDevice } from './test-device.js';

export async function cardioFlow({ browser, options, open, openBackup, exportBackup, pick, saved,
  disconnect, connect, assertPeerOriginDisconnected }) {
  const mobile = { ...options, timezoneId: 'UTC', viewport: { width: 320, height: 545 } };
  let context = await testDevice(browser, mobile);
  const base = fixture();
  const localDate = '2028-02-02';
  const prior = '2028-02-01';
  const hiitDate = '2028-02-03';
  const kickboxingDate = '2028-02-04';
  const stamp = new Date('2028-02-02T12:00:00Z');
  base.data.workouts = [{ ...createWorkout(stamp), date: localDate, name: '合成力量' }];
  base.data.cardio = [
    { ...createCardio('row', new Date(stamp - 86400000)), duration_s: 300, distance_km: .501, brand: 'Prior Brand', date: prior },
    ...Array.from({ length: 16 }, (_, i) => ({
      ...createCardio('hike', new Date(stamp.getTime() + i)),
      duration_s: 1200 + i, date: prior, distance_km: i + 1,
    })),
  ];
  const bytes = Buffer.from(await (await pack(base)).arrayBuffer());
  const btn = (p, name) => p.getByRole('button', { name, exact: true }).last();
  const click = (p, name) => btn(p, name).click();
  const fill = (p, field, value) => p.locator('.cardio-form [name="' + field + '"]').fill(value);
  const day = (p, date) => p.locator('.workout-day[data-date="' + date + '"]');
  const title = (p, name) => p.getByRole('heading', { name, exact: true }).waitFor();
  const create = async (p, type) => {
    await click(p, '新建训练');
    await click(p, '手动记录有氧');
    await click(p, type);
    await title(p, type);
    assert.equal(await p.locator('dialog[open]').count(), 0);
  };
  const init = async (p) => {
    await p.clock.setFixedTime(stamp);
    await openBackup(p);
    await pick(p, bytes);
    await click(p, '确认导入');
    await saved(p);
    await click(p, '训练');
  };
  let exported, hiitId, hyroxId, kickboxingId;
  try {
    await context.addInitScript(() => {
      const viewport = Object.assign(new EventTarget(), { height: innerHeight, offsetTop: 0, scale: 1 });
      Object.defineProperty(window, 'visualViewport', { value: viewport });
      window.cardioViewport = (loss) => {
        viewport.height = innerHeight - loss;
        viewport.dispatchEvent(new Event('resize'));
      };
    });
    let p = await open(context);
    await init(p);
    // Observe the target at start, even if the effect settles before the
    // next assertion. The prior day already contains 16 other hikes.
    await p.evaluate(() => {
      const animate = Element.prototype.animate;
      const names = [];
      Element.prototype.animate = function (...args) {
        if (this.matches('.workout-record')) names.push(this.getAttribute('aria-label'));
        return animate.apply(this, args);
      };
      window.savedRows = () => { Element.prototype.animate = animate; return names; };
    });
    await create(p, '划船');
    const form = p.locator('.cardio-form');
    await click(p, '保存');

    assert.match(await form.locator('[name=minutes]').evaluate((n) => n.validationMessage), /大于 0/);
    await fill(p, 'minutes', '8');
    await fill(p, 'seconds', '60');
    await click(p, '保存');
    assert.match(await form.locator('[name=seconds]').evaluate((n) => n.validationMessage), /0–59/);
    await fill(p, 'seconds', '9');
    await fill(p, 'distance_km', '0.5011');
    await click(p, '保存');
    assert.match(await form.locator('[name=distance_km]').evaluate((n) => n.validationMessage), /3 位小数/);
    await fill(p, 'distance_km', '0.501');
    await fill(p, 'brand', 'New Brand');
    await p.evaluate(() => window.cardioViewport(245));
    await p.waitForFunction(() => {
      const field = document.querySelector('.cardio-form [name=brand]').getBoundingClientRect();
      const area = document.getElementById('content').getBoundingClientRect();
      return document.documentElement.hasAttribute('data-soft-keyboard') && field.bottom < area.bottom;
    });
    await form.locator('[name=brand]').blur();
    await p.waitForFunction(() => !document.documentElement.hasAttribute('data-soft-keyboard'));
    await p.evaluate(() => window.cardioViewport(0));
    await click(p, '历史');
    await title(p, '划船历史');
    await p.getByText('Prior Brand', { exact: true }).waitFor();
    assert.equal(await p.locator('.cardio-history-row').count(), 1);
    await click(p, '‹ 记录');
    assert.equal(await form.locator('[name=brand]').inputValue(), 'New Brand');
    assert.equal(await form.locator('[name=distance_km]').inputValue(), '0.501');
    assert.equal(await form.locator('[name=date]').inputValue(), localDate);
    assert.equal(await form.locator('[name=distance_km]').evaluate((n) => parseFloat(getComputedStyle(n).fontSize) >= 16), true);
    await disconnect(context);
    await click(p, '保存');
    await title(p, '训练');
    await p.locator('.workout-calendar').waitFor();
    assert.deepEqual((await p.locator('.workout-record-name').allTextContents()).sort(), ['划船', '合成力量']);
    assert.equal(await day(p, localDate).locator('[data-cardio]').count(), 1);

    for (const [type, fields] of Object.entries({
      '爬坡': ['slope_pct', 'distance_km'], '爬楼机': ['speed_level', 'floors', 'steps'],
      '跑步': ['distance_km', 'slope_pct'], '徒步': ['distance_km', 'elevation_m'], '骑行': ['distance_km', 'power_w'],
    })) {
      await create(p, type);
      assert.deepEqual(await form.locator('input').evaluateAll((nodes) => nodes.map((n) => n.name)),
        ['minutes', 'seconds', ...fields, 'avg_hr_bpm', 'brand', 'date']);
      if (type === '骑行') {
        // Simulate a quick back before confirmation. No empty record may appear.
        await click(p, '‹ 项目');
        await click(p, '‹ 训练');
      } else {
        if (type === '爬坡') {
          await fill(p, 'seconds', '59'); // blank minutes still records a valid sub-minute session
          await fill(p, 'distance_km', '0.051');
        } else await fill(p, 'minutes', '15');
        await fill(p, 'date', prior);
        await fill(p, fields[0], '2');
        await click(p, '保存');
        await title(p, '训练');
      }
    }

    const rows = await p.evaluate(() => window.savedRows());
    assert.deepEqual(rows.map(label => label.split('，')[0]), ['划船', '爬坡', '爬楼机', '跑步', '徒步'],
      'one row per successful save and none for invalid inputs or backing out');
    assert.match(rows.at(-1), /15 分钟/);

    await click(p, '新建训练');
    await click(p, '手动记录有氧');
    const hiitRow = btn(p, 'HIIT');
    await hiitRow.scrollIntoViewIfNeeded();
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    const hiitGlyph = hiitRow.locator('svg');
    assert.equal(await hiitGlyph.getAttribute('viewBox'), '0 0 24 24');
    assert.equal(await hiitGlyph.getAttribute('aria-hidden'), 'true');
    assert.ok(await hiitGlyph.locator('path').evaluate((n) => n.getTotalLength()) > 0);
    assert.equal(await hiitGlyph.locator('path').getAttribute('d'),await p.locator('#open-hiit svg path').getAttribute('d'));
    assert.equal(await hiitGlyph.locator('circle').getAttribute('r'),'8.3');
    await hiitRow.click();
    await title(p, 'HIIT');
    assert.deepEqual(await form.locator('input').evaluateAll((nodes) => nodes.map((n) => n.name)),
      ['minutes', 'seconds', 'avg_hr_bpm', 'zone5_s_minutes', 'zone5_s_seconds',
        'zone4_s_minutes', 'zone4_s_seconds', 'zone3_s_minutes', 'zone3_s_seconds', 'date']);
    // Both responsive arrangements keep the native date and every numeric touch target inside the form.
    for (const width of [440,320]) {
      await p.setViewportSize({width,height:width===440?956:545});
      assert(await form.evaluate((node)=>{
        const frame=node.getBoundingClientRect();
        return [...node.querySelectorAll('input')].every(input=>{
          const r=input.getBoundingClientRect();
          return r.left>=frame.left-1 && r.right<=frame.right+1 && r.width>=44 && r.height>=44;
        });
      }));
      const tops=await form.locator('[name$="_minutes"]').evaluateAll(nodes=>nodes.map(n=>Math.round(n.getBoundingClientRect().top)));
      assert.equal(new Set(tops).size,width===440?1:3);
    }
    assert(await form.locator('.hiit-time-unit input, .hiit-heart-rate input').evaluateAll(nodes=>nodes.length===9 && nodes.every(n=>{
      const placeholder=n.placeholder;
      n.focus();const empty=n.value==='' && document.activeElement===n;
      n.blur();return empty && n.value==='' && n.placeholder===placeholder;
    })));
    assert.equal(await form.locator('[name=minutes]').evaluate((n) => n.validationMessage), '');
    await click(p, '保存');
    assert.match(await form.locator('[name=minutes]').evaluate((n) => n.validationMessage), /大于 0/);
    await fill(p, 'seconds', '57');
    await fill(p, 'date', hiitDate);
    await click(p, '保存');
    await title(p, '训练');
    await day(p, hiitDate).locator('[data-cardio]').filter({ hasText: /^HIIT$/ }).waitFor();
    const record = p.locator('.workout-record').filter({ hasText: 'HIIT' });
    await record.locator('.cardio-glyph svg').waitFor();
    await record.click();
    await title(p, 'HIIT');
    assert.deepEqual(await p.locator('.cardio-metrics dt').allTextContents(), ['时长']);
    const dateInHero = p.locator('.cardio-detail-hero time');
    assert.equal(await dateInHero.getAttribute('datetime'), hiitDate);
    assert.equal(await dateInHero.innerText(), '2028 年 2 月 3 日');
    assert.equal(await p.locator('.cardio-facts time').count(), 0);
    assert(await dateInHero.evaluate(node=>{
      const time = node.getBoundingClientRect(), hero = node.parentElement.getBoundingClientRect();
      return time.width > 0 && time.right < hero.right && time.left >= hero.left &&
        node.scrollWidth <= node.clientWidth + 1;
    }));
    await click(p, '编辑');
    assert.equal(await form.locator('[name=seconds]').inputValue(), '57');
    await fill(p, 'minutes', '14');
    await fill(p, 'avg_hr_bpm', '301');
    await click(p, '保存');
    assert.match(await form.locator('[name=avg_hr_bpm]').evaluate((n) => n.validationMessage), /1 到 300/);
    await fill(p, 'avg_hr_bpm', '152');
    await fill(p, 'zone5_s_minutes', '2');
    await fill(p, 'zone5_s_seconds', '60');
    await click(p, '保存');
    assert.match(await form.locator('[name=zone5_s_seconds]').evaluate(n=>n.validationMessage), /0–59/);
    await fill(p, 'zone5_s_seconds', '30');
    await fill(p, 'zone4_s_minutes', '0');
    await fill(p, 'zone3_s_seconds', '45');
    assert.equal(await form.locator('[name=zone3_s_seconds]').evaluate(n=>n.inputMode), 'numeric');
    await click(p, '保存');
    await title(p, 'HIIT');
    await p.locator('.cardio-metrics dd').filter({ hasText: /^152 bpm$/ }).waitFor();
    assert.deepEqual(await p.locator('.cardio-metrics dt').allTextContents(),
      ['时长','平均心率','Zone 5 时长','Zone 4 时长','Zone 3 时长']);
    assert.deepEqual(await p.locator('.cardio-metrics dd').allTextContents(), ['14:57','152 bpm','2:30','0:00','0:45']);
    const [duration, heartRate] = await p.locator('.cardio-metrics dd').evaluateAll(values => values.map(value => ({
      size: parseFloat(getComputedStyle(value).fontSize),
      right: value.getBoundingClientRect().right,
      fits: value.scrollWidth <= value.clientWidth + 1,
    })));
    assert(duration.size > heartRate.size && Math.abs(duration.right - heartRate.right) < 1 &&
      duration.fits && heartRate.fits, 'duration leads the aligned metric column without clipping');
    await click(p, '编辑');
    assert.equal(await form.locator('[name=zone4_s_minutes]').inputValue(), '0');
    assert.equal(await form.locator('[name=zone5_s_seconds]').inputValue(), '30');
    await fill(p, 'zone3_s_minutes', '');
    await fill(p, 'zone3_s_seconds', '');
    await click(p, '保存');
    await title(p, 'HIIT');
    await p.locator('.cardio-metrics').waitFor();
    assert.deepEqual(await p.locator('.cardio-metrics dd').allTextContents(), ['14:57','152 bpm','2:30','0:00']);
    await click(p, '‹ 训练');
    await click(p, '新建训练');
    await click(p, '手动记录有氧');
    const hyroxRow = btn(p, 'HYROX');
    await hyroxRow.scrollIntoViewIfNeeded();
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    const hyroxGlyph = hyroxRow.locator('svg');
    assert.equal(await hyroxGlyph.getAttribute('viewBox'), '0 0 24 24');
    assert.equal(await hyroxGlyph.getAttribute('aria-hidden'), 'true');
    assert.ok((await hyroxGlyph.locator('path').count()) > 0);
    await hyroxRow.click();
    await title(p, 'HYROX');
    assert.deepEqual(await form.locator('input').evaluateAll((nodes) => nodes.map((n) => n.name)),
      ['minutes', 'seconds', 'avg_hr_bpm', 'brand', 'date']);
    await fill(p, 'minutes', '62');
    await fill(p, 'date', hiitDate);
    await click(p, '保存');
    await title(p, '训练');
    await day(p, hiitDate).locator('[data-cardio]').filter({ hasText: /^HYROX$/ }).waitFor();
    assert.deepEqual((await p.locator('.workout-record-name').allTextContents()).sort(), ['HIIT', 'HYROX']);
    await click(p, '新建训练');
    await click(p, '手动记录有氧');
    const kickboxingRow = btn(p, '踢拳');
    await kickboxingRow.scrollIntoViewIfNeeded();
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    const kickboxingGlyph = kickboxingRow.locator('svg');
    assert.equal(await kickboxingGlyph.getAttribute('viewBox'), '0 0 24 24');
    assert.equal(await kickboxingGlyph.getAttribute('aria-hidden'), 'true');
    assert.ok((await kickboxingGlyph.locator('path').count()) > 0);
    await kickboxingRow.click();
    await title(p, '踢拳');
    assert.deepEqual(await form.locator('input').evaluateAll((nodes) => nodes.map((n) => n.name)),
      ['minutes', 'seconds', 'avg_hr_bpm', 'brand', 'date']);
    await fill(p, 'minutes', '36');
    await fill(p, 'avg_hr_bpm', '142');
    await fill(p, 'date', kickboxingDate);
    await click(p, '保存');
    await title(p, '训练');
    await day(p, kickboxingDate).locator('[data-cardio]').filter({ hasText: /^踢拳$/ }).waitFor();
    await click(p, '有氧历史');
    assert.equal(await p.locator('.cardio-glyph svg').count(), 9);
    await click(p, '踢拳');
    await title(p, '踢拳历史');
    assert.equal(await p.locator('.cardio-history-row').count(), 1);
    assert.deepEqual(await p.locator('.cardio-history-metrics span').allTextContents(), ['36:00']);
    await click(p, '‹ 有氧历史');
    await click(p, 'HYROX');
    await title(p, 'HYROX历史');
    assert.equal(await p.locator('.cardio-history-row').count(), 1);
    assert.deepEqual(await p.locator('.cardio-history-metrics span').allTextContents(), ['62:00']);
    await click(p, '‹ 有氧历史');
    await click(p, 'HIIT');
    await title(p, 'HIIT历史');
    assert.equal(await p.locator('.cardio-history-row').count(), 1);
    assert.deepEqual(await p.locator('.cardio-history-metrics span').allTextContents(),
      ['14:57']);
    await click(p, '‹ 有氧历史');
    await click(p, '徒步');
    await p.locator('.cardio-history-row').last().scrollIntoViewIfNeeded();
    assert.equal(await p.locator('.cardio-history-row').count(), 17);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await click(p, '‹ 有氧历史');
    await click(p, '爬坡');
    assert.deepEqual(await p.locator('.cardio-history-metrics span').allTextContents(),
      ['0:59', '2 %', '0.051 km', '3.1 km/h']);
    await click(p, '‹ 有氧历史');
    await click(p, '骑行');
    await p.getByText('还没有这项运动的历史。', { exact: true }).waitFor();
    await click(p, '‹ 有氧历史');
    await click(p, '划船');
    assert.deepEqual(await p.locator('.cardio-tag').allTextContents(), ['New Brand', 'Prior Brand']);
    await p.locator('.cardio-history-row').first().click();
    await p.getByText('8:08 /500 m', { exact: true }).waitFor();
    await click(p, '删除这次有氧');
    await p.locator('dialog[open]').waitFor();
    await click(p, '取消');
    await saved(p);
    await click(p, '编辑');
    await fill(p, 'date', prior);
    await click(p, '保存');
    await title(p, '划船');
    await click(p, '‹ 历史');
    await click(p, '‹ 有氧历史');
    await click(p, '‹ 训练');
    await day(p, localDate).click();
    assert.deepEqual(await p.locator('.workout-record-name').allTextContents(), ['合成力量']);

    // Disk-backed WebKit peers keep already loaded tabs; unlike newer browser
    // builds, pinned WebKit can have broken disk Cache Storage response metadata.
    // The existing full suite checks cold offline app assets in memory WebKit.
    if (browser.browserType().name() === 'chromium') {
      await p.close();
      p = await open(context);
    } else {
      await assertPeerOriginDisconnected();
      await connect(context);
      context = await restartInstalledDevice(context); // reopens real IndexedDB on disk
      p = await open(context);
      await disconnect(context);
    }
    await click(p, '训练');
    await click(p, '有氧历史');
    await click(p, '划船');
    assert.deepEqual(await p.locator('.cardio-tag').allTextContents(), ['New Brand', 'Prior Brand']);
    await p.locator('.cardio-history-row').last().click();
    await click(p, '删除这次有氧');
    await click(p, '删除有氧');
    await saved(p);
    await p.waitForFunction(() => document.querySelectorAll('.cardio-history-row').length === 1);
    await click(p, '‹ 有氧历史');
    await click(p, '‹ 训练');
    exported = await exportBackup(p);
    const r = exported.snapshot.data.cardio.find((item) => item.type === 'row');
    assert.equal(r.date, prior);
    assert.equal(r.distance_km, .501);
    assert.equal(r.duration_s, 489);
    assert.equal(r.brand, 'New Brand');
    assert.equal('avg_hr_bpm' in r, false);
    assert.equal('pace' in r, false);
    assert.equal(exported.snapshot.data.cardio.find((item) => item.type === 'incline').duration_s, 59);
    const hiit = exported.snapshot.data.cardio.find((item) => item.type === 'hiit');
    hiitId = hiit.id;
    assert.equal(hiit.date, hiitDate);
    assert.equal(hiit.duration_s, 897);
    assert.equal(hiit.avg_hr_bpm, 152);
    assert.equal(hiit.zone5_s,150);
    assert.equal(hiit.zone4_s,0);
    assert.equal('zone3_s' in hiit,false);
    assert.deepEqual(Object.keys(hiit).sort(), ['avg_hr_bpm', 'created_at', 'date', 'duration_s', 'id', 'type','zone4_s','zone5_s']);
    const hyrox = exported.snapshot.data.cardio.find((item) => item.type === 'hyrox');
    hyroxId = hyrox.id;
    assert.equal(hyrox.date, hiitDate);
    assert.equal(hyrox.duration_s, 3720);
    assert.deepEqual(Object.keys(hyrox).sort(), ['created_at', 'date', 'duration_s', 'id', 'type']);
    const kickboxing = exported.snapshot.data.cardio.find((item) => item.type === 'kickboxing');
    kickboxingId = kickboxing.id;
    assert.equal(kickboxing.date, kickboxingDate);
    assert.equal(kickboxing.duration_s, 2160);
    assert.equal(kickboxing.avg_hr_bpm, 142);
    assert.deepEqual(Object.keys(kickboxing).sort(), ['avg_hr_bpm', 'created_at', 'date', 'duration_s', 'id', 'type']);
    assert.equal(exported.snapshot.manifest.counts.cardio, 24);
  } finally {
    await connect(context);
    await context.close();
  }

  const restore = await testDevice(browser, mobile);
  try {
    const p = await open(restore);
    await disconnect(restore);
    await openBackup(p);
    await pick(p, exported.bytes);
    await click(p, '确认导入');
    await saved(p);
    const restored = await exportBackup(p);
    assert.deepEqual(restored.snapshot.data, exported.snapshot.data);
    assert.equal(restored.snapshot.data.cardio.find((item) => item.type === 'hiit').id, hiitId);
    assert.equal(restored.snapshot.data.cardio.find((item) => item.type === 'hyrox').id, hyroxId);
    assert.equal(restored.snapshot.data.cardio.find((item) => item.type === 'kickboxing').id, kickboxingId);
    await click(p, '训练');
    await click(p, '有氧历史');
    await click(p, '踢拳');
    await p.locator('.cardio-history-row').click();
    await p.locator('.cardio-metrics dd').filter({ hasText: /^142 bpm$/ }).waitFor();
    assert.deepEqual(await p.locator('.cardio-metrics dd').allTextContents(), ['36:00', '142 bpm']);
    await click(p, '‹ 历史');
    await click(p, '‹ 有氧历史');
    await click(p, 'HYROX');
    await p.locator('.cardio-history-row').click();
    await p.locator('.cardio-metrics dd').filter({ hasText: /^62:00$/ }).waitFor();
    assert.deepEqual(await p.locator('.cardio-metrics dt').allTextContents(), ['时长']);
    await click(p, '‹ 历史');
    await click(p, '‹ 有氧历史');
    await click(p, 'HIIT');
    await title(p, 'HIIT历史');
    await p.locator('.cardio-history-row').click();
    await p.locator('.cardio-metrics dd').filter({ hasText: /^152 bpm$/ }).waitFor();
    assert.deepEqual(await p.locator('.cardio-metrics dd').allTextContents(), ['14:57','152 bpm','2:30','0:00']);
    await click(p, '‹ 历史');
    await click(p, '‹ 有氧历史');
    await click(p, '划船');
    await p.getByText('New Brand', { exact: true }).waitFor();
  } finally {
    await connect(restore);
    await restore.close();
  }
}
