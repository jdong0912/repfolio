import { testDevice } from './test-device.js';
import assert from 'node:assert/strict';

export async function workoutTypeFlow({ browser, options, open, disconnect, connect }) {
  const context = await testDevice(browser, { ...options, viewport: { width: 320, height: 545 } });
  const name = (p, label) => p.getByRole('button', { name: label, exact: true });
  const plus = (p) => name(p, '新建训练');
  const strength = (p) => name(p, '自由力量训练');
  const records = (p) => p.locator('.workout-record');
  const editor = (p) => p.locator('#records-view.workout-open');
  // Native popovers are visible before their queued toggle handler moves focus.
  const focused = (p, button) => button.and(p.locator(':focus')).waitFor({ timeout: 3000 });
  async function openRecords(p) {
    if (await p.locator('#open-records').isVisible()) await name(p, '训练').click();
    await plus(p).waitFor();
  }
  async function count(p, quantity) {
    await p.waitForFunction((n) => document.querySelectorAll('.workout-record').length === n, quantity);
  }
  const orderedLabels=['自由力量训练','按方案训练','手动记录有氧','按 WOD 训练'];
  async function assertOrder(p) {
    const menu=p.locator('.workout-type-menu'),buttons=menu.getByRole('button');
    assert.equal(await buttons.count(),orderedLabels.length);
    for(let i=0;i<orderedLabels.length;i++)
      assert.equal(await buttons.nth(i).and(name(p,orderedLabels[i])).count(),1,'accessible menu order '+orderedLabels[i]);
    const rects=await buttons.evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().toJSON()));
    assert(rects.every((r,i)=>r.height>=44&&r.x>=0&&r.right<=p.viewportSize().width+1&&(!i||r.top>=rects[i-1].bottom-1)),
      'visual order and fit match accessible order');
  }
  async function keyboardOrder(p) {
    await plus(p).focus();await plus(p).press('Enter');await focused(p,strength(p));await assertOrder(p);
    await p.keyboard.press('Tab');await focused(p,name(p,'按方案训练'));
  }

  try {
    const p = await open(context);
    await openRecords(p);
    await count(p, 0);

    await plus(p).tap();
    await strength(p).waitFor();
    assert.equal(await plus(p).getAttribute('aria-expanded'), 'true');
    assert.equal(await p.locator('.workout-type-menu button').count(), 4);
    await assertOrder(p);
    assert.equal(await p.locator('dialog[open]').count(), 0);
    const trigger = await plus(p).boundingBox();
    const menu = await p.locator('.workout-type-menu').boundingBox();
    assert(menu.y >= trigger.y + trigger.height - 1 && menu.y < trigger.y + trigger.height + 14);
    assert(menu.x >= 0 && menu.x + menu.width <= 320);
    assert(Math.abs(menu.x + menu.width - trigger.x - trigger.width) <= 3);
    assert.equal(await plus(p).evaluate((node) => getComputedStyle(node).outlineStyle), 'none');
    await count(p, 0);

    await p.getByRole('heading', { name: '训练', exact: true }).tap();
    await strength(p).waitFor({ state: 'hidden' });
    await count(p, 0);

    await plus(p).focus();
    await plus(p).press('Enter');
    await strength(p).waitFor();
    await focused(p, strength(p));
    await p.keyboard.press('Escape');
    await strength(p).waitFor({ state: 'hidden' });
    await focused(p, plus(p));
    await count(p, 0);

    await plus(p).tap();
    await strength(p).waitFor();
    await plus(p).tap();
    await strength(p).waitFor({ state: 'hidden' });
    await plus(p).tap();
    await strength(p).waitFor();
    await name(p.locator('nav'), '动作').tap();
    await strength(p).waitFor({ state: 'hidden' });
    assert(await plus(p).isVisible(), 'dismissal did not activate the covered library tab');
    await strength(p).waitFor({ state: 'hidden' });
    await count(p, 0);
    await p.reload();
    await openRecords(p);
    await count(p, 0); // Every way of dismissing the menu left the database empty.

    const stale = await open(context);
    await openRecords(stale);
    await p.bringToFront();
    await plus(p).tap();
    await strength(p).waitFor();
    await strength(p).evaluate((node) => { node.click(); node.click(); });
    await editor(p).waitFor();
    await name(p, '返回训练记录').tap();
    await count(p, 1);

    await stale.bringToFront();
    await plus(stale).tap();
    await strength(stale).tap();
    await stale.getByText('资料已在其他窗口更新，请重新打开后再试', { exact: true }).waitFor();
    await name(stale, '重试保存').waitFor();
    assert.equal(await editor(stale).isVisible(), false);
    assert.equal(await plus(stale).isEnabled(), false);
    await stale.close();

    await p.bringToFront();
    await disconnect(context);
    await plus(p).tap();
    await strength(p).tap();
    await editor(p).waitFor();
    await name(p, '返回训练记录').tap();
    await count(p, 2);
    await p.reload();
    await openRecords(p);
    await count(p, 2);

    // Menu order remains identical on the small/wide iPhone layouts. The
    // actual three commands retain their own entry points and write semantics.
    let quantity=2;
    for(const [width,height] of [[320,545],[390,844],[430,932]]){
      await p.setViewportSize({width,height});
      await plus(p).tap();await assertOrder(p);
      await name(p,'手动记录有氧').tap();
      await p.getByRole('heading',{name:'选择有氧项目',exact:true}).waitFor();
      await name(p,'‹ 训练').tap();await count(p,quantity);

      await plus(p).tap();await assertOrder(p);
      await name(p,'按方案训练').tap();
      const picker=p.locator('dialog.plan-training-picker[open]');
      await picker.getByRole('heading',{name:'选择训练方案',exact:true}).waitFor();
      await name(p,'取消').tap();await picker.waitFor({state:'hidden'});
      await count(p,quantity);

      await keyboardOrder(p);
      await p.keyboard.press('Enter');
      await picker.waitFor();await name(p,'取消').tap();await picker.waitFor({state:'hidden'});
      await count(p,quantity);

      await plus(p).focus();await plus(p).press('Enter');await focused(p,strength(p));await assertOrder(p);
      await p.keyboard.press('Tab');await focused(p,name(p,'按方案训练'));
      await p.keyboard.press('Tab');await focused(p,name(p,'手动记录有氧'));
      await p.keyboard.press('Enter');await p.getByRole('heading',{name:'选择有氧项目',exact:true}).waitFor();
      await name(p,'‹ 训练').tap();await count(p,quantity);

      await plus(p).focus();await plus(p).press('Enter');await focused(p,strength(p));
      for (const label of ['按方案训练','手动记录有氧','按 WOD 训练']) {
        await p.keyboard.press('Tab');await focused(p,name(p,label));
      }
      await p.keyboard.press('Enter');
      const wodPicker=p.locator('dialog.wod-launch-picker[open]');
      await wodPicker.getByRole('heading',{name:'选择 WOD',exact:true}).waitFor();
      await wodPicker.getByText('还没有 WOD').waitFor();
      await name(p,'取消').tap();await wodPicker.waitFor({state:'hidden'});
      await count(p,quantity);

      await plus(p).focus();await plus(p).press('Enter');await focused(p,strength(p));
      await p.keyboard.press('Enter');await editor(p).waitFor();
      await name(p,'返回训练记录').tap();await count(p,++quantity);
    }
    // Empty WOD management is an intentional navigation, not an empty run.
    await plus(p).tap();await name(p,'按 WOD 训练').tap();
    await name(p,'前往 WOD').tap();
    await p.locator('#hiit-wod-rows').getByText('创建第一个 WOD').waitFor();
    await name(p.locator('nav'),'训练').tap();await count(p,quantity);
  } finally {
    await connect(context);
    await context.close();
  }

  // Exercise older iOS engines that lack the native popover API as well.
  const fallback = await testDevice(browser, { ...options, viewport: { width: 320, height: 545 } });
  try {
    await fallback.addInitScript(() => {
      Object.defineProperty(HTMLElement.prototype, 'showPopover', { configurable: true, value: undefined });
    });
    const p = await open(fallback);
    await openRecords(p);
    await plus(p).tap();
    await strength(p).waitFor();
    await name(p.locator('nav'), '动作').tap();
    await strength(p).waitFor({ state: 'hidden' });
    assert(await plus(p).isVisible(), 'fallback must consume the covered tab tap');
    await keyboardOrder(p);
    await p.keyboard.press('Escape');
    await strength(p).waitFor({ state: 'hidden' });
    await focused(p, plus(p));
    await count(p, 0);
    await plus(p).tap();
    await strength(p).tap();
    await editor(p).waitFor();
    await name(p, '返回训练记录').tap();
    assert.equal(await records(p).count(), 1);
  } finally {
    await fallback.close();
  }
}
