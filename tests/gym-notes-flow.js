import assert from 'node:assert/strict';
import { pack } from '../app/archive.js';
import { fixture } from './fixture.js';
import { testDevice } from './test-device.js';
import { createWorkout } from '../app/workout-model.js';
import { createCardio } from '../app/cardio-model.js';

const stamp = new Date('2028-02-02T12:00:00Z');
const day = '2028-02-02';
const btn = (scope, name) => scope.getByRole('button', { name, exact: true }).last();
const panel = p => p.locator('dialog[open]').last();
const gym = p => p.locator('dialog.gym-detail[open]');
const form = p => gym(p).locator('.gym-note-form');
const field = p => form(p).getByLabel('备注',{exact:true});
const state = p => p.evaluate(async () => {
  const {data, revision} = await (await import('/storage.js')).load();
  return {data, revision};
});
const storedGym = (data, id = 'g') => data.gyms.find(g => g.id === id);
const listGym = (p, id = 'g') => p.locator('.gym-row[data-gym-id="'+id+'"]');
const openGym = async (p, id = 'g') => {
  if (await p.locator('#open-gyms').isVisible()) await p.locator('#open-gyms').tap();
  await listGym(p,id).tap(); await gym(p).waitFor();
};
const close = p => btn(panel(p), '关闭').tap();

