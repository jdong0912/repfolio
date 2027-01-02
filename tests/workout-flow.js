import { testDevice, restartInstalledDevice } from './test-device.js';
import assert from 'node:assert/strict';
import { pack } from '../app/archive.js';
import { fixture } from './fixture.js';
import { assertCatalogFilterLayout, assertWorkoutPickerScrollRail, exerciseWorkoutPickerScrollRail } from './catalog-filter-layout.js';
import { selectWorkoutDate, workoutCalendarFlow } from './workout-calendar-flow.js';
import { workoutTypeFlow } from './workout-type-flow.js';
import { freeWeightFlow } from './free-weight-flow.js';
import { query } from '../app/query.js';
import { createWorkout, createWorkoutSet, workoutAction } from '../app/workout-model.js';

const blockNextWorkoutWrite = p => p.evaluate(() => {
  const open = IDBFactory.prototype.open;
  IDBFactory.prototype.open = function (...args) {
    if (args[0] !== 'repfolio') return open.apply(this, args);
    IDBFactory.prototype.open = open;
    const request = { error: new DOMException('test storage failure', 'QuotaExceededError') };
    window.failWorkoutWrite = () => request.onerror();
    return request;
  };
});

export async function workoutFlow({
  browser, options, open, openBackup, exportBackup, saved, pick, disconnect, connect, assertPeerOriginDisconnected, catalogRevision,
}) {
  await freeWeightFlow({ browser, options, open, openBackup, exportBackup, pick, saved });
  await workoutTypeFlow({ browser, options, open, disconnect, connect });
  await workoutCalendarFlow({
    browser, options, open, openBackup, exportBackup, saved, pick, disconnect, connect, catalogRevision,
  });
  let context = await testDevice(browser, options);
  const button = (p, name) => p.getByRole('button', { name, exact: true }).last();
  const click = (p, name) => button(p, name).click();
  const field = (p, name) => p.getByLabel(name, { exact: true }).last();
  const row = (p, id) => p.locator('dialog[open] .row[data-equipment-id="' + id + '"]');
  const noteMarker = '.title .note, [aria-label="有备注"]';
  const expectNoNoteMarker = async (row, kind) => {
    await row.waitFor();
    assert.equal(await row.locator(noteMarker).count(), 0, kind + ' picker row has no note marker');
  };
  const editor = (p) => p.locator('#records-view.workout-open');
  const ready = (p) => p.locator('.workout-save-mark[data-state="idle"]').waitFor({ state: 'attached' });
  const progress = async (p, warmup, formal) => {
    assert.deepEqual(await p.locator('.workout-progress-number').allTextContents(), [warmup, formal]);
  };
  const noDialog = async (p) => {
    try {
      await p.locator('dialog[open]').first().waitFor({ state: 'hidden' });
    } catch (error) {
      const openMessages = await p.locator('dialog[open] .error').allTextContents();
      throw new Error('Workout dialog still open: ' + JSON.stringify(openMessages), { cause: error });
    }
  };
  try {
    let p = await open(context);
    const seed = fixture();
    seed.data.actions.push({
      id: 'body', equipment_id: null, type: 'other', name: '俯卧撑', muscle_tags: ['chest'], notes: '独立动作备注',
    });
    seed.data.equipment.push({ id: 'cs', name: 'Cable Station', brand: 'A', type: 'cable' });
    seed.data.gym_equipment.push({ equipment_id: 'cs', gym_id: 'g' });
    seed.data.cable_metadata = [{ definition_id: 'cable-face-pull', notes: '面拉用法备注', image: null }];
    const seedBytes = Buffer.from(await (await pack(seed)).arrayBuffer());
    await openBackup(p);
    await pick(p, seedBytes);
    await click(p, '确认导入');
    await saved(p);
    await click(p, '训练');
    await click(p, '新建训练');
    await click(p, '自由力量训练');
    await editor(p).waitFor();
    await ready(p);
    assert.equal(await editor(p).locator('.workout-time').textContent(), '00:00');
    await progress(p,'0/0','0/0');
    await click(p, '编辑训练名称');
    await field(p, '训练名称').fill('上肢记录');
    await click(p, '保存');
    await noDialog(p);
    await click(p, '编辑日期与健身房');
    await field(p, '日期').fill('2026-12-01');
    await field(p, '健身房').selectOption('g');
    await click(p, '保存');
    await noDialog(p);

    await click(p, '添加动作');
    await assertCatalogFilterLayout(p,p.locator('dialog[open] .catalog-filters'),4);
    assert.equal(await p.locator('dialog[open] .catalog-tools .catalog-filters').count(),1);
    assert.equal(await p.locator('dialog[open] .catalog-list .row[data-equipment-id="e0"] .library-brand').textContent(),'A');

    await exerciseWorkoutPickerScrollRail(p,p.locator('dialog.workout-picker[open]'),browser.browserType().name());
    await click(p, '部位');
    await assertWorkoutPickerScrollRail(p,p.locator('dialog.workout-picker[open]'),{options:true});
    await click(p, '背');
    await click(p, '健身房');
    await click(p, '测试馆 · 北区');
    await click(p, '品牌');
    await click(p, 'A');
    await field(p, '搜索品牌、器械或动作').fill('测试器械0 对握');
    assert.equal(await p.locator('dialog[open] .workout-choice').count(), 1);
    await expectNoNoteMarker(row(p, 'e0'), 'Equipment');
    await row(p, 'e0').click();
    await p.getByRole('checkbox', { name: '对握', exact: true }).check();
    await click(p, '清空搜索和筛选');
    await field(p, '搜索品牌、器械或动作').fill('面拉');
    await expectNoNoteMarker(row(p, 'cs'), 'Cable');
    await row(p, 'cs').click();
    await p.getByRole('checkbox', { name: '面拉', exact: true }).check();
    assert.equal(await p.locator('.workout-picker-footer .primary').textContent(), '添加 2 个动作',
      'the total includes selections outside the current search');
    await field(p, '搜索品牌、器械或动作').fill('俯卧撑');
    await expectNoNoteMarker(row(p, ''), 'Standalone action');
    await row(p, '').click();
    
    await click(p, '添加 3 个动作');
    await noDialog(p);
    let actions = editor(p).locator('.workout-movement');
    assert.equal(await actions.count(), 3);
    await progress(p,'0/0','0/3');
    assert.equal(await actions.locator(noteMarker).count(), 0);
    let first = actions.first();
    await first.getByRole('radio', { name: 'lb', exact: true }).check();
    await ready(p);
    await first.getByLabel('第 1 组重量', { exact: true }).fill('45');
    await first.getByLabel('第 1 组次数', { exact: true }).fill('8');
    await ready(p);
    // Observe the targeted rows at animation start, independent of frame
    // timing. A failed completion must not signal success until retry commits.
    await p.evaluate(() => {
      const animate = Element.prototype.animate;
      window.setFeedback = new Set();
      Element.prototype.animate = function (...args) {
        const line = this.closest('[data-set-id]');
        if (line) window.setFeedback.add(line.dataset.setId);
        return animate.apply(this, args);
      };
      window.restoreAnimate = () => { Element.prototype.animate = animate; };
    });
    const feedback = () => p.evaluate(() => {
      const ids = [...window.setFeedback];
      window.setFeedback.clear();
      return ids;
    });
    const lines = first.locator('[data-set-id]');
    await blockNextWorkoutWrite(p);
    await click(first, '第 1 组完成');
    await p.waitForFunction(() => typeof window.failWorkoutWrite === 'function');
    await p.evaluate(() => window.failWorkoutWrite());
    await p.locator('.workout-save-mark[data-state="failed"]').waitFor({ state: 'attached' });
    assert.equal(await button(first, '第 1 组完成').getAttribute('aria-pressed'), 'false');
    assert.deepEqual(await feedback(), []);
    await progress(p,'0/0','0/3');
    await click(p, '重试保存');
    await ready(p);
    assert.deepEqual(await feedback(), [await lines.first().getAttribute('data-set-id')]);
    await progress(p,'0/0','1/3');
    assert.equal(await button(first, '第 1 组完成').getAttribute('aria-pressed'), 'true');
    await click(first, '第 1 组选项');
    await click(p, '标为热身组');
    await ready(p);
    await click(first, '＋ 新增一组');
    await ready(p);
    await progress(p,'1/1','0/3');
    assert.deepEqual(await feedback(), [await lines.nth(1).getAttribute('data-set-id')]);
    await p.evaluate(() => window.restoreAnimate());
    assert.equal(await first.getByLabel('第 2 组重量', { exact: true }).inputValue(), '45');
    assert.equal(await button(first, '第 2 组完成').getAttribute('aria-pressed'), 'false');
    const toggleFirst = first.locator('.workout-action-header .row');
    const subtotal = first.locator('.workout-movement-count');
    await toggleFirst.tap();
    assert.equal(await subtotal.textContent(), '1 正式组 · 1 热身组');
    await toggleFirst.tap();
    assert.equal(await subtotal.count(), 0);
    await click(first, '第 2 组选项');
    await click(p, '删除这组');
    await ready(p);
    assert.equal(await first.locator('.workout-set[data-set-id]').count(), 1);
    await progress(p,'1/1','0/2');
    const load = first.getByLabel('第 1 组重量', {exact:true});
    const times = first.getByLabel('第 1 组次数', {exact:true});
    const done = () => button(first,'第 1 组完成');
    await p.evaluate(()=>{
      window.progressPhotos=[...document.querySelectorAll('.workout-action-header .thumb img')];
    });
    await times.fill('');
    await ready(p);
    await progress(p,'0/1','0/2');
    assert.equal(await done().getAttribute('aria-pressed'),'false');
    assert(await times.evaluate(n=>document.activeElement===n),'clearing reps keeps the numeric input focused');
    assert(await p.evaluate(()=>window.progressPhotos.every((img,i)=>img===document.querySelectorAll('.workout-action-header .thumb img')[i])),
      'numeric progress update preserves all thumbnail nodes');
    await times.fill('8');await ready(p);
    await click(first,'第 1 组完成');await ready(p);
    await progress(p,'1/1','0/2');
    await load.fill('');await ready(p);
    await progress(p,'0/1','0/2');
    assert(await load.evaluate(n=>document.activeElement===n));
    await load.fill('0');await ready(p);
    await click(first,'第 1 组完成');await ready(p);
    await progress(p,'1/1','0/2');
    await click(first,'第 1 组完成');await ready(p);
    await progress(p,'0/1','0/2');
    await load.fill('45');await ready(p);
    await click(first,'第 1 组完成');await ready(p);
    await progress(p,'1/1','0/2');
    await p.evaluate(()=>delete window.progressPhotos);


    // The original rank-menu route also remains available. Now exercise the
    // same removal on disposable extra rows using the real mobile editor.
    const originalViewport = p.viewportSize();
    const cdp = browser.browserType().name() === 'chromium' ? await context.newCDPSession(p) : null;
    const swipes = first.locator('.workout-set-swipe');
    async function awaitOffset(row, open) {
      await row.evaluate(async (node, shouldOpen) => {
        const deadline = performance.now()+2500;
        while (performance.now()<deadline) {
          const button = node.querySelector('.workout-swipe-delete');
          const atEnd = node.scrollLeft >= node.scrollWidth-node.clientWidth-1;
          if (shouldOpen ? atEnd && !button.inert : node.scrollLeft<=1 && button.inert) return;
          await new Promise(requestAnimationFrame);
        }
        throw new Error('Set swipe did not settle: '+node.scrollLeft);
      },open);
    }
    async function swipeSet(row, direction, startSelector='.workout-set-check', vertical=false) {
      if (!cdp) {
        // Native WebKit scroll/snap and action state, with real gesture
        // initiation covered by trusted Chromium touch events below.
        await row.evaluate((node, open)=>node.scrollTo({left:open?node.scrollWidth:0}),direction<0);
      } else {
        const target=row.locator(startSelector);
        await target.scrollIntoViewIfNeeded();
        // A newly expanded set can have a DOM rect while its reveal animation
        // still clips that region. Touch the actual visible control, not a
        // following movement occupying the same screen point in that frame.
        const point=await target.evaluate(async node=>{
          const deadline=performance.now()+2500;
          while(performance.now()<deadline){
            const r=node.getBoundingClientRect();
            const point={x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)};
            if(node.contains(document.elementFromPoint(point.x,point.y))) return point;
            await new Promise(requestAnimationFrame);
          }
          throw new Error('Touch target is not hit-testable');
        });
        await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
        for (let step=1;step<=8;step++) {
          await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[
            {x:point.x+(vertical?0:direction*step*12),y:point.y+(vertical?direction*step*12:0)},
          ]});
        }
        await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      }
    }
    try {
      for(const width of [440,320]) {
        await p.setViewportSize({width,height:956});
        await click(first,'＋ 新增一组');await ready(p);
        await click(first,'＋ 新增一组');await ready(p);
        const survivors = await swipes.locator('[data-set-id]').evaluateAll(rows=>rows.map(r=>r.dataset.setId));
        const middle=swipes.nth(1), last=swipes.nth(2);
        assert.equal(await swipes.count(),3);
        await awaitOffset(middle,false);
        const header=first.locator('.workout-action-swipe');
        const headerRow=header.locator('.row');
        assert.equal(await headerRow.getAttribute('aria-expanded'),'true');
        assert.equal(await header.locator('.workout-action-header > button').count(),2,'no persistent delete button in the header');
        assert(await first.locator('.workout-movement-footer').evaluate(footer=>{
          const [add,replace,remove]=footer.querySelectorAll('button');
          const boxes=[add,replace,remove].map(n=>n.getBoundingClientRect());
          return boxes.every(b=>b.width>=44 && b.height>=44 && b.left>=0 && b.right<=innerWidth) &&
            boxes[0].right<=boxes[1].left && boxes[1].right<=boxes[2].left;
        }), 'footer keeps three non-overlapping targets at '+width+'px');
        await awaitOffset(header,false);
        if(cdp) {
          await swipeSet(header,-1,'.workout-tool.accent',true);
          await awaitOffset(header,false);
        }
        await swipeSet(header,-1,'.workout-tool.accent');
        await awaitOffset(header,true);
        assert.equal(await headerRow.getAttribute('aria-expanded'),'true');
        assert.equal(await p.locator('dialog[open]').count(),0,'header swipe alone does not trigger a destructive action or info');
        assert.equal(await swipes.count(),3);
        await swipeSet(header,1,'.workout-tool.accent');
        await awaitOffset(header,false);
        await swipeSet(header,-1,'.workout-tool.accent');
        await awaitOffset(header,true);
        // Header and set reveal surfaces are siblings. Opening a set closes
        // the action strip; it must never reveal or delete the whole action.
        await swipeSet(middle,-1);
        await awaitOffset(middle,true);
        await awaitOffset(header,false);
        await swipeSet(header,-1,'.workout-tool.accent');
        await awaitOffset(header,true);
        await awaitOffset(middle,false);
        await header.locator('.workout-swipe-delete').tap();
        await p.getByRole('heading',{name:'确认移除动作',exact:true}).waitFor();
        await click(p,'取消');
        await noDialog(p);
        await awaitOffset(header,false);
        assert.equal(await swipes.count(),3,'cancel preserves completed and unfinished sets');
        await headerRow.tap();
        assert.equal(await headerRow.getAttribute('aria-expanded'),'false');
        await swipeSet(header,-1,'.workout-tool.accent');
        await awaitOffset(header,true);
        assert.equal(await headerRow.getAttribute('aria-expanded'),'false','collapsed header stays collapsed while swiping');
        await header.locator('.workout-swipe-delete').tap();
        await p.getByRole('heading',{name:'确认移除动作',exact:true}).waitFor();
        await click(p,'取消');
        await noDialog(p);
        assert.equal(await headerRow.getAttribute('aria-expanded'),'false');
        await headerRow.tap();
        assert.equal(await swipes.count(),3);
        // Input-start horizontal movement must not reveal a destructive control.
        if(cdp) {
          await swipeSet(middle,-1,'.workout-number input[name^=weight]');
          await awaitOffset(middle,false);
          await swipeSet(middle,-1,'.workout-set-check',true);
          await awaitOffset(middle,false);
          assert.equal(await middle.locator('.workout-set-check').getAttribute('aria-pressed'),'false','vertical motion must not complete a set');
        }
        await swipeSet(middle,-1);
        await awaitOffset(middle,true);
        assert.equal(await swipes.count(),3,'swipe itself must never delete');
        assert.equal(await middle.locator('.workout-set-check').getAttribute('aria-pressed'),'false');
        assert.equal(await p.locator('dialog[open]').count(),0);
        await swipeSet(middle,1);
        await awaitOffset(middle,false);
        await swipeSet(middle,-1);
        await awaitOffset(middle,true);
        await swipeSet(last,-1);
        await awaitOffset(last,true);
        await awaitOffset(middle,false);
        // Outside interaction closes it but still allows normal controls.
        await first.getByLabel('第 1 组重量',{exact:true}).tap();
        await awaitOffset(last,false);
        assert(await first.getByLabel('第 1 组重量',{exact:true}).evaluate(node=>document.activeElement===node));
        await first.getByLabel('第 1 组重量',{exact:true}).evaluate(node=>node.blur());
        await swipeSet(last,-1);
        await awaitOffset(last,true);
        await last.getByRole('button',{name:'删除第 3 组',exact:true}).tap();
        await ready(p);
        assert.deepEqual(await swipes.locator('[data-set-id]').evaluateAll(rows=>rows.map(r=>r.dataset.setId)),survivors.slice(0,2));
        // Delete the remaining disposable row through the existing menu.
        await click(first,'第 2 组选项');
        await click(p,'删除这组');await ready(p);
        assert.deepEqual(await swipes.locator('[data-set-id]').evaluateAll(rows=>rows.map(r=>r.dataset.setId)),survivors.slice(0,1));
      }
    } finally {
      await cdp?.detach();
      await p.setViewportSize(originalViewport);
    }
    await toggleFirst.tap();
    assert.equal(await subtotal.textContent(), '1 热身组');
    await toggleFirst.tap();
    await first.getByRole('radio', { name: 'kg', exact: true }).check();
    await ready(p);
    await click(first, '＋ 新增一组');
    await ready(p);
    assert.equal(await first.getByLabel('第 1 组重量', { exact: true }).inputValue(), '45');
    const units = () => first.locator('.workout-recorded-unit').allTextContents();
    const secondWeight = first.getByLabel('第 2 组重量', { exact: true });
    assert.equal(await secondWeight.inputValue(), '');
    assert.equal(await first.getByLabel('第 2 组次数', { exact: true }).inputValue(), '8');
    assert.deepEqual(await units(), ['lb', '']);
    assert.equal(await button(first, '第 2 组完成').getAttribute('aria-pressed'), 'false');
    await click(first, '第 1 组选项');
    assert.equal(await p.getByRole('button', { name: /改用/ }).count(), 0);
    await click(p, '取消');
    await secondWeight.fill('0');
    await ready(p);
    assert.deepEqual(await units(), ['lb', ''], 'explicit zero in the selected unit has no annotation');
    await first.getByRole('radio', { name: 'lb', exact: true }).check();
    await ready(p);
    assert.equal(await secondWeight.inputValue(), '0');
    assert.deepEqual(await units(), ['', 'kg'], 'zero is a recorded weight with its original unit');
    await secondWeight.fill('');
    await ready(p);
    assert.deepEqual(await units(), ['', ''], 'clearing a mixed weight removes its annotation in place');
    await secondWeight.fill('10');
    await ready(p);
    assert.deepEqual(await units(), ['', ''], 'fresh weight in a blank row uses the selected unit');
    await first.getByRole('radio', { name: 'kg', exact: true }).check();
    await ready(p);
    assert.deepEqual(await units(), ['lb', 'lb']);
    await click(first, '第 2 组选项');
    await click(p, '改用 kg（清空重量）');
    await ready(p);
    assert.equal(await secondWeight.inputValue(), '');
    assert.equal(await first.getByLabel('第 2 组次数', { exact: true }).inputValue(), '8');
    assert.deepEqual(await units(), ['lb', '']);
    assert.equal(await first.getByLabel('第 1 组重量', { exact: true }).inputValue(), '45');
    await click(first, '查看A 测试器械0 · 对握的详情');
    await p.getByText('另一个动作', { exact: true }).last().waitFor();
    await p.getByText('还没有已完成的历史组。', { exact: true }).waitFor();
    await click(p, '关闭');

    const body = actions.filter({ hasText: '俯卧撑' });
    await click(body, '查看俯卧撑的详情');
    await p.locator('.workout-details[open]').getByText('独立动作备注', { exact: true }).waitFor();
    await click(p, '关闭');
    await body.locator('.row').click();
    await field(body, '第 1 组次数').fill('10');
    await ready(p);
    await click(body, '第 1 组完成');
    await ready(p);
    assert.equal(await button(body, '第 1 组完成').getAttribute('aria-pressed'), 'true');
    const bodyWeight = field(body, '第 1 组重量');
    const bodyUnit = body.locator('.workout-recorded-unit');
    await body.getByRole('radio', { name: 'lb', exact: true }).check();
    await ready(p);
    assert.equal(await bodyWeight.inputValue(), '');
    assert.equal(await bodyUnit.textContent(), '');
    await bodyWeight.fill('5');
    await ready(p);
    assert.equal(await bodyUnit.textContent(), '', 'first weight on a checked bodyweight set uses the selected unit');
    assert.equal(await button(body, '第 1 组完成').getAttribute('aria-pressed'), 'true');
    await body.getByRole('radio', { name: 'kg', exact: true }).check();
    await ready(p);
    assert.equal(await bodyUnit.textContent(), 'lb');
    await bodyWeight.fill('6');
    await ready(p);
    assert.equal(await bodyUnit.textContent(), 'lb', 'editing a recorded weight keeps the original unit');
    assert.equal(await button(body, '第 1 组完成').getAttribute('aria-pressed'), 'true');
    assert.equal(await p.getByRole('button', { name: '调整动作顺序', exact: true }).count(), 1);
    await click(p, '调整动作顺序');
    await click(p, '调整俯卧撑的顺序');
    await click(p, '上移动作');
    await ready(p);
    assert.equal((await p.locator('.workout-sort-row').nth(1).innerText()).includes('俯卧撑'), true);
    await click(p, '完成排序');
    assert.equal((await actions.nth(1).innerText()).includes('俯卧撑'), true);

    // Fail an in-flight numeric write only after a picker confirmation is
    // queued behind it. The sheet must recover, and the editor must keep the
    // value so retry does not drop it or add the uncommitted selection.
    await blockNextWorkoutWrite(p);
    await body.getByLabel('第 1 组次数', { exact: true }).fill('11');
    await click(p, '添加动作');
    await field(p, '搜索品牌、器械或动作').fill('测试器械1');
    await row(p, 'e1').click();
    await p.getByRole('checkbox', { name: '正握', exact: true }).check();
    await click(p, '添加 1 个动作');
    await p.locator('dialog[aria-busy="true"]').waitFor();
    await p.evaluate(() => window.failWorkoutWrite());
    await p.getByText(/有编辑未保存/).waitFor();
    await click(p, '取消');
    await noDialog(p);
    await p.getByText('未保存', { exact: true }).waitFor();
    assert.equal(await body.getByLabel('第 1 组次数', { exact: true }).inputValue(), '11');
    await click(p, '重试保存');
    await ready(p);
    assert.equal(await body.locator('.workout-set[data-set-id]').count(), 1);
    assert.equal(await actions.count(), 3);
    await click(p, '开始训练计时');
    await ready(p);
    await click(p, '返回训练记录');
    await disconnect(context);
    await p.reload();
    await p.locator('#records-view .workout-calendar').waitFor();
    await selectWorkoutDate(p, '2026-12-01');
    await p.locator('.workout-record').filter({ hasText: '上肢记录' }).click();
    await editor(p).waitFor();
    await p.locator('.workout-time').filter({ hasNotText: '00:00' }).waitFor();
    await click(p, '停止训练计时');
    await ready(p);
    await p.reload();
    await p.locator('#records-view .workout-calendar').waitFor();
    await selectWorkoutDate(p, '2026-12-01');
    await p.locator('.workout-record').filter({ hasText: '上肢记录' }).click();
    await button(p, '开始训练计时').waitFor();
    await click(p, '返回训练记录');

    if (browser.browserType().name() === 'webkit') {
      // No origin or live process can supply this data: restart while still disconnected.
      const beforeRestart = await exportBackup(p);
      const revisionBefore = await catalogRevision(p);
      await assertPeerOriginDisconnected();
      context = await restartInstalledDevice(context);
      p = await open(context);
      await assertPeerOriginDisconnected();
      assert.equal(await catalogRevision(p), revisionBefore);
      const afterRestart = await exportBackup(p);
      assert.deepEqual(afterRestart.snapshot.data, beforeRestart.snapshot.data);
      assert.deepEqual([...afterRestart.snapshot.media.keys()].sort(), [...beforeRestart.snapshot.media.keys()].sort());
      for (const [id, blob] of beforeRestart.snapshot.media) {
        const restored = afterRestart.snapshot.media.get(id);
        assert.equal(restored.type, blob.type);
        assert.deepEqual(Buffer.from(await restored.arrayBuffer()), Buffer.from(await blob.arrayBuffer()));
      }
      await click(p, '训练');
      await selectWorkoutDate(p, '2026-12-01');
      await p.locator('.workout-record').filter({ hasText: '上肢记录' }).click();
      await editor(p).waitFor();
      actions = editor(p).locator('.workout-movement');
      first = actions.first();
      assert.equal(await actions.count(), 3);
      await p.locator('.workout-movement').first().locator('.thumb img').evaluate(img => img.decode());
      await click(p, '返回训练记录');
    }

    // A second workout uses precisely the same variation and reads only checked historical sets.
    await click(p, '新建训练');
    await click(p, '自由力量训练');
    await editor(p).waitFor();
    await click(p, '添加动作');
    await field(p, '搜索品牌、器械或动作').fill('对握');
    await row(p, 'e0').click();
    await p.getByRole('checkbox', { name: '对握', exact: true }).check();
    await click(p, '添加 1 个动作');
    await noDialog(p);
    await click(p, '查看A 测试器械0 · 对握的详情');
    assert.equal(await p.locator('.workout-history-set').count(), 1);
    await p.getByText('45 lb × 8', { exact: true }).waitFor();
    await p.getByText('测试馆', { exact: true }).last().waitFor();
    await click(p, '关闭');

    // This session was created later but is being backfilled to a date before
    // the checked reference set: edited local date must win over insertion.
    await click(p, '编辑日期与健身房');
    await field(p, '日期').fill('2026-11-30');
    await click(p, '保存');
    await noDialog(p);
    await click(p, '查看A 测试器械0 · 对握的详情');
    assert.equal(await p.locator('.workout-history-set').count(), 0);
    await p.getByText('还没有已完成的历史组。', { exact: true }).waitFor();
    await click(p, '关闭');
    await click(p, '编辑日期与健身房');
    await field(p, '日期').fill('2026-12-01');
    await click(p, '保存');
    await noDialog(p);
    await click(p, '查看A 测试器械0 · 对握的详情');
    assert.equal(await p.locator('.workout-history-set').count(), 1);
    await p.getByText('45 lb × 8', { exact: true }).waitFor();
    await click(p, '关闭');
    if(await actions.first().locator('.workout-action-header .row').getAttribute('aria-expanded')!=='true') await actions.first().locator('.workout-action-header .row').tap();
    await click(actions.first(), '删除动作');
    await p.getByRole('heading', { name: '确认移除动作', exact: true }).waitFor();
    await p.getByText(/「A 测试器械0 · 对握」及其所有组，不影响动作库或其他训练/).waitFor();
    assert.equal(await actions.count(), 1, 'opening the confirmation must not mutate the workout');
    await click(p, '取消');
    await noDialog(p);
    assert.equal(await actions.count(), 1, 'cancel leaves the action and its sets unchanged');
    await click(actions.first(), '删除动作');
    await click(p, '移除动作');
    await editor(p).getByText('还没有动作', { exact: true }).waitFor();
    await noDialog(p);
    await click(p, '训练选项');
    await click(p, '删除这次训练');
    await p.getByRole('heading', { name: '确认删除训练', exact: true }).waitFor();
    await click(p, '取消');
    await editor(p).waitFor();
    await click(p, '训练选项');
    await click(p, '删除这次训练');
    await click(p, '删除训练');
    await noDialog(p);
    await p.getByRole('heading', { name: '训练', exact: true }).waitFor();
    await selectWorkoutDate(p, '2026-12-01');
    assert.equal(await p.locator('.workout-record').count(), 1);

    const exported = await exportBackup(p);
    assert.equal(exported.snapshot.data.workouts.length, 1);
    const record = exported.snapshot.data.workouts[0];
    const [checkedBodyweight] = record.actions.find((entry) => entry.action_id === 'body').sets;
    assert.deepEqual({ weight: checkedBodyweight.weight, unit: checkedBodyweight.unit, done: checkedBodyweight.done },
      { weight: 6, unit: 'lb', done: true }, 'archived checked set keeps the explicitly recorded original unit');
    assert.equal(record.date, '2026-12-01');
    assert.equal(record.gym_id, 'g');
    assert.equal(record.running_since, null);
    assert.equal(record.actions[0].sets[0].warmup, true);
    assert.equal(record.actions[0].sets[0].unit, 'lb');
    assert.equal(record.actions[0].sets[1].unit, 'kg');
    assert(record.elapsed_ms >= 1000);
    assert.equal(record.actions[1].sets[0].reps, 11);
    await click(p, '抹掉全部数据');
    await click(p, '继续');
    await p.getByRole('dialog',{name:'确认抹掉全部数据'}).getByRole('textbox').fill('抹掉全部数据');
    await click(p, '抹掉全部数据');
    await noDialog(p);
    await openBackup(p);
    await pick(p, exported.bytes);
    await click(p, '确认导入');
    await saved(p);
    await click(p, '训练');
    await selectWorkoutDate(p, '2026-12-01');
    assert.equal(await p.locator('.workout-record').count(), 1);
    await p.locator('.workout-record').filter({ hasText: '上肢记录' }).click();
    await editor(p).waitFor();
    assert.equal(await actions.count(), 3);
    assert.equal(await first.locator('.row').getAttribute('aria-expanded'), 'false');
    await first.locator('.row').click();
    assert.equal(await first.getByLabel('第 1 组重量', { exact: true }).inputValue(), '45');
    await first.locator('.thumb img').evaluate((img) => img.decode());

    // Two real same-origin readers: a stale workout edit must not alter the
    // newer revision, must keep the unsaved draft visible, and must not merge.
    await connect(context);
    const stale = await open(context);
    await click(stale, '训练');
    await selectWorkoutDate(stale, '2026-12-01');
    await stale.locator('.workout-record').filter({ hasText: '上肢记录' }).click();
    await stale.locator('.workout-action-header .row').first().click();
    await stale.getByLabel('第 1 组重量', { exact: true }).fill('46');
    await ready(stale);
    await first.getByLabel('第 1 组重量', { exact: true }).fill('49');
    await p.getByText('未保存', { exact: true }).waitFor();
    await p.getByText(/资料已在其他窗口更新/).waitFor();
    assert.equal(await first.getByLabel('第 1 组重量', { exact: true }).inputValue(), '49');
    await stale.reload();
    await stale.locator('#records-view .workout-calendar').waitFor();
    await selectWorkoutDate(stale, '2026-12-01');
    await stale.locator('.workout-record').filter({ hasText: '上肢记录' }).click();
    await stale.locator('.workout-action-header .row').first().click();
    assert.equal(await stale.getByLabel('第 1 组重量', { exact: true }).inputValue(), '46');
    await stale.close();
  } finally {
    await connect(context);
    await context.close();
  }
  await workoutScrollAndAlignment({ browser, options, open, openBackup, saved, pick, disconnect, connect, exportBackup });
}

