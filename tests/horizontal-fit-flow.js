import assert from 'node:assert/strict';
import { pack } from '../app/archive.js';
import { createCardio } from '../app/cardio-model.js';
import { createWorkout, createWorkoutSet, workoutAction } from '../app/workout-model.js';
import { fixture } from './fixture.js';
import { testDevice } from './test-device.js';

export async function horizontalFitFlow({ browser, options, open, openBackup, pick, saved }) {
  const seed = fixture();
  const longName = '市中心训练馆'.repeat(15) + 'A'.repeat(90);
  seed.data.gyms[0].name = longName;
  seed.data.gyms[0].city = '超长城市名称'.repeat(12);
  const token = 'AZ長명🏋'.repeat(32) + 'B'.repeat(144);
  const machine = seed.data.equipment[0], use = seed.data.actions[0];
  Object.assign(machine, { brand: token, name: token, model: token });
  Object.assign(use, { variant: token, notes: token });
  const row = { equipment: machine, label: machine.brand + ' ' + machine.name };
  const move = workoutAction(row, use);
  move.sets.push({ ...createWorkoutSet(move), done: true, weight: 22.5, reps: 12 });
  const stamp = new Date('2028-02-02T12:00:00Z');
  const types = [
    ['incline', '爬坡'], ['stairs', '爬楼机'], ['run', '跑步'],
    ['row', '划船'], ['hike', '徒步'], ['ride', '骑行'],
  ];
  seed.data.workouts = [{ ...createWorkout(new Date('2028-02-01T12:00:00Z')), name: token,
    gym_id: 'g', gym_name: longName, actions: [move],
  }];
  seed.data.cardio = types.map(([key]) => ({
    ...createCardio(key, stamp), duration_s: 599999, brand: 'B'.repeat(80),
    gym_id: 'g', gym_name: longName,
  }));
  const bytes = Buffer.from(await (await pack(seed)).arrayBuffer());
  const click = (p, label) => p.getByRole('button', { name: label, exact: true }).last().click();

  const audit = [];
  async function fit(p, label, scope, boxes) {
    const data = await p.evaluate(({ scope, boxes }) => {
      const wrapper = [...document.querySelectorAll(scope)].at(-1);
      const rect = wrapper.getBoundingClientRect();
      const v = document.documentElement.clientWidth;
      const ports = ['html', 'body', '#app', '#content', ...(
        document.querySelector('.workout-picker-list') ? ['.workout-picker-list'] : []), ...(
        document.querySelector('dialog[open]') ? ['dialog[open]'] : [])
      ].map((name) => {
        const node = [...document.querySelectorAll(name)].at(-1);
        // Scrollability and actual offscreen child rectangles are separate checks.
        const overflow = node.scrollWidth - node.clientWidth;
        node.scrollLeft = 10000;
        const travel = node.scrollLeft;
        node.scrollLeft = 0;
        return { name, overflow, travel };
      });
      const bounds = [...wrapper.querySelectorAll(boxes)].filter(n => n.getClientRects().length)
        .map(n => {
          const r = n.getBoundingClientRect();
          return { name: n.name || n.className || n.tagName, x: r.left, end: r.right };
        });
      return { left: Math.max(0, rect.left), right: Math.min(v, rect.right), bounds, ports };
    }, { scope, boxes });
    assert(data.bounds.length, label + ': no observed boxes');
    for (const port of data.ports) {
      if (!(port.overflow <= 1 && port.travel === 0)) audit.push(label + ': ' + JSON.stringify(port));
    }
    for (const b of data.bounds) {
      if (!(b.x >= data.left - 1 && b.end <= data.right + 1)) {
        audit.push(label + ': ' + JSON.stringify({ b, left: data.left, right: data.right })); }
    }
  }

  async function nudge(p, context, dx, dy) {
    // Chromium drives compositor touch input. Playwright's mobile WebKit
    // cannot dispatch swipes or wheel; geometry/axis checks are separate.
    if (browser.browserType().name() === 'chromium') {
      const session = await context.newCDPSession(p);
      const x = 230, y = 390;
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (let i = 1; i <= 6; i++) await session.send('Input.dispatchTouchEvent', {
        type: 'touchMove', touchPoints: [{ x: x - dx * i / 6, y: y - dy * i / 6 }],
      });
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await session.detach();
    } else await p.locator('#content').evaluate((node, [x, y]) => {
      node.scrollLeft += x;
      node.scrollTop += y;
    }, [dx, dy]);
    await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  }

  for (const width of [320, 390, 393, 430]) {
    const context = await testDevice(browser, { ...options, viewport: { width, height: 630 },
      locale: 'zh-CN', timezoneId: 'UTC' });
    try {
      const p = await open(context);
      await p.clock.setFixedTime(stamp);
      await click(p, '训练');
      await click(p, '新建训练');
      await click(p, '手动记录有氧');
      await click(p, '爬楼机');
      const fields = '.field, .field input, .field select, .cardio-submit';
      await fit(p, width + ' stair form without gyms', '.cardio-form', fields);
      await click(p, '‹ 项目');
      await click(p, '‹ 训练');
      await openBackup(p);
      await pick(p, bytes);
      await click(p, '确认导入');
      await saved(p);
      await click(p, '训练');
      await click(p, '新建训练');
      await click(p, '手动记录有氧');
      await fit(p, width + ' creation type list', '.cardio-page', '.cardio-row, .cardio-row-label, .arrow');

      for (const [, type] of types) {
        await click(p, type);
        const gym = p.locator('.cardio-form [name=gym]');
        const date = p.locator('.cardio-form [type=date]');
        const leftRight = (node) => node.evaluate(el => {
          const { left, right } = el.getBoundingClientRect();
          return [left, right];
        });
        assert.equal(await gym.locator('option:checked').textContent(), '未选择');
        assert.deepEqual(await leftRight(date), await leftRight(p.locator('.cardio-form [name=brand]')));
        await date.fill('9999-12-31');
        assert.equal(await date.inputValue(), '9999-12-31');
        await gym.selectOption('g');
        assert.equal(await gym.inputValue(), 'g');
        assert.match(await gym.locator('option:checked').textContent(), new RegExp('A{90}'));
        await p.locator('.cardio-form [name=brand]').fill('B'.repeat(80));
        await fit(p, width + ' form ' + type, '.cardio-form', fields);
        if (type === '爬楼机') {
          await p.locator('#content').evaluate(node => { node.scrollTop = 0; });
          await nudge(p, context, 145, 0);
          assert.equal(await p.locator('#content').evaluate(node => node.scrollLeft), 0);
          await nudge(p, context, 55, 170);
          await p.waitForFunction(() => document.getElementById('content').scrollTop > 20);
          assert.equal(await p.locator('#content').evaluate(node => node.scrollLeft), 0);
          await fit(p, width + ' stair after diagonal gesture', '.cardio-form', fields);
        }
        await click(p, '‹ 项目');
      }
      await click(p, '‹ 训练');
      await fit(p, width + ' mixed calendar', '#records-view', '.workout-calendar, .workout-record, .workout-day, .workout-record-date');
      if (width === 320 || width === 393) {
        await p.locator('.workout-month-jump').click();
        await fit(p, width + ' native month picker', 'dialog[open] .body', '.workout-month-fields, .field, .field select');
        await click(p, '取消');
      }
      await click(p, '有氧历史');
      await fit(p, width + ' history type list', '.cardio-page', '.cardio-row, .cardio-row-label, .arrow');
      for (const [, type] of types) {
        await click(p, type);
        await fit(p, width + ' row ' + type, '.cardio-page',
          '.cardio-history-row, .cardio-history-title, .cardio-tag, .arrow');
        await p.locator('.cardio-history-row').first().click();
        await fit(p, width + ' details ' + type, '.cardio-page', '.cardio-facts, .cardio-tag, .cardio-metrics dd');
        await click(p, '‹ 历史');
        await click(p, '‹ 有氧历史');
      }
      await click(p, '‹ 训练');
      await click(p, '新建训练');
      await click(p, '自由力量训练');
      await click(p, '编辑日期与健身房');
      const strengthGym = p.locator('dialog[open] [name=workout-gym]');
      await strengthGym.selectOption('g');
      await fit(p, width + ' strength date and gym sheet', 'dialog[open] .body', '.field, .field input, .field select');
      await click(p, '保存');
      await saved(p);
      await fit(p, width + ' strength editor with long gym metadata', '#records-view',
        '.workout-page-head, .workout-overview, .workout-title, .workout-title h1, .workout-meta, .workout-meta span, .workout-session-tools, .workout-timer, .workout-timer-toggle');
      const card = p.locator('.workout-overview');
      assert.equal(await card.count(),1);
      assert.deepEqual(await card.locator('.workout-progress-number').allTextContents(),['0/0','0/0']);
      assert(await card.locator('.workout-title').evaluate(n=>Math.abs(
        n.getBoundingClientRect().height-n.querySelector('button').getBoundingClientRect().height)<1),
      'ordinary title keeps its original 44px row height');
      assert.equal(await card.locator('.workout-meta > span').count(),2,'long gym metadata stays available');
      assert.equal(await card.getByRole('button',{name:'开始训练计时',exact:true}).count(),1);
      assert.equal(await card.locator('.workout-order-trigger').count(),0,'empty workout has no sort control');
      if (width === 320 || width === 393) {
        await click(p, '添加动作');
        await p.locator('dialog[open] [data-picker-group="machine:e0"]').click();
        await fit(p, width + ' strength picker long use', 'dialog[open] .body', '.workout-choice, .workout-use-option, .workout-use-option span, .workout-use-option input');
        await p.locator('.workout-use-option input').first().check();
        await click(p, '添加 1 个动作');
        await saved(p);
        const details = p.locator('.workout-action-header button[aria-label^="查看"]').first();
        await details.click();
        await fit(p, width + ' strength history long note and gym', 'dialog[open] .body', '.workout-note, .workout-history-item, .workout-gym-badge');
        await click(p, '关闭');
      }
      await click(p, '返回训练记录');
      await click(p, '健身房');
      await fit(p, width + ' gym list', '#gyms-view', '.gym-list, .gym-row');
      if (width === 320 || width === 393) {
        await p.locator('[data-gym-id="g"]').click();
        await fit(p, width + ' gym detail long label', 'dialog[open]', '.bar, .bar h2, .gym-identity, .gym-identity .hint, .gym-identity button, .gym-detail-heading, .gym-detail-heading button, .row');
        await click(p, '编辑健身房');
        const gymName = p.locator('dialog.gym-editor[open] input[aria-label="健身房名称"]');
        await gymName.focus();
        assert.equal(await gymName.inputValue(), longName);
        await fit(p, width + ' gym edit long name', 'dialog[open] .body', '.field, .field input');
        await click(p, '取消');
        await click(p, '关闭');
      }
      await click(p, '添加健身房');
      await fit(p, width + ' gym editor', 'dialog[open] .body', '.field, .field input');
      await click(p, '取消');
      await click(p.locator('nav'), '动作');
      if (width === 320 || width === 393) {
        await fit(p, width + ' action library long row', '#library-view', '.row, .caption, .title');
        await p.locator('#filters').getByRole('button', { name: '品牌', exact: true }).click();
        await fit(p, width + ' action library brand options', 'dialog[open] .body', '.menu');
        await click(p, token);
        await fit(p, width + ' action library selected long brand', '#library-view', '#filters, #filters button, #filters .clip');
        await p.locator('#rows [data-equipment-id="e0"]').click();
        await fit(p, width + ' equipment detail long values', 'dialog[open]', '.bar, .bar h2, .equipment-meta-summary, .equipment-model-summary');
        await p.locator('.equipment-meta-summary').click();
        await fit(p, width + ' equipment metadata expanded', 'dialog[open] .body', '.equipment-meta, .equipment-meta .hint');
        await click(p, '编辑器械');
        await fit(p, width + ' equipment edit long native inputs', 'dialog[open] .body', '.field, .field input');
        await click(p, '取消');
        await click(p, '关闭');
      }
      await p.locator('#add').click();
      await fit(p, width + ' catalog type chooser', 'dialog[open] .body', '.create-type');
      await p.locator('dialog[open] .create-type').filter({ hasText: /^器械$/ }).tap();
      await fit(p, width + ' equipment editor', 'dialog[open] .body', '.field, .field input, .field select');
      await click(p, '取消');
      await openBackup(p);
      await fit(p, width + ' more backup and restore sheet', 'dialog[open] .body', '.field, .field input, button');
      await click(p, '关闭');
    } finally {
      await context.close();
    }
  }
  assert.deepEqual(audit, [], audit.join('\n'));
}