export async function gymNotesFlow({ browser, options, open, openBackup, exportBackup, pick, saved, disconnect, connect }) {
  for (const width of [320,390]) {
    const context = await testDevice(browser, {...options, viewport:{width,height:740}});
    let restored;
    const marker = '器械区在二楼';
    const note = '从东门进，' + marker + '。\n周末人少，杠铃区在入口右侧。  ';
    try {
      await context.addInitScript(() => {
        const viewport = Object.assign(new EventTarget(), { height:innerHeight, offsetTop:0, scale:1 });
        Object.defineProperty(window,'visualViewport',{value:viewport});
        window.gymNoteKeyboard = loss => {
          viewport.height = innerHeight - loss;
          viewport.dispatchEvent(new Event('resize'));
        };
      });
      const p = await open(context);
      const source = fixture(2);
      const g = storedGym(source.data);
      g.extra = { preserved:true };
      if (width === 390) g.notes = null;
      source.data.gyms.push({ id:'legacy', name:'合成分店', notes:'旧备注原样还原 <b>仅文本</b>' });
      source.data.gym_order = { version:1, ids:['g','legacy'] };
      const venue = { gym_id:'g', gym_name:g.name, date:day };
      source.data.workouts = [{ ...createWorkout(stamp), name:'合成力量', ...venue }];
      source.data.cardio = [{ ...createCardio('run',stamp), duration_s:1200, ...venue }];
      const restore = async (page, bytes) => {
        await page.clock.setFixedTime(stamp);
        await openBackup(page); await pick(page,bytes); await btn(panel(page),'确认导入').tap(); await saved(page);
      };
      await restore(p,Buffer.from(await (await pack(source)).arrayBuffer()));
      await openGym(p,'legacy');
      await gym(p).getByText('旧备注原样还原 <b>仅文本</b>',{exact:true}).waitFor();
      assert.equal(await gym(p).locator('.gym-note-text b').count(),0,'imported notes remain plain text');
      // Without a city, the identity action stays at the same right rail.
      const legacy = gym(p);
      assert.equal(await legacy.locator('.gym-identity .hint').count(),0);
      const emptyManage = btn(legacy,'管理器械');
      assert.equal(await emptyManage.innerText(),'管理');
      await legacy.getByRole('heading',{name:'场馆器械 · 0',exact:true}).waitFor();
      await emptyManage.focus();
      await p.keyboard.press('Enter');
      await panel(p).getByRole('heading',{name:'选择器械',exact:true}).waitFor();
      await btn(panel(p),'取消').tap();
      await emptyManage.waitFor();
      await btn(legacy,'编辑健身房').tap();
      await btn(panel(p),'取消').tap();
      await emptyManage.waitFor();
      await close(p);
      await openGym(p);
      const original = await state(p);
      assert.equal(await gym(p).locator('.gym-note-text').count(),0);
      assert.equal(await gym(p).getByRole('heading',{name:'备注',exact:true}).count(),0);
      await btn(gym(p),'添加备注').tap();
      assert.equal(await field(p).inputValue(),'');
      assert.equal(await field(p).evaluate(n => document.activeElement === n),true);
      assert.equal(await field(p).evaluate(n => parseFloat(getComputedStyle(n).fontSize) >= 16),true);
      await field(p).fill('未提交草稿');
      const modalRect = await gym(p).boundingBox();
      assert(modalRect?.y > 10);
      await p.touchscreen.tap(8,5);
      await p.keyboard.press('Escape');
      assert.equal(await field(p).inputValue(),'未提交草稿');
      assert.equal(await gym(p).evaluate(n=>n.open),true);
      assert.equal(await btn(gym(p),'关闭').isVisible(),false);
      assert.equal(await gym(p).locator('button').filter({hasText:/^编辑健身房$/}).evaluate(n=>n.inert),true);
      await btn(form(p),'取消').tap();
      await btn(gym(p),'添加备注').waitFor();
      assert.equal(await btn(gym(p),'添加备注').evaluate(n=>document.activeElement===n),true);
      assert.deepEqual(await state(p),original);

      await btn(gym(p),'添加备注').tap();
      await field(p).fill(note);
      await p.evaluate(() => window.gymNoteKeyboard(190));
      await p.waitForFunction(() => {
        const box = document.querySelector('dialog.gym-detail').getBoundingClientRect();
        return document.documentElement.hasAttribute('data-soft-keyboard') &&
          Math.abs(box.bottom - visualViewport.height) < 2;
      });
      assert.equal(await field(p).inputValue(),note);
      await p.evaluate(() => window.gymNoteKeyboard(0));
      await p.waitForFunction(() => !document.documentElement.hasAttribute('data-soft-keyboard'));
      if (process.env.REPFOLIO_GYM_NOTE_SHOTS && browser.browserType().name() === 'chromium')
        await p.screenshot({path:process.env.REPFOLIO_GYM_NOTE_SHOTS + '/repfolio-gym-notes-edit-' + width + '.png'});

      // Abort the real read/write transaction, not a mocked editor promise.
      await p.evaluate(() => {
        const transaction = IDBDatabase.prototype.transaction;
        IDBDatabase.prototype.transaction = function (names, mode, ...rest) {
          const tx = transaction.call(this,names,mode,...rest);
          if (mode === 'readwrite') {
            IDBDatabase.prototype.transaction = transaction;
            queueMicrotask(() => tx.abort());
          }
          return tx;
        };
      });
      await btn(form(p),'保存').tap();
      await gym(p).getByRole('alert').filter({hasText:/保存失败/}).waitFor();
      assert.equal(await field(p).inputValue(),note);
      assert.deepEqual(await state(p),original);
      await btn(form(p),'保存').tap();
      await form(p).waitFor({state:'detached'});
      const noteText = gym(p).locator('.gym-note-text');
      assert.equal(await noteText.textContent(),note);
      // Compare actual text runs, not full-width button boxes (a padded
      // button can otherwise appear aligned while its label is inset).
      const layout = await gym(p).evaluate(sheet => {
        const textRect = element => {
          const range = document.createRange();
          range.selectNodeContents(element.firstChild);
          return range.getBoundingClientRect();
        };
        const get = selector => sheet.querySelector(selector);
        const history = get('.gym-history-entry');
        const manage = get('.gym-detail-heading button');
        const note = get('.gym-note-header button');
        const edit = get('.gym-identity-entry');
        const rows = [['.gym-identity .hint',edit],['.gym-note-header h3',note],['.gym-detail-heading h3',manage]];
        return {
          starts: ['.bar h2','.gym-identity .hint','.gym-note-header h3',
            '.gym-note-text','.gym-history-entry','.gym-detail-heading h3']
            .map(s => textRect(get(s)).left),
          ends: rows.map(([,button]) => textRect(button).right),
          align: rows.map(([heading,button]) => {
            const left = get(heading).getBoundingClientRect(), right = button.getBoundingClientRect();
            return Math.abs((left.top + left.bottom) - (right.top + right.bottom)) <= 2 &&
              left.right <= right.left && right.width >= 44 && right.height >= 44;
          }),
          arrows: [get('.gym-history-entry .arrow'),get('.gym-equipment .arrow')]
            .map(n => n.getBoundingClientRect().right),
          gap: history.getBoundingClientRect().top - get('.gym-note-text').getBoundingClientRect().bottom,
          heights: [history,manage,get('.gym-note-entry')].map(n => n.getBoundingClientRect().height),
        };
      });
      assert(Math.max(...layout.starts) - Math.min(...layout.starts) <= 1, 'detail text rail');
      assert(Math.max(...layout.ends) - Math.min(...layout.ends) <= 1, 'right text rail');
      assert(layout.align.every(Boolean), 'single inline rows with non-overlapping touch targets');
      assert.equal(await btn(gym(p),'管理器械').innerText(),'管理');
      assert(Math.abs(layout.arrows[0] - layout.arrows[1]) <= 1, 'history and inventory chevrons');
      assert(layout.gap >= 8 && layout.heights.every(h => h >= 44), 'section rhythm and tap targets');
      const written = await state(p);
      assert.equal(written.revision,original.revision + 1);
      assert.deepEqual(written.data,{...original.data,gyms:[{...storedGym(original.data),notes:note},storedGym(original.data,'legacy')]});
      assert.equal(await btn(gym(p),'编辑场馆备注').evaluate(n=>document.activeElement===n),true);
      await btn(gym(p),'编辑场馆备注').tap();
      await btn(form(p),'保存').tap();
      await form(p).waitFor({state:'detached'});
      assert.deepEqual(await state(p),written,'an unchanged save makes no write');
      if (process.env.REPFOLIO_GYM_NOTE_SHOTS && browser.browserType().name() === 'chromium') {
        await p.locator('#message').filter({hasText:/已保存/}).waitFor({state:'hidden'});
        await p.screenshot({path:process.env.REPFOLIO_GYM_NOTE_SHOTS + '/repfolio-gym-notes-' + width + '.png'});
      }

      await btn(gym(p),'编辑健身房').tap();
      const identity = panel(p);
      assert.equal(await identity.locator('textarea').count(),0);
      await identity.getByLabel('健身房名称',{exact:true}).fill('合成重新命名场馆');
      await identity.locator('input[type=file]').setInputFiles('dist/icon-512.png');
      await btn(identity,'保存').tap();
      await saved(p);
      await openGym(p);
      assert.equal(await noteText.textContent(),note);
      const cover = gym(p).locator('.gym-cover img');
      await cover.waitFor();
      await p.waitForFunction(() => document.querySelector('.gym-cover img')?.naturalWidth === 512);
      await btn(gym(p),'编辑场馆备注').tap();
      await p.evaluate(() => window.gymNoteKeyboard(290));
      await p.waitForFunction(() => {
        const sheet = document.querySelector('dialog.gym-detail'),
          field = sheet.querySelector('textarea').getBoundingClientRect();
        return document.documentElement.hasAttribute('data-soft-keyboard') &&
          field.top >= sheet.querySelector('.bar').getBoundingClientRect().bottom - 1 &&
          field.bottom <= sheet.getBoundingClientRect().bottom + 1;
      });
      assert.equal(await field(p).inputValue(),note);
      await p.evaluate(() => window.gymNoteKeyboard(0));
      await p.waitForFunction(() => !document.documentElement.hasAttribute('data-soft-keyboard'));
      await btn(form(p),'取消').tap();

      // Notes never appear in the gym list, order mode, or gym selection surfaces.
      await close(p);
      assert.equal(await p.locator('#gyms-view').getByText(marker,{exact:false}).count(),0);
      await btn(p,'排序').tap();
      await p.locator('.gym-sort-item[data-gym-id="g"] .gym-sort-grip').press('ArrowDown');
      await p.waitForFunction(() => document.querySelector('.gym-sort-item:last-child')?.dataset.gymId === 'g');
      await btn(p,'完成健身房排序').tap();
      await p.locator('#open-library').tap();
      await btn(p.locator('#filters'),'健身房').tap();
      assert.equal(await panel(p).getByText(marker,{exact:false}).count(),0);
      await btn(panel(p),'取消').tap();
      await p.locator('#rows .row[data-equipment-id="e0"]').tap();
      assert.equal(await panel(p).getByText(marker,{exact:false}).count(),0);
      await btn(panel(p),'编辑所在健身房').tap();
      await panel(p).getByRole('searchbox').fill(marker);
      assert.equal(await panel(p).locator('.link-choice').count(),0);
      await btn(panel(p),'取消').tap(); await close(p);
      await p.locator('#open-records').tap();
      await p.locator('.workout-day[data-date="'+day+'"]').tap();
      await p.locator('.workout-record').getByText('合成力量',{exact:true}).tap();
      await btn(p,'编辑日期与健身房').tap();
      assert.equal(await panel(p).locator('select[name="workout-gym"]').getByText(marker,{exact:false}).count(),0);
      await btn(panel(p),'取消').tap();
      await btn(p,'返回训练记录').tap();
      await p.locator('.workout-record').getByText('跑步',{exact:true}).tap();
      await btn(p,'编辑').tap();
      assert.equal(await p.locator('.cardio-form select[name="gym"]').getByText(marker,{exact:false}).count(),0);
      await btn(p,'‹ 详情').tap(); await btn(p,'‹ 训练').tap();

      await disconnect(context);
      await p.reload(); await openGym(p);
      assert.equal(await noteText.textContent(),note);
      assert.equal(await gym(p).locator('.gym-note-text').evaluate(n=>n.scrollWidth<=n.clientWidth),true);
      await close(p); await connect(context);
      const {bytes,snapshot} = await exportBackup(p);
      assert.equal(storedGym(snapshot.data).notes,note);
      assert.deepEqual(snapshot.data.gym_order.ids,['legacy','g']);
      assert.deepEqual(snapshot.data.gym_equipment,source.data.gym_equipment);
      assert.deepEqual(snapshot.data.workouts,source.data.workouts);
      assert.deepEqual(snapshot.data.cardio,source.data.cardio);

      restored = await testDevice(browser,{...options,viewport:{width,height:740}});
      const receiver = await open(restored);
      await restore(receiver,bytes); await openGym(receiver);
      assert.equal(await gym(receiver).locator('.gym-note-text').textContent(),note);
      await btn(gym(receiver),'编辑场馆备注').tap();
      await field(receiver).fill('  \n  ');
      await btn(form(receiver),'保存').tap();
      await btn(gym(receiver),'添加备注').waitFor();
      assert(!Object.hasOwn(storedGym((await state(receiver)).data),'notes'));
      await receiver.touchscreen.tap(8,5);
      await gym(receiver).waitFor({state:'detached'});
      console.log('Gym notes on ' + browser.browserType().name() + ' ' + width +
        'px: editing, protective dismissal, failed save/retry, privacy, order, name/cover, offline and backup passed');
    } finally {
      await connect(context);
      await restored?.close();
      await context.close();
    }
  }
}