async function workoutScrollAndAlignment(runtime) {
  const { browser, options, open, openBackup, saved, pick, disconnect, connect, exportBackup } = runtime;
  const context = await testDevice(browser, { ...options, viewport: { width: 390, height: 650 } });
  // Playwright cannot drive a physical iOS keypad. Supply both its
  // overlay-shaped VisualViewport readings and native layout resizes.
  await context.addInitScript(() => {
    if (localStorage.getItem('test:workout-native-only')) {
      Object.defineProperty(window, 'visualViewport', { configurable: true, value: undefined });
      return;
    }
    const viewport = new EventTarget();
    let occlusion = 0, offset = 0, scale = 1;
    Object.defineProperties(viewport, {
      height: { get: () => Math.max(1, window.innerHeight - occlusion) },
      offsetTop: { get: () => offset },
      scale: { get: () => scale },
    });
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport });
    window.workoutKeyboardSample = (height, top = 0, zoom = 1) => {
      occlusion = height;
      offset = top;
      scale = zoom;
      viewport.dispatchEvent(new Event('resize'));
      viewport.dispatchEvent(new Event('scroll'));
    };
  });
  const p = await open(context);
  const click = (name) => p.getByRole('button', { name, exact: true }).last().click();
  const ready = () => p.locator('.workout-save-mark[data-state="idle"]').waitFor({ state: 'attached' });
  const movementRows = p.locator('.workout-movement[data-workout-action]');
  const positions = p.locator('.workout-sort-row');
  const seed = fixture(20);
  seed.data.equipment[0].name = '训练器械：非常容易换行的长名称，一定不能挤压右边的信息按钮';
  seed.data.equipment[1].name = '短';
  delete seed.data.equipment[1].image;
  seed.data.actions.push({ id: 'polish-bodyweight', equipment_id: null, type: 'other', name: '无器械长名称测试俯卧撑', muscle_tags: ['chest'] });
  for (const type of ['dumbbell','barbell','smith']) seed.data.actions.push({
    id:'polish-'+type, equipment_id:null, type, name:'同名但类型不同', muscle_tags:['chest']
  });
  const workout = createWorkout();
  workout.name = '长列表布局验收';
  const catalog = query(seed.data).sort((a,b) => Number(b.equipment?.id === 'e0') - Number(a.equipment?.id === 'e0'));
  workout.actions = catalog.map((r) => workoutAction(r, r.actions[0]));
  for (const [i, entry] of workout.actions.entries()) {
    entry.sets.push({ ...createWorkoutSet(entry), weight: i + 1, reps: i + 1, done: true });
  }
  const exactSet = workout.actions[0].sets[0];
  exactSet.weight = 45;
  exactSet.unit = 'lb';
  exactSet.warmup = true;
  const blank = () => createWorkoutSet({ ...workout.actions[0], sets: [] });
  workout.actions[0].sets.push(blank(), { ...blank(), weight: 0, reps: 4 });
  seed.data.workouts = [workout];
  async function reopen() {
    if (await p.locator('#open-records').isVisible()) await click('训练');
    await p.locator('.workout-record').filter({ hasText: workout.name }).click();
    assert.equal(await p.locator('.workout-action-header .row[aria-expanded="true"]').count(), 0);
    await p.locator('.workout-action-header .row').first().tap();
    await ready();
  }
  async function bounds(width) {
    await p.setViewportSize({ width, height: 650 });
    await p.waitForFunction(width => document.getElementById('content').clientWidth === width, width);
    const state = await p.evaluate(() => {
      const box = (node) => {
        const r = node.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, width: r.width, height: r.height };
      };
      const sets = [...document.querySelectorAll('.workout-movement:first-child [data-set-id]')];
      const first = sets[0].closest('.workout-movement');
      const title = first.querySelector('.workout-action-header .title');
      const subtitle = first.querySelector('.workout-action-header .sub');
      // Start with the neutral offsets to invalidate WebKit's cached
      // descendant layout after a viewport resize. Measuring the original
      // style first can return the previous width's row height, even after
      // the content viewport width and animation frames have updated.
      title.style.transform = subtitle.style.transform = 'none';
      const gapWithoutOffsets = subtitle.getBoundingClientRect().top - title.getBoundingClientRect().bottom;
      const rowHeightWithoutOffsets = first.querySelector('.workout-action-header').getBoundingClientRect().height;
      title.style.removeProperty('transform');
      subtitle.style.removeProperty('transform');
      const gap = subtitle.getBoundingClientRect().top - title.getBoundingClientRect().bottom;
      const rowHeight = first.querySelector('.workout-action-header').getBoundingClientRect().height;
      return {
        titleLines: box(title).height / parseFloat(getComputedStyle(title).lineHeight),
        gapIncrease: gap - gapWithoutOffsets,
        rowHeight, rowHeightWithoutOffsets,
        titleText: title.textContent,
        titleEllipsized: title.scrollHeight <= title.clientHeight + 1 &&
          title.scrollWidth > title.clientWidth && getComputedStyle(title).whiteSpace === 'nowrap' &&
          getComputedStyle(title).overflow === 'hidden' && getComputedStyle(title).textOverflow === 'ellipsis',
        setEdges: sets.map((s) => {
          const { borderBottomColor, borderBottomWidth } = getComputedStyle(s);
          return [borderBottomColor, borderBottomWidth];
        }),
        movementEdge: getComputedStyle(first).borderBottomColor,
        icons: [...document.querySelectorAll('.workout-action-header > .workout-tool.accent')].map((b) => box(b).left),
        contentWidth: document.getElementById('content').scrollWidth,
        contentHeight: document.getElementById('content').scrollHeight,
        weightHeader: box(document.querySelector('.workout-unit-picker')),
        rankHeader: box(first.querySelector('.workout-set-labels').firstElementChild),
        checkHeader: box(first.querySelector('.workout-set-labels').lastElementChild),
        radioTargets:[...first.querySelectorAll('.workout-unit-picker input')].map(box),
        repsHeader: box(document.querySelector('.workout-reps-label')),
        weight: sets.map((s) => box(s.querySelector('input[name^="weight-"]').closest('.workout-number'))),
        weightInput: sets.map((s) => box(s.querySelector('input[name^="weight-"]'))),
        tracks: sets.map(s=>getComputedStyle(s).gridTemplateColumns.split(' ').map(parseFloat)),
        rank: sets.map(s=>box(s.querySelector('.workout-set-rank'))),
        check: sets.map(s=>box(s.querySelector('.workout-set-check'))),
        reps: sets.map((s) => box(s.querySelector('input[name^="reps-"]'))),
        unit: sets.map((s) => ({ ...box(s.querySelector('.workout-recorded-unit')), value: s.querySelector('.workout-recorded-unit').textContent })),
        alignment: sets.map((s) => getComputedStyle(s.querySelector('input[name^="reps-"]')).textAlign),
        centeredPlaceholder: getComputedStyle(sets[1].querySelector('input[name^="reps-"]'), '::placeholder').textAlign,
        imageBackground: getComputedStyle(document.querySelector('.workout-movement .thumb')).backgroundColor,
        imageBorder: getComputedStyle(document.querySelector('.workout-movement .thumb img')).borderTopWidth,
      };
    });
    assert(state.icons.length > 1 && new Set(state.icons).size === 1, 'info buttons align even on long-title and thumbnail-less rows');
    assert(state.contentWidth <= width && state.contentHeight > 1300, 'no overflow and more than a screen of movements');
    assert(state.titleLines <= 1.05 && state.titleEllipsized, 'expanded long titles remain on one ellipsized line');
    assert.equal(state.titleText,workout.actions[0].name,'the complete historical title remains in the DOM');
    assert(Math.abs(state.gapIncrease - 2) < 0.1, 'title and subtitle gain 2 CSS pixels of separation');
    assert.equal(state.rowHeight, state.rowHeightWithoutOffsets,
      'the title/subtitle offsets do not grow the expanded row');
    assert.deepEqual(state.setEdges, [
      ['rgba(0, 0, 0, 0)', '1px'],
      ['rgba(0, 0, 0, 0)', '1px'],
      ['rgb(240, 241, 244)', '1px'],
    ], 'only borders between the completed warm-up, blank and zero-weight sets are transparent');
    assert.notEqual(state.movementEdge, 'rgba(0, 0, 0, 0)', 'movement boundaries are still visible');
    const center = (q) => (q.left + q.right) / 2;
    for (let i = 0; i < state.weight.length; i++) {
      const { weight, reps, unit, weightHeader, repsHeader } = state;
      assert(Math.abs(center(weightHeader) - center(weight[i])) <= 1, 'unit toggle centers over the whole weight field, including a rare inline suffix');
      assert(Math.abs(center(repsHeader) - center(reps[i])) <= 1, 'reps header and inputs share a vertical centerline');
      assert.equal(state.tracks[i].length,4,'four primary columns, no dedicated unit gutter');
      assert([state.rank[i],state.check[i],state.weightInput[i],...state.radioTargets].every(b=>b.width>=44&&b.height>=44));
      assert(Math.abs(center(state.rankHeader)-center(state.rank[i]))<=1);
      assert(Math.abs(center(state.checkHeader)-center(state.check[i]))<=1);
      if(width===440) assert(Math.max(...state.tracks[i])-Math.min(...state.tracks[i])<=1);
      if(width===440) assert(Math.abs(weight[i].width - reps[i].width)<=1);
      assert.equal(weight[i].height,reps[i].height);
      assert.equal(weight[i].top, reps[i].top);
      if(unit[i].value) {
        assert(unit[i].left>=state.weightInput[i].right && unit[i].right<=weight[i].right+1,
          'mixed unit sits inside its own weight field without overlapping its input');
      } else {
        assert.equal(unit[i].width,0,'ordinary row allocates no suffix space');
        assert.equal(weight[i].width,state.weightInput[i].width);
      }
    }
    assert.deepEqual(state.unit.map(({ value }) => value), ['lb', '', '']);
    assert(state.alignment.every((x) => x === 'center'));
    assert.equal(state.centeredPlaceholder, 'center');
    assert.equal(state.imageBackground, 'rgba(0, 0, 0, 0)');
    assert.equal(state.imageBorder, '0px');
  }
  async function keyboardLayout(width) {
    await p.setViewportSize({ width, height: 650 });
    const first = movementRows.first();
    const reps = first.getByLabel('第 3 组次数', { exact: true });
    const weight = first.getByLabel('第 3 组重量', { exact: true });
    const add = p.locator('.workout-add-action');
    const marker = p.locator('html[data-soft-keyboard]');
    const sample = (occluded, offset = 0, scale = 1) =>
      p.evaluate(([h, y, z]) => window.workoutKeyboardSample(h, y, z), [occluded, offset, scale]);
    const rowFits = () => p.evaluate(() => {
      const row = document.activeElement.closest('.workout-set')?.getBoundingClientRect();
      const scroller = document.getElementById('content').getBoundingClientRect();
      return row && row.top >= scroller.top - 1 && row.bottom <= scroller.bottom + 1;
    });

    const fieldRim = (field) => field.evaluate(input =>
      getComputedStyle(input.closest('.workout-number'), '::before').boxShadow);
    await reps.focus();
    assert.notEqual(await fieldRim(reps), await fieldRim(weight), 'focused set input stands out from its neighbor');
    await sample(28); // Browser chrome or a physical keyboard, not the keypad.
    await add.waitFor();
    assert.equal(await marker.count(), 0, 'hardware keyboard or small toolbar change keeps normal UI');
    await sample(310, 28);
    await marker.waitFor({ state: 'attached' });
    await add.waitFor({ state: 'hidden' });
    assert(await rowFits(), 'focused numeric row must fit above the keypad');
    assert(await first.locator('.workout-add-set').evaluate((b) => {
      const row = b.getBoundingClientRect();
      const port = document.getElementById('content').getBoundingClientRect();
      return row.top >= port.top - 1 && row.bottom <= port.bottom + 1;
    }), 'the last set keeps its own Add Set action in reach');
    await weight.focus();
    assert.equal(await add.isVisible(), false, 'moving to another numeric input does not bring back global Add');
    const content = p.locator('#content');
    const scrolled = await content.evaluate((node) => {
      node.scrollTop += 220;
      return node.scrollTop;
    });
    await sample(310, 28);
    assert.equal(await content.evaluate((node) => node.scrollTop), scrolled, 'ordinary list scrolling is not pulled back to the active field');
    await sample(0); // Typical keyboard Done can leave a field focused.
    await marker.waitFor({ state: 'detached' });
    await add.waitFor();
    assert(await weight.evaluate((node) => document.activeElement === node));
    await sample(305, 0, 1.2);
    assert.equal(await marker.count(), 0, 'intentional pinch zoom is not treated as the keypad');
    await sample(310);
    await marker.waitFor({ state: 'attached' });
    await p.setViewportSize({ width: 650, height: 400 });
    await sample(175);
    await marker.waitFor({ state: 'attached' });
    await add.waitFor({ state: 'hidden' });
    await weight.evaluate((node) => node.blur());
    await marker.waitFor({ state: 'detached' });
    await add.waitFor(); // A stale overlay sample cannot pin the footer.
    await sample(0);
    await p.setViewportSize({ width, height: 650 });
    await p.waitForFunction((width) => Math.abs(window.innerHeight - 650) <= 1 &&
      Math.abs(window.innerWidth - width) <= 1, width);
    await p.evaluate(() => new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await content.evaluate((node) => { node.scrollTop = 0; });
    await reps.focus();
    await p.setViewportSize({ width, height: 400 });
    await marker.waitFor({ state: 'attached' });
    await add.waitFor({ state: 'hidden' });
    assert.equal(await p.evaluate(() => document.documentElement.style.getPropertyValue('--visible-height')), '',
      'native CSS resize must not add a second viewport offset');
    await p.setViewportSize({ width, height: 650 });
    await marker.waitFor({ state: 'detached' });
    await add.waitFor();
    await reps.evaluate((node) => node.blur());
    await content.evaluate((node) => { node.scrollTop = 0; });
  }
  async function nativeRotation(width, height, reducedPortrait, reducedLandscape) {
    const frame = () => p.evaluate(() => new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const fit = async (width, height) => {
      await p.setViewportSize({ width, height });
      await p.waitForFunction(([w, h]) => Math.abs(innerWidth - w) <= 1 &&
        Math.abs(innerHeight - h) <= 1, [width, height]);
      await frame();
    };
    const field = movementRows.first().getByLabel('第 1 组次数', { exact: true });
    const add = p.locator('.workout-add-action');
    const marker = p.locator('html[data-soft-keyboard]');
    await fit(width, height);
    await field.focus();
    await fit(width, height - 35);
    assert.equal(await marker.count(), 0, 'toolbar/hardware change does not look like a keypad');
    assert(await add.isVisible());
    await fit(width, reducedPortrait);
    assert.equal(await marker.count(), 1);
    assert.equal(await add.isVisible(), false);
    assert(await field.evaluate((node) => document.activeElement === node));

    // Neither layout nor VisualViewport passes through the full landscape
    // height before the rotated native keyboard sample arrives.
    await fit(height, reducedLandscape);
    assert(await field.evaluate((node) => document.activeElement === node));
    assert.equal(await marker.count(), 1, 'rotation must not forget an open native keypad');
    assert.equal(await add.isVisible(), false, 'global Add remains out of the pointer path on rotation');
    assert.equal(await p.evaluate(() => document.documentElement.style.getPropertyValue('--visible-height')), '');
    await fit(width, reducedPortrait);
    assert.equal(await marker.count(), 1, 'rapid reverse rotation keeps the same keypad active');
    assert.equal(await add.isVisible(), false);
    await fit(height, reducedLandscape);
    assert.equal(await marker.count(), 1);
    assert.equal(await add.isVisible(), false);
    await fit(height, width);
    assert.equal(await marker.count(), 0);
    assert(await add.isVisible(), 'native keyboard dismissal restores the action even without blur');
    assert(await field.evaluate((node) => document.activeElement === node));
    await field.evaluate((node) => node.blur());
    await fit(width, 650);
  }
  async function retryWithoutShifting(width, nextReps, keyboard = false) {
    await p.setViewportSize({ width, height: 520 });
    const field = movementRows.first().getByLabel('第 3 组次数', { exact: true });
    await field.scrollIntoViewIfNeeded();
    if (keyboard) {
      await field.focus();
      await p.evaluate(() => window.workoutKeyboardSample(225, 12));
      await p.locator('html[data-soft-keyboard]').waitFor({ state: 'attached' });
      await p.locator('.workout-add-action').waitFor({ state: 'hidden' });
    }
    const geometry = () => p.evaluate(() => {
      const content = document.getElementById('content');
      const top = (selector) => document.querySelector(selector).getBoundingClientRect().top - content.getBoundingClientRect().top + content.scrollTop;
      return [
        top('.workout-action-header') - top('.workout-session-tools'),
        top('.workout-movement:nth-child(8)'),
        document.querySelector('.workout-footer').getBoundingClientRect().height,
      ];
    });
    const before = await geometry();
    await p.evaluate(() => {
      const open = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (...args) {
        if (args[0] !== 'repfolio') return open.apply(this, args);
        IDBFactory.prototype.open = open;
        const request = { error: new DOMException('设备存储测试失败', 'QuotaExceededError') };
        queueMicrotask(() => request.onerror());
        return request;
      };
    });
    await field.fill(String(nextReps));
    await p.locator('.workout-save-mark[data-state="failed"]').waitFor({ state: 'attached' });
    const retry = p.getByRole('button', { name: '重试保存', exact: true });
    const controls = p.locator('.workout-footer');
    await retry.waitFor();
    await p.getByText('无法打开本机资料，请检查版本和存储权限', { exact: true }).waitFor();
    assert(await controls.evaluate((node) => {
      const r = node.getBoundingClientRect();
      const bottom = document.documentElement.hasAttribute('data-soft-keyboard')
        ? window.visualViewport.offsetTop + window.visualViewport.height : innerHeight;
      return r.top >= 0 && r.bottom <= bottom + 1;
    }), 'retry is visible at shorter viewport height, even with numeric focus');
    assert.deepEqual(await geometry(), before, 'save failure must not shift the editor rows');
    await retry.click();
    await ready();
    assert.deepEqual(await geometry(), before, 'successful retry must not shift the editor rows');
    if (keyboard) assert(await field.evaluate((node) => document.activeElement === node),
      'retry should not dismiss keyboard or move the active numeric row before the click');
    workout.actions[0].sets[2].reps = nextReps;
    if (keyboard) await p.evaluate(() => window.workoutKeyboardSample(0));
  }
  const coord = async (locator) => {
    const b = await locator.boundingBox();
    assert(b, 'control has visible bounds');
    return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
  };
  const ids = (locator, attr) => locator.evaluateAll((rows, name) => rows.map((r) => r.dataset[name]), attr);
  const top = () => p.locator('#content').evaluate((n) => n.scrollTop);
  async function edgeDrag({ touch, cancel }) {
    const firstGrip = positions.first().locator('.workout-sort-grip');
    await firstGrip.scrollIntoViewIfNeeded();
    await p.waitForFunction(() => {
      const button = document.querySelector('.workout-sort-row:first-child .workout-sort-grip');
      const box = button?.getBoundingClientRect();
      return box && button.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
    });
    const grip = await coord(firstGrip);
    const scroller = await p.locator('#content').boundingBox();
    const end = { x: grip.x, y: Math.floor(scroller.y + scroller.height - 8) };
    if (touch) {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [grip] });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [end] });
    } else {
      await p.mouse.move(grip.x, grip.y);
      await p.mouse.down();
      await p.mouse.move(end.x, grip.y + 12);
      await p.locator('.workout-sort-row.is-dragged').waitFor();
      for (let y = grip.y + 75; y < end.y; y += 65) await p.mouse.move(end.x, y);
      await p.mouse.move(end.x, end.y);
    }
    await p.locator('.workout-sort-row.is-dragged').waitFor();
    try {
      await p.waitForFunction(() => document.getElementById('content').scrollTop > 150);
    } catch (error) {
      const geometry = await p.evaluate(() => {
        const content = document.getElementById('content');
        const header = document.querySelector('.workout-order-header');
        const drag = document.querySelector('.workout-sort-row.is-dragged');
        return [content.scrollTop, content.scrollHeight, content.getBoundingClientRect().toJSON(),
          header.getBoundingClientRect().toJSON(), drag?.style.cssText];
      });
      throw new Error('Edge drag did not scroll: ' + JSON.stringify({ grip, end, geometry }), { cause: error });
    }
    if (touch) {
      await touch.send('Input.dispatchTouchEvent', { type: cancel ? 'touchCancel' : 'touchEnd', touchPoints: [] });
    } else {
      if (cancel) await p.keyboard.press('Escape');
      await p.mouse.up();
    }
    // A trusted CDP touch command can return before Chromium delivers its
    // terminal pointer event to the page. Wait for observable drag cleanup;
    // the caller still checks both the cancelled and committed sort order.
    await p.locator('.workout-sort-row.is-dragged').waitFor({ state: 'detached', timeout: 3000 });
    assert.equal(await p.locator('.workout-sort-list.is-dragging, .workout-sort-list.has-drop-marker').count(), 0);
    await ready();
  }
  try {
    await openBackup(p);
    await pick(p, Buffer.from(await (await pack(seed)).arrayBuffer()));
    await click('确认导入');
    await saved(p);
    await reopen();
    const before = await ids(movementRows, 'workoutAction');
    await p.setViewportSize({ width:320, height:650 });
    const firstHeader=movementRows.first().locator('.workout-action-header .row');
    const initiallyExpanded = await firstHeader.getAttribute('aria-expanded')==='true';
    for(const type of ['dumbbell','barbell','smith']) {
      const entry=workout.actions.find(a=>a.action_id==='polish-'+type);
      const article=p.locator('[data-workout-action="'+entry.id+'"]');
      await article.locator('.workout-action-header .row').click();
      const badge=article.locator('.workout-per-dumbbell');
      assert.equal(await badge.count(),0,'no per-dumbbell hint in the set header');
      if(type==='dumbbell') {
        const field=article.locator('input[name^="weight-"]');
        const originalValue=await field.inputValue();
        for(const unit of ['lb','kg']) {
          await article.getByRole('radio',{name:unit,exact:true}).check();
          await ready();
          assert.equal(await field.inputValue(),originalValue);
          assert.equal(await badge.count(),0);
        }
      }
      await article.locator('.workout-action-header .row').click();
    }
    if(initiallyExpanded && await firstHeader.getAttribute('aria-expanded')!=='true') await firstHeader.click();
    await p.locator('#content').evaluate(n=>n.scrollTop=0);
    if (process.env.REPFOLIO_POLISH_SCREENSHOTS)
      await p.getByText('资料已导入', { exact: true }).waitFor({ state: 'hidden' });
    for (const width of [440, 390, 320]) {
      await bounds(width);
      await keyboardLayout(width);
      if (process.env.REPFOLIO_POLISH_SCREENSHOTS)
        await p.screenshot({ path: process.env.REPFOLIO_POLISH_SCREENSHOTS + '/' + browser.browserType().name() + '-' + width + '.png' });
    }
    await nativeRotation(320, 545, 305, 182);
    await nativeRotation(390, 844, 472, 222);
    await retryWithoutShifting(390, 5);
    await retryWithoutShifting(320, 6, true);
    await p.setViewportSize({ width: 320, height: 650 });
    const first = movementRows.first();
    const empty = first.getByLabel('第 2 组重量', { exact: true });
    const zero = first.getByLabel('第 3 组重量', { exact: true });
    assert.equal(await empty.inputValue(), '');
    assert.equal(await empty.getAttribute('placeholder'), '填重量');
    assert.equal(await zero.inputValue(), '0');
    assert.equal(await first.getByLabel('第 2 组次数').getAttribute('placeholder'), '填次数');
    const picker = first.getByRole('radiogroup', { name: '重量单位', exact: true });
    assert.equal(await picker.getByRole('radio', { name: 'kg', exact: true }).isChecked(), true);
    const mixed=first.getByLabel('第 1 组重量',{exact:true});
    const originalMixed=await mixed.inputValue();
    await mixed.fill('99998.12345');await ready();
    await mixed.press('End');
    assert.equal(await mixed.evaluate(i=>i.selectionEnd),11,'long mixed-unit value can reach the last digit');
    await mixed.press('Home');
    assert.equal(await mixed.evaluate(i=>i.selectionStart),0,'native caret can reach the first digit');
    assert.equal(await mixed.inputValue(),'99998.12345');
    assert.equal(await first.locator('.workout-recorded-unit').first().textContent(),'lb');
    await mixed.fill(originalMixed);await ready();
    await picker.getByRole('radio', { name: 'lb', exact: true }).check();
    await ready();
    assert.equal(await picker.getByRole('radio', { name: 'lb', exact: true }).isChecked(), true);
    assert.equal(await zero.inputValue(), '0');
    assert.deepEqual(await first.locator('.workout-recorded-unit').allTextContents(), ['', '', 'kg'],
      'only the entered zero needs the original kg annotation after switching to lb');
    await picker.getByRole('radio', { name: 'kg', exact: true }).check();
    await ready();
    assert.equal(await p.locator('.workout-save-mark').textContent(), '');
    assert.equal(await p.locator('.workout-sort-grip').count(), 0);
    await first.locator('.row').click();
    await movementRows.nth(1).locator('.row').click();
    const x = await movementRows.locator('.workout-action-header > .workout-tool.accent')
      .evaluateAll((buttons) => buttons.map((b) => b.getBoundingClientRect().left));
    assert.equal(new Set(x).size, 1);
    assert.equal(await p.getByRole('button', { name: '调整动作顺序', exact: true }).count(), 1);
    await click('调整动作顺序');
    await positions.first().waitFor();
    if (process.env.REPFOLIO_POLISH_SCREENSHOTS)
      await p.screenshot({ path: process.env.REPFOLIO_POLISH_SCREENSHOTS + '/' + browser.browserType().name() + '-sort.png' });
    assert.equal(await positions.count(), before.length);
    const touch = browser.browserType().name() === 'chromium' ? await context.newCDPSession(p) : null;
    if (touch) {
      const from = { x: 100, y: 434 }, to = { x: 100, y: 194 };
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
      for (let y = from.y - 30; y >= to.y; y -= 30)
        await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: to.x, y }] });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await p.waitForFunction(() => document.getElementById('content').scrollTop > 80);
      // A subsequent pointerdown must target a stationary grip, not race
      // Chromium's compositor swipe momentum from the preceding gesture.
      await p.evaluate(() => new Promise((resolve) => {
        const content = document.getElementById('content');
        let previous = content.scrollTop, since = performance.now();
        function check(now) {
          if (Math.abs(content.scrollTop - previous) > .1) {
            previous = content.scrollTop;
            since = now;
          }
          if (now - since >= 160) resolve();
          else requestAnimationFrame(check);
        }
        requestAnimationFrame(check);
      }));
    } else {
      // Mobile WPE Playwright does not expose a trusted swipe or Wheel API.
      await p.mouse.move(100, 434);
      await p.mouse.down();
      await p.mouse.move(100, 194, { steps: 5 });
      await p.mouse.up();
      await p.locator('#content').evaluate((node) => { node.scrollTop = 232; });
      await p.waitForFunction(() => document.getElementById('content').scrollTop > 80);
    }
    assert.equal(await p.locator('.is-dragged').count(), 0, 'regular swipe/scroll cannot start dragging');
    assert.deepEqual(await ids(positions, 'sortAction'), before);
    await p.locator('#content').evaluate((n) => { n.scrollTop = 0; });
    await edgeDrag({ touch, cancel: true });
    assert.deepEqual(await ids(positions, 'sortAction'), before, 'cancel leaves order intact');
    await p.locator('#content').evaluate((n) => { n.scrollTop = 0; });
    await edgeDrag({ touch, cancel: false });
    const after = await ids(positions, 'sortAction');
    assert(after.indexOf(before[0]) >= 5, 'drop reaches offscreen list items');
    assert.deepEqual(after.filter((id) => id !== before[0]), before.slice(1));
    assert(await top() > 150);
    await click('完成排序');
    assert.deepEqual(await ids(movementRows, 'workoutAction'), after);
    assert.equal(await p.locator('.workout-sort-grip').count(), 0);
    await disconnect(context);
    await p.reload();
    await p.locator('#records-view .workout-calendar').waitFor();
    await reopen();
    assert.deepEqual(await ids(movementRows, 'workoutAction'), after);
    await click('返回训练记录');
    const exported = await exportBackup(p);
    const [result] = exported.snapshot.data.workouts;
    assert.deepEqual(result.actions.map((a) => a.id), after);
    const original = new Map(workout.actions.map((a) => [a.id, a]));
    for (const action of result.actions) assert.deepEqual(action, original.get(action.id), 'sorting cannot alter attached sets or metadata');
    await p.evaluate(() => localStorage.setItem('test:workout-native-only', '1'));
    await p.reload();
    await p.locator('#records-view .workout-calendar').waitFor();
    await reopen();
    assert.equal(await p.evaluate(() => typeof window.visualViewport), 'undefined');
    await nativeRotation(320, 545, 305, 182);
  } finally {
    await connect(context);
    await context.close();
  }
}
