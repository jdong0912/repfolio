import assert from 'node:assert/strict';
import { pack } from '../app/archive.js';
import { fixture } from './fixture.js';

export async function overlayFlow({ browser, options, open, openBackup, saved, pick }) {
  const bytes = Buffer.from(await (await pack(fixture())).arrayBuffer());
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
      const jump = p.getByRole('button', { name: /选择年月/ });
      const prev = await jump.getAttribute('aria-label');
      await jump.tap(); await modal.getByLabel('月份').selectOption('3');
      await tapOutside(); await count(0); assert.equal(await jump.getAttribute('aria-label'), prev);
      await btn('新建训练').tap(); await btn('动作库').tap();
      await btn('力量训练').waitFor({state:'hidden'});
      assert(await jump.isVisible(), 'dismiss must not navigate to the covered tab');
      await btn('新建训练').tap(); await btn('力量训练').tap();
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
      await btn('更多').tap(); await btn('抹掉全部数据').tap(); await tapOutside(); await count(1);
      await btn('继续').tap(); await tapOutside(); await count(2);
      await p.keyboard.press('Escape'); await count(1); await btn('取消', modal).tap(); await count(0);
      console.log('Overlay app interactions passed at width', width);
    } finally { await context.close(); }
  }
}
