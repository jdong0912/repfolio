import { openSettings } from './settings-navigation.js';
import assert from 'node:assert/strict';
import { pack } from '../app/archive.js';
import { fixture } from './fixture.js';
import { query } from '../app/query.js';
import { createWorkout, createWorkoutSet, workoutAction } from '../app/workout-model.js';
import { selectWorkoutDate } from './workout-calendar-flow.js';
const day = '2026-12-19';
const title = '遮罩交互试验';
function seed() {
  const snapshot = fixture(), data = snapshot.data;
  const rows = query(data);
  const action = id => {
    const row = rows.find(row => row.equipment?.id === id);
    const entry = workoutAction(row, row.actions[0]);
    entry.sets.push({...createWorkoutSet(entry), done: true, weight: 70, reps: 8});
    return entry;
  };
  const record = (date, name, actions) => ({ ...createWorkout(new Date(date+'T12:00:00Z')), date, name, actions });
  data.workouts = [record(day, title, [action('e1'), action('e2')]),
    ...Array.from({length: 18}, (_, i) => record('2026-11-' + String(i+1).padStart(2,'0'),'历史训练',[action('e2')]))];
  return snapshot;
}

export async function overlayFlow({ browser, options, open, openBackup, saved, pick }) {
  const bytes = Buffer.from(await (await pack(seed())).arrayBuffer());
  for (const width of [320, 390]) {
    const context = await browser.newContext({ ...options, viewport: { width, height: 740 } });
    try {
      const p = await open(context);
      const btn = (name, root = p) => root.getByRole('button', { name, exact: true }).last();
      const modal = p.locator('dialog[open]').last();
      const count = n => p.waitForFunction(n => document.querySelectorAll('dialog[open]').length === n, n);
      const tapOutside = async () => {
        assert((await modal.boundingBox()).y > 10);
        await p.touchscreen.tap(8, 5);
      };
      const drag = async (x, y, a, b) => {
        await p.mouse.move(x, y); await p.mouse.down();
        await p.mouse.move(a, b, { steps: 8 }); await p.mouse.up();
      };
      // Nested restore confirmation and its file safety screen cannot be discarded.
      await openBackup(p); await pick(p, bytes);
      await modal.getByRole('heading', { name: '确认导入', exact: true }).waitFor();
      await btn('取消', modal).tap(); await count(1);
      assert(await p.getByLabel('导入 ZIP', { exact: true }).isEnabled());
      await pick(p, bytes);
      await modal.getByRole('heading', { name: '确认导入', exact: true }).waitFor();
      await btn('确认导入').waitFor(); await tapOutside(); await count(2);
      await btn('确认导入').tap(); await saved(p);
      await p.locator('#library-view').waitFor();
      await btn('类型').tap(); await tapOutside(); await count(0);
      await p.locator('#library-view [data-equipment-id="e0"]').first().tap();
      await btn('编辑所在健身房').tap();
      const check = modal.locator('input[type="checkbox"]').first();
      const previous = await check.isChecked();
      await check.tap(); assert.equal(await check.isChecked(), !previous);
      await tapOutside(); await count(1);
      assert(await btn('编辑所在健身房').evaluate(node => node === document.activeElement));
      await btn('编辑所在健身房').tap(); assert.equal(await check.isChecked(), previous);
      await tapOutside(); await count(1);
      await btn('编辑器械').tap();
      const machineName = modal.getByLabel('器械名称', {exact:true});
      await machineName.fill('保留未保存修改'); await tapOutside(); await count(1);
      assert.equal(await machineName.inputValue(), '保留未保存修改');
      await btn('取消', modal.locator('form')).tap();
      await btn('删除器械').tap(); await tapOutside(); await count(1);
      assert(await btn('确认删除器械').isVisible());
      await btn('取消', modal.locator('.equipment-delete-review')).tap();
      await tapOutside(); await count(0);
      await btn('训练').tap();
      await selectWorkoutDate(p, day);
      await p.locator('.workout-record').getByText(title,{exact:true}).tap();
      const editor = p.locator('#records-view.workout-open');
      const info = editor.getByRole('button', { name: /^查看.*的详情$/ });
      await p.evaluate(() => {
        const workout = document.getElementById('records-view');
        globalThis.workoutTaps = 0;
        workout.addEventListener('click', () => globalThis.workoutTaps++, true);
      });
      // Short history with open gray space, and long history actively scrolled.
      for (const index of [0, 1]) {
        for (const suppressClick of [true, false]) {
          const entry = info.nth(index);
          await entry.tap();
          await modal.getByRole('heading', { name: '历史与备注', exact: true }).waitFor();
          const { top, scroll } = await modal.evaluate(dialog => {
            dialog.scrollTop = dialog.scrollHeight;
            return { top: dialog.getBoundingClientRect().top, scroll: dialog.scrollTop };
          });
          assert.equal(scroll > 0, index === 1);
          const coveredInfo = index === 0 && !suppressClick ? await entry.boundingBox() : null;
          const hit = coveredInfo
            ? { x: Math.round(coveredInfo.x + coveredInfo.width / 2), y: Math.round(coveredInfo.y + coveredInfo.height / 2) }
            : { x: Math.round(width * (suppressClick ? 0.72 : 0.18)), y: Math.floor(top * (suppressClick ? 0.91 : 0.78)) };
          assert(hit.y > 35 && hit.y < top, 'test visible backdrop, not the status bar or dialog: ' + JSON.stringify({ hit, top }));
          await p.evaluate(suppress => {
            globalThis.workoutTaps = 0;
            // Actual browser tap, with the native mouse compatibility sequence
            // disabled for one trial to reproduce a missing synthesized click.
            if (suppress) {
              globalThis.cancelCompatibility = e => {
                if (e.target.matches('dialog.workout-details')) e.preventDefault();
              };
              window.addEventListener('touchend', globalThis.cancelCompatibility, { passive: false });
            }
          }, suppressClick);
          assert.equal(await p.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, hit), 'DIALOG');
          if (coveredInfo && browser.browserType().name() === 'chromium') {
            const cdp = await context.newCDPSession(p);
            const outside = { x: 38, y: Math.floor(top - 40) };
            const inside = { x: 38, y: Math.ceil(top + 40) };
            // CDP sends actual browser touch pointer/cancellation events.
            // WebKit's Playwright input only supports isolated touch taps;
            // its real mouse drags are covered by the generic menu suite below.
            for (const [from, to] of [[inside, outside], [outside, inside], [outside, { x: 110, y: outside.y }]]) {
              await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
              const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
              for (const point of [mid, to]) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point] });
              await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
              await count(1);
            }
            await cdp.detach();
          }
          await p.touchscreen.tap(hit.x, hit.y);
          await count(0);
          await p.evaluate(() => window.removeEventListener('touchend', globalThis.cancelCompatibility));
          assert.equal(await p.evaluate(() => globalThis.workoutTaps), 0);
          assert.equal(await entry.evaluate(n => n === document.activeElement), true);
          if (coveredInfo) {
            // Delay the secondary mouse events past the point at which the
            // overlay has disappeared; their target is now the app below.
            await p.evaluate(({ x, y }) => new Promise(resolve => setTimeout(() => {
              const target = document.elementFromPoint(x, y);
              for (const type of ['mousedown', 'mouseup', 'click']) target.dispatchEvent(new MouseEvent(type, {
                bubbles: true, cancelable: true, detail: 1, clientX: x, clientY: y,
              }));
              resolve();
            }, 75)), hit);
            assert.equal(await p.evaluate(() => globalThis.workoutTaps), 0);
            await p.touchscreen.tap(hit.x, hit.y);
            await modal.getByRole('heading', { name: '历史与备注', exact: true }).waitFor();
            assert.equal(await p.evaluate(() => globalThis.workoutTaps), 1, 'next intentional tap at the same location works');
            await p.touchscreen.tap(hit.x, hit.y);
            await count(0); // This dismissal leaves its compatibility guard armed.
            await p.touchscreen.tap(hit.x, hit.y);
            await modal.getByRole('heading', { name: '历史与备注', exact: true }).waitFor();
            assert.equal(await p.evaluate(() => globalThis.workoutTaps), 2, 'a new pointerdown owns its own click while the guard is armed');
            await tapOutside(); await count(0);
          }
        }
      }
      await btn('返回训练记录').tap();
      const jump = p.getByRole('button', { name: /选择年月/ });
      const prev = await jump.getAttribute('aria-label');
      await jump.tap(); await modal.getByLabel('月份').selectOption('3');
      await tapOutside(); await count(0); assert.equal(await jump.getAttribute('aria-label'), prev);
      await btn('新建训练').tap(); await btn('动作', p.locator('nav')).tap();
      await btn('自由力量训练').waitFor({state:'hidden'});
      assert(await jump.isVisible(), 'dismiss must not navigate to the covered tab');
      await btn('新建训练').tap(); await btn('自由力量训练').tap();
      await btn('训练选项').tap();
      const { y } = await modal.boundingBox();
      await drag(8, 8, 8, y + 8); await count(1);
      await drag(8, y + 8, 8, 8); await count(1);
      await drag(8, 8, 60, 8); await count(1);
      await p.touchscreen.tap(4, Math.ceil(y) + 10); await count(1); // padding is not backdrop
      await tapOutside(); await count(0);
      await btn('训练选项').tap(); await btn('删除这次训练').tap(); await tapOutside(); await count(1);
      assert(await btn('删除训练').isVisible());
      await p.keyboard.press('Escape'); await count(0);
      await btn('训练选项').tap(); await btn('编辑日期与健身房').tap();
      await tapOutside(); await count(1); await btn('取消', modal).tap(); await count(0);
      await btn('添加动作').tap(); await btn('类型', modal).tap();
      // Full-height native-style workout pickers expose no backdrop on some narrow screens.
      const cancelPicker = async () => (await modal.boundingBox()).y > 10 ? tapOutside() : btn('取消', modal).tap();
      await cancelPicker(); await count(1);
      assert(await btn('类型', modal).isVisible()); await cancelPicker(); await count(0);
      assert.equal(await p.locator('.workout-movement').count(), 0);
      await btn('返回训练记录').tap();
      await openSettings(p); await btn('抹掉全部数据').tap(); await tapOutside(); await count(1);
      await btn('继续').tap(); await tapOutside(); await count(2);
      await p.keyboard.press('Escape'); await count(1); await btn('取消', modal).tap(); await count(0);
      console.log('Overlay app interactions passed at width', width);
    } finally { await context.close(); }
  }
}
