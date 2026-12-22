import assert from 'node:assert/strict';
import { testDevice } from './test-device.js';
import { pack } from '../app/archive.js';
import { sortGyms } from '../app/gyms.js';
import { fixture } from './fixture.js';

const btn = (p, name) => p.getByRole('button', {name, exact:true});
const panel = p => p.locator('dialog[open]').last();
const state = p => p.evaluate(async () => {
  const {data, revision} = await (await import('/storage.js')).load();
  return {data, revision};
});
const shown = (p, sorting) => p.locator(sorting ? '.gym-sort-item' : '.gym-row')
  .evaluateAll(rows => rows.map(row => row.dataset.gymId));
const untilOrder = (p, ids) => p.waitForFunction(expected =>
  JSON.stringify([...document.querySelectorAll('.gym-sort-item')].map(row => row.dataset.gymId)) ===
  JSON.stringify(expected), ids);
const enterGyms = async p => {
  if (await p.locator('#open-gyms').isVisible()) await p.locator('#open-gyms').tap();
  await p.locator('#gyms-view:visible').waitFor();
};

export async function gymOrderFlow({browser, options, open, openBackup, exportBackup, pick, saved, disconnect, connect}) {
  for (const width of [320,390]) {
    const context = await testDevice(browser, {...options, viewport:{width,height:640}});
    let restored;
    try {
      const p = await open(context);
      const initial = fixture();
      initial.data.gyms = Array.from({length:12}, (_,i) => ({
        id:i === 0 ? 'g' : 'gym-' + i, name:'测试场馆 ' + (i + 1),
        city:['Austin','Boston','Chicago','Denver'][Math.floor(i/3)], marker:i,
        ...(i === 0 ? {cover_image:'media/sample.png'} : {}),
      }));
      delete initial.data.future;
      const expectedInitial = sortGyms(initial.data.gyms).map(gym => gym.id);
      const file = Buffer.from(await (await pack(initial)).arrayBuffer());
      const restore = async (page, bytes) => {
        await openBackup(page); await pick(page, bytes);
        await btn(panel(page), '确认导入').tap(); await saved(page);
      };
      await restore(p, file);
      await enterGyms(p);
      const before = await state(p);
      assert.deepEqual(await shown(p,false), expectedInitial);
      assert.equal(await p.locator('.gym-sort-grip').count(), 0);
      const sort = btn(p,'排序');
      assert.equal((await sort.textContent()).trim(), '', 'normal header shows only the icon');
      assert.equal(await sort.getAttribute('aria-label'), '排序');
      assert.equal(await sort.locator('svg').getAttribute('aria-hidden'), 'true');
      assert.equal(await sort.locator('svg path').getAttribute('d'), 'M4 6h10M4 12h7M4 18h5m8-9v10m-3-3 3 3 3-3');
      const tapBox = await sort.boundingBox();
      const plusBox = await btn(p,'添加健身房').boundingBox();
      assert(tapBox.width >= 44 && tapBox.height >= 44 && tapBox.x + tapBox.width <= plusBox.x &&
        Math.abs(tapBox.y + tapBox.height/2 - plusBox.y - plusBox.height/2) <= 1);
      await sort.tap();
      await untilOrder(p,expectedInitial);
      const done = btn(p,'完成健身房排序');
      assert.equal((await done.textContent()).trim(), '完成');
      await done.tap();
      assert(await sort.evaluate(node => node === document.activeElement));
      await sort.press('Enter');
      await untilOrder(p,expectedInitial);
      assert(await done.evaluate(node => node === document.activeElement));
      assert.equal(await p.locator('.gym-row').count(), 0);
      assert.equal(await p.locator('.gym-sort-grip').count(), 12);
      assert.equal(await p.locator('#open-library').isVisible(), true);
      const grip = id => p.locator('.gym-sort-item[data-gym-id="' + id + '"] .gym-sort-grip');
      const box = await grip('g').boundingBox();
      assert(box.width >= 44 && box.height >= 44 && box.x >= 0 && box.x + box.width <= width + 1);

      // Pointer path crosses several cities and must autoscroll beyond the
      // first viewport. Use trusted touches in Chromium; Playwright WebKit
      // exposes trusted mouse drag and trusted tap, but not touch-move.
      const engine = browser.browserType().name();
      const start = {x:Math.round(box.x + box.width/2),y:Math.round(box.y + box.height/2)};
      const end = {x:start.x,y:Math.round((await p.locator('#content').boundingBox()).height - 12)};
      const client = engine === 'chromium' ? await context.newCDPSession(p) : null;
      const touch = (type, point) => client.send('Input.dispatchTouchEvent', {type,
        touchPoints:point ? [{...point,id:1}] : []});
      // Cancellation leaves the list and the durable revision untouched.
      if (client) {
        await touch('touchStart',start);
        await touch('touchMove',{x:start.x,y:start.y + 65});
        await touch('touchCancel');
      } else {
        await p.mouse.move(start.x,start.y); await p.mouse.down();
        await p.mouse.move(start.x,start.y + 65,{steps:5});
        await p.keyboard.press('Escape'); await p.mouse.up();
      }
      assert.deepEqual(await shown(p,true),expectedInitial);
      assert.equal((await state(p)).revision,before.revision);
      if (client) {
        await touch('touchStart',start);
        for (let i=1;i<=8;i++) await touch('touchMove',{x:start.x,y:Math.round(start.y + i*(end.y-start.y)/8)});
      } else {
        await p.mouse.move(start.x,start.y); await p.mouse.down();
        await p.mouse.move(start.x, end.y, {steps:10});
      }
      await p.waitForFunction(() => document.querySelector('#content').scrollTop >= 490);
      assert.deepEqual(await shown(p,true), expectedInitial, 'drag previews without changing reading order');
      await p.waitForFunction(() => {
        const s=document.querySelector('#content'); return s.scrollHeight - s.clientHeight - s.scrollTop <= 2;
      });
      if (client) await touch('touchEnd'); else await p.mouse.up();
      let expected = [...expectedInitial.slice(1),'g'];
      await untilOrder(p,expected);
      assert.equal(await panel(p).count(),0,'drag does not open the movement menu or gym');
      assert.equal((await state(p)).revision,before.revision + 1);
      const stored = await state(p);
      assert.deepEqual(stored.data.gym_order,{version:1,ids:expected});
      assert.deepEqual(stored.data.gym_equipment,before.data.gym_equipment);
      assert.deepEqual(stored.data.gyms,before.data.gyms);
      assert.deepEqual(stored.data.equipment,before.data.equipment);

      // The handle's native click exposes screen-reader/touch move controls.
      await grip('g').tap();
      assert.equal(await btn(panel(p),'向下移').isDisabled(),true);
      await btn(panel(p),'向上移').tap();
      [expected[10],expected[11]] = [expected[11],expected[10]];
      await untilOrder(p,expected);
      await p.waitForFunction(() => document.activeElement?.closest('li')?.dataset.gymId === 'g');
      await grip('g').press('ArrowDown');
      [expected[10],expected[11]] = [expected[11],expected[10]];
      await untilOrder(p,expected);
      await p.waitForFunction(() => /第 12 项/.test(document.querySelector('.gym-order-live').textContent));

      // One temporary failed storage open must not change displayed or saved
      // order. A repeat move succeeds without refreshing or losing gym data.
      const rev = (await state(p)).revision;
      await p.evaluate(() => {
        const open = IDBFactory.prototype.open;
        IDBFactory.prototype.open = function (...args) {
          IDBFactory.prototype.open = open;
          const request = {error:new DOMException('test quota', 'QuotaExceededError')};
          queueMicrotask(() => request.onerror());
          return request;
        };
      });
      await grip('g').press('ArrowUp');
      await p.getByRole('alert').filter({hasText:'排序未保存'}).waitFor();
      assert.deepEqual(await shown(p,true),expected);
      assert.equal((await state(p)).revision,rev);
      await grip('g').press('ArrowUp');
      [expected[10],expected[11]] = [expected[11],expected[10]];
      await untilOrder(p,expected);
      assert.equal(await p.locator('.gym-order-problem').isVisible(),false);
      if (process.env.REPFOLIO_GYM_ORDER_SCREENSHOTS)
        await p.screenshot({path:process.env.REPFOLIO_GYM_ORDER_SCREENSHOTS + '/gym-order-' + engine + '-' + width + '.png'});

      await btn(p,'完成健身房排序').tap();
      assert.deepEqual(await shown(p,false),expected);
      await p.locator('.gym-row[data-gym-id="g"]').tap();
      await panel(p).getByRole('heading',{name:'测试场馆 1',exact:true}).waitFor();
      await btn(panel(p),'编辑健身房').tap();
      await panel(p).getByLabel('健身房名称',{exact:true}).fill('更名测试馆');
      await panel(p).getByLabel('城市（可选）',{exact:true}).fill('Aachen');
      await btn(panel(p),'保存').tap();
      await saved(p);
      assert.deepEqual(await shown(p,false),expected);

      await btn(p,'添加健身房').tap();
      await panel(p).getByLabel('健身房名称',{exact:true}).fill('新测试馆');
      await panel(p).getByLabel('城市（可选）',{exact:true}).fill('AAA');
      await btn(panel(p),'保存').tap();
      await saved(p);
      const added = (await state(p)).data.gyms.find(gym => gym.name === '新测试馆').id;
      expected.push(added);
      assert.deepEqual(await shown(p,false),expected);

      await p.locator('.gym-row[data-gym-id="gym-3"]').tap();
      await btn(panel(p),'删除健身房').tap(); await btn(panel(p),'删除健身房').tap();
      await saved(p);
      expected = expected.filter(id => id !== 'gym-3');
      assert.deepEqual((await state(p)).data.gym_order.ids,expected);

      // Normal rows navigate after leaving the explicit mode; the saved order
      // is read offline after reload and from a full backup in a fresh store.
      await btn(p,'排序').tap(); await p.locator('#open-library').tap(); await enterGyms(p);
      assert.equal(await p.locator('.gym-sort-grip').count(),0);
      await disconnect(context);
      await p.reload(); await enterGyms(p);
      assert.deepEqual(await shown(p,false),expected);
      await connect(context);
      const backup = await exportBackup(p);
      assert.deepEqual(backup.snapshot.data.gym_order.ids,expected);
      const bytes = backup.bytes;
      restored = await testDevice(browser,{...options,viewport:{width,height:640}});
      const receiver = await open(restored);
      await restore(receiver,bytes);
      await enterGyms(receiver);
      assert.deepEqual(await shown(receiver,false),expected);
      assert.deepEqual((await state(receiver)).data.gym_equipment,initial.data.gym_equipment);
      console.log('Gym order on ' + engine + ' ' + width + 'px: cross-city autoscroll, saved moves, cancellation, navigation, edits, offline, failure and restore passed');
    } finally { await connect(context); await restored?.close(); await context.close(); }
  }
}
