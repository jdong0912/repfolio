import assert from 'node:assert/strict';
import { testDevice } from './test-device.js';
import { pack } from '../app/archive.js';
import { sortGyms } from '../app/gym-order.js';
import { fixture } from './fixture.js';
import { createWorkout } from '../app/workout-model.js';
import { createCardio } from '../app/cardio-model.js';

const stamp = new Date('2028-02-02T12:00:00Z');
const date = '2028-02-02';
const formerId = 'gym-3', formerName = '测试场馆 4';
const strengthName = '合成场馆力量';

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

async function checkGymLists(p, orderedIds) {
  const before = await state(p);
  const { data } = before;
  const gyms = new Map(data.gyms.map(g => [g.id, g]));
  const title = (id) => [gyms.get(id).name, gyms.get(id).city].filter(Boolean).join(' · ');
  const labels = orderedIds.map(title);
  const linkedIds = new Set(data.gym_equipment.filter(l => l.equipment_id === 'e0').map(l => l.gym_id));
  const linked = orderedIds.filter(id => linkedIds.has(id));
  const active = gyms.has(formerId);
  const options = (select) => select.evaluate(node => [...node.options].map(o => [o.value, o.textContent]));
  const activeOptions = orderedIds.map(id => [id, title(id)]);

  // All catalog entry points keep the all-gyms control first and update only
  // view filters. Select a stable ID whose display position has moved.
  await p.locator('#open-library').tap();
  await btn(p.locator('#filters'), '健身房').tap();
  const choices = panel(p).locator('button.menu');
  assert.deepEqual(await choices.locator('.facet-label').allTextContents(), ['全部健身房', ...labels]);
  assert.deepEqual(await choices.evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-label'))), ['全部健身房', ...labels]);
  const count = id=>new Set(data.gym_equipment.filter(link=>link.gym_id===id).map(link=>link.equipment_id)).size;
  assert.deepEqual(await choices.locator('.facet-count').allTextContents(), orderedIds.map(count).map(String));
  await btn(panel(p), title('g')).tap();
  assert.equal(await p.locator('#rows .row[data-equipment-id="e0"]').count(), 1);
  assert.equal(await p.locator('#rows .row[data-equipment-id="e2"]').count(), 0);
  await btn(p, '清除健身房').tap();
  await p.locator('#rows .row[data-equipment-id="e0"]').tap();

  // The editable summary and checkbox DOM order must agree; searching is a
  // stable subsequence, and leaving a changed draft must not write anything.
  const association = btn(panel(p), '编辑所在健身房');
  assert.equal(await association.locator('.association-first').innerText(), gyms.get(linked[0]).name);
  assert.equal(await association.locator('.association-value').getAttribute('title'), linked.map(title).join('、'));
  await association.tap();
  const boxes = panel(p).locator('.link-choices input[type="checkbox"]');
  const boxIds = (selector = '') => boxes.and(p.locator('input'+selector)).evaluateAll(xs => xs.map(n => n.value));
  assert.deepEqual(await boxIds(), orderedIds);
  assert.deepEqual(await boxIds(':checked'), linked);
  const search = panel(p).getByRole('searchbox', {name:'搜索健身房或城市'});
  await search.fill('Austin');
  const austin = orderedIds.filter(id => gyms.get(id).city === 'Austin');
  assert(austin.length > 1);
  assert.deepEqual(await boxIds(), austin);
  await boxes.first().tap();
  await search.fill('');
  assert.deepEqual(await boxIds(), orderedIds);
  assert.equal((await boxIds(':checked')).includes(austin[0]), !linkedIds.has(austin[0]));
  await btn(panel(p), '取消').tap();
  await btn(panel(p), '关闭').tap();

  // Read-only equipment opened from a particular gym still describes ALL
  // linked venues in personal gym order, not the underlying link order.
  await enterGyms(p);
  await p.locator('.gym-row[data-gym-id="g"]').tap();
  await panel(p).locator('.gym-equipment .row[data-equipment-id="e0"]').tap();
  await panel(p).locator('.association-disclosure summary').tap();
  assert.deepEqual(await panel(p).locator('.association-names > li').allTextContents(), linked.map(title));
  assert.equal(await btn(panel(p), '编辑所在健身房').count(), 0);
  await btn(panel(p), '关闭').tap();
  await btn(panel(p), '关闭').tap();

  await p.locator('#open-records').tap();
  await p.locator('.workout-day[data-date="'+date+'"]').tap();
  await p.locator('.workout-record').getByText(strengthName,{exact:true}).tap();
  await btn(p,'编辑日期与健身房').tap();
  const strength = panel(p).locator('select[name="workout-gym"]');
  assert.deepEqual(await options(strength), [['','不选择健身房'],
    ...(!active ? [[formerId,formerName+'（已删除）']] : []), ...activeOptions]);
  assert.equal(await strength.inputValue(), formerId);
  await strength.selectOption('g');
  await btn(panel(p),'取消').tap();

  await btn(p,'添加动作').tap();
  await btn(panel(p),'健身房').tap();
  assert.deepEqual(await panel(p).locator('.workout-picker-options > button').allTextContents(),
    ['全部健身房', ...labels]);
  await btn(panel(p),title('g')).tap();
  await panel(p).getByPlaceholder('搜索品牌、器械或动作').fill('测试器械0');
  assert.equal(await panel(p).locator('.workout-choice [data-equipment-id="e0"]').count(), 1);
  await btn(panel(p),'取消').tap();
  await btn(p,'返回训练记录').tap();

  await p.locator('.workout-record').getByText('跑步',{exact:true}).tap();
  await btn(p,'编辑').tap();
  const cardio = p.locator('.cardio-form select[name="gym"]');
  assert.deepEqual(await options(cardio), [['','未选择'], ...activeOptions,
    ...(!active ? [[formerId,formerName]] : [])]);
  assert.equal(await cardio.inputValue(), formerId);
  await cardio.selectOption('g');
  await btn(p,'‹ 详情').tap();
  await btn(p,'‹ 训练').tap();

  await btn(p,'新建训练').tap();
  await btn(p,'有氧').tap();
  await p.locator('.cardio-list').getByRole('button',{name:'爬坡',exact:true}).tap();
  assert.deepEqual(await options(cardio), [['','未选择'], ...activeOptions]);
  assert.equal(await cardio.inputValue(), '');
  await btn(p,'‹ 项目').tap();
  await btn(p,'‹ 训练').tap();

  // Opening/selecting/canceling options and filtering must not change any
  // stored data, gym-to-equipment links, choice snapshots, or revision.
  assert.deepEqual(await state(p), before);
}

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
      })).reverse();
      initial.data.gym_equipment.push(
        {equipment_id:'e0',gym_id:'gym-8'}, {equipment_id:'e0',gym_id:'gym-2'});
      const venue = {gym_id:formerId,gym_name:formerName,date};
      initial.data.workouts = [{...createWorkout(stamp), name:strengthName, ...venue}];
      initial.data.cardio = [{...createCardio('run',stamp), duration_s:1200, ...venue}];
      delete initial.data.future;
      const expectedInitial = sortGyms(initial.data.gyms).map(gym => gym.id);
      const file = Buffer.from(await (await pack(initial)).arrayBuffer());
      const restore = async (page, bytes) => {
        await page.clock.setFixedTime(stamp);
        await openBackup(page); await pick(page, bytes);
        await btn(panel(page), '确认导入').tap(); await saved(page);
      };
      await restore(p, file);
      await enterGyms(p);
      if (width === 390) {
        // Reuse the restored directory for the same portrait insets as the calendar.
        await p.setViewportSize({ width:440, height:956 });
        const portrait = await p.locator('.gym-view').evaluate(view => {
          const root = document.documentElement, app = document.querySelector('#app');
          root.style.setProperty('--primary-safe-top', '62px');
          app.style.setProperty('--dock-bottom', '34px');
          const dock = document.querySelector('.dock').getBoundingClientRect();
          const filters = [...view.querySelectorAll('.gym-filter-bar button:not([hidden])')];
          const rows = [...view.querySelectorAll('.gym-row')];
          const hit = button => {
            const { x, y, width, height } = button.getBoundingClientRect();
            return width >= 44 && height >= 44 && button.contains(document.elementFromPoint(x+width/2, y+height/2));
          };
          const result = {
            scroll: document.querySelector('#content').scrollTop,
            filters: filters.filter(hit).length,
            visible: rows.filter(row => row.getBoundingClientRect().bottom <= dock.top).length,
          };
          root.style.removeProperty('--primary-safe-top');
          app.style.removeProperty('--dock-bottom');
          return result;
        });
        assert.deepEqual(portrait, { scroll:0, filters:2, visible:8 });
        await p.setViewportSize({ width, height:640 });
      }
      await checkGymLists(p, expectedInitial);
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
      await checkGymLists(p, expected);
      await enterGyms(p);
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
      await checkGymLists(receiver, expected);
      console.log('All gym lists on ' + engine + ' ' + width + 'px: default, saved and restored order; searches, no writes, and deleted snapshots passed');
      console.log('Gym order on ' + engine + ' ' + width + 'px: cross-city autoscroll, saved moves, cancellation, navigation, edits, offline, failure and restore passed');
    } finally { await connect(context); await restored?.close(); await context.close(); }
  }
}
