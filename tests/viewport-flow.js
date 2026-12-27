import { openSettings } from './settings-navigation.js';
import { testDevice } from './test-device.js';
import assert from 'node:assert/strict';
import { pack } from '../app/archive.js';
import { fixture } from './fixture.js';

const name = '健身房名称';
const openSheet = 'dialog[open]';

// Desktop browser automation cannot raise the iPhone keyboard. Drive the
// measurements the app reads, and exercise the real controls and CSS layout.
export async function mobileViewportFlow(browser, options, open) {
  const context = await testDevice(browser, options);
  try {
    await context.addInitScript(() => {
      const viewport = Object.assign(new EventTarget(), {
        height: window.innerHeight - 52, offsetTop: 0, scale: 1,
      });
      Object.defineProperty(window, 'visualViewport', { value: viewport });
      window.sampleViewport = ({ loss, top, scale, event }) => {
        Object.assign(viewport, { height: window.innerHeight - loss, offsetTop: top, scale });
        if (event === 'pageshow') window.dispatchEvent(new Event(event));
        else viewport.dispatchEvent(new Event(event));
      };
    });
    const page = await open(context);
    const screen = (loss, top = 0, scale = 1, event = 'resize') =>
      page.evaluate(async (sample) => {
        window.sampleViewport(sample);
        // Check the settled state, not the frame before the app reconciles it.
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      }, { loss, top, scale, event });
    const focused = (control) =>
      control.evaluate((element) => document.activeElement === element);
    const geometry = (loss = 0, top = 0, nativeResize = false) => page.waitForFunction(([loss, top, nativeResize]) => {
      const close = (actual, expected) => Math.abs(actual - expected) <= 1;
      const inline = document.documentElement.style;
      const app = document.querySelector('#app').getBoundingClientRect();
      const dock = document.querySelector('.dock').getBoundingClientRect();
      const sheet = Array.from(document.querySelectorAll('dialog[open]')).at(-1);
      const bottom = window.innerHeight - loss + top;
      const rect = sheet?.getBoundingClientRect();
      const panelFits = rect && rect.top >= top - 1 && rect.bottom <= bottom + 1;
      const panelAnchor = panelFits && (matchMedia('(min-width: 700px)').matches
        ? close((rect.top + rect.bottom) / 2, (top + bottom) / 2)
        : close(rect.bottom, bottom));
      const anchored = close(app.top, top) && close(app.bottom, bottom) &&
        (sheet ? panelAnchor : loss || nativeResize
          ? dock.height === 0 && close(document.querySelector('#content').getBoundingClientRect().bottom, bottom)
          : dock.height > 0 && close(dock.bottom, bottom));
      const properties = ['--visible-height', '--visible-top', '--visible-bottom'];
      return anchored && properties.every((property) => Boolean(inline.getPropertyValue(property)) === Boolean(loss));
    }, [loss, top, nativeResize]);
    const button = (label, scope = page) => scope.getByRole('button', { name: label, exact: true });
    const dismissField = async (field) => {
      // Model the iOS focus loss without claiming Playwright opens its IME.
      // Emit a stale viewport sample before and after blur, with no real resize.
      await field.evaluate((element) => element.blur());
      await geometry();
      await screen(249, 16, 1, 'scroll');
      await geometry();
    };
    const formFont = async (field) => assert(
      await field.evaluate((element) => parseFloat(getComputedStyle(element).fontSize) >= 16)
    );

    // No input or keyboard owns the stale initial sample.
    await geometry();
    await openSettings(page);
    await button('备份与恢复').tap();
    const seed = await pack(fixture(24));
    await page.locator('dialog[open] input[type=file]').last().setInputFiles({
      name: 'synthetic.zip', mimeType: 'application/zip', buffer: Buffer.from(await seed.arrayBuffer()),
    });
    await button('确认导入').tap();
    await page.locator(openSheet).first().waitFor({ state: 'detached' });
    await page.locator('#open-gyms').tap();
    await button('添加健身房').tap();
    let panel = page.getByRole('dialog', { name: '添加健身房', exact: true });
    const gymName = panel.getByLabel(name, { exact: true });
    await formFont(gymName);
    await gymName.tap();
    assert(await focused(gymName));
    await screen(249, 16);
    await geometry(249, 16);

    // Field-to-field transition keeps the sheet above the actual keyboard.
    const city = panel.getByLabel('城市（可选）', { exact: true });
    await city.tap();
    assert(await focused(city));
    await geometry(249, 16);
    // Keyboard Done can restore most of the height without blurring the field.
    await screen(39, 6);
    await geometry();
    assert(await focused(city));
    // Reopen and let iOS blur the field, but continue reporting stale geometry.
    await screen(249, 16);
    await geometry(249, 16);
    await panel.getByRole('heading', { name: '添加健身房' }).tap();
    await dismissField(city);
    await button('取消', panel).tap();
    await panel.waitFor({ state: 'detached' });
    await screen(249, 16, 1, 'pageshow');
    await geometry();

    // Save while editing still works and clears the override on sheet close.
    await button('添加健身房').tap();
    panel = page.getByRole('dialog', { name: '添加健身房', exact: true });
    await panel.getByLabel(name, { exact: true }).fill('Viewport Gym');
    await screen(249, 16);
    await geometry(249, 16);
    await button('保存', panel).tap();
    await panel.waitFor({ state: 'detached' });
    await geometry();
    await page.getByText('Viewport Gym', { exact: true }).waitFor();

    // Search shares the keyboard session, but intentional pinch zoom does not.
    await page.locator('#open-library').tap();
    const search = page.locator('#search');
    await formFont(search);
    await screen(0);
    await search.tap();
    await search.fill('测试');
    await geometry(); // Focus with hardware keyboard: navigation stays available.
    const position = () => page.locator('#content').evaluate((node) => node.scrollTop);
    await page.locator('#content').evaluate((node) => { node.scrollTop = 80; });
    const beforeTyping = await position();
    assert(beforeTyping > 0);
    await screen(249, 16);
    await geometry(249, 16); // Overlay: no tab bar or reserved gap above the keyboard.
    assert(await focused(search));
    assert.equal(await search.inputValue(), '测试');
    await screen(0); // iOS Done can dismiss the keyboard without blurring.
    await geometry();
    assert(await focused(search));
    assert.equal(await position(), beforeTyping);
    // A host that resizes both viewports (rather than overlaying) also frees the row.
    await page.setViewportSize({ ...options.viewport, height: options.viewport.height - 240 });
    await screen(0);
    await geometry(0, 0, true);
    await page.setViewportSize(options.viewport);
    await screen(0);
    await geometry();
    assert(await focused(search));
    assert.equal(await search.inputValue(), '测试');
    await search.fill('');
    await screen(249, 16);
    await geometry(249, 16);
    await screen(310, 62, 1.25, 'scroll');
    await geometry();
    await screen(249, 16, 1, 'scroll');
    await geometry(249, 16);
    await dismissField(search);

    // New action starts normally, and still saves after a landscape resize.
    await button('新建').tap();
    await page.locator('dialog[open] .create-type').filter({ hasText: /^器械$/ }).tap();
    panel = page.getByRole('dialog', { name: '新建器械', exact: true });
    const machine = panel.getByLabel('器械名称', { exact: true }).filter({ visible: true });
    await formFont(machine);
    await machine.fill('Viewport Machine');
    await panel.getByLabel('主力部位', { exact: true }).selectOption('chest');
    await page.setViewportSize({ width: 844, height: 390 });
    await screen(140, 8);
    await geometry(140, 8);
    await button('保存', panel).tap();
    await panel.waitFor({ state: 'detached' });
    await geometry();
    await page.setViewportSize(options.viewport);
    await screen(52);
    await geometry();

    // Detail → inline note editor; dismissing it doesn't expose the dock
    // or change the underlying list's scroll position.
    const content = page.locator('#content');
    const row = page.locator('#library-view [data-equipment-id="e17"]');
    await row.scrollIntoViewIfNeeded();
    const scroll = await content.evaluate((node) => node.scrollTop);
    assert(scroll > 0);
    await row.tap();
    const detail = page.getByRole('dialog', { name: 'B 测试器械17', exact: true });
    await button('编辑用法', detail).first().tap();
    panel = detail.locator('.inline-equipment-editor');
    const note = panel.getByLabel('动作备注', { exact: true });
    await formFont(note);
    await note.tap();
    await screen(245, 11);
    await geometry(245, 11);
    await dismissField(note);
    await button('取消', panel).tap();
    await panel.waitFor({ state: 'detached' });
    assert.equal(await page.locator(openSheet).count(), 1);
    assert.equal(await page.locator('.dock').isVisible(), false);
    await geometry();
    await button('关闭', detail).tap();
    await detail.waitFor({ state: 'detached' });
    await geometry();
    assert.equal(await content.evaluate((node) => node.scrollTop), scroll);
  } finally {
    await context.close();
  }
}
