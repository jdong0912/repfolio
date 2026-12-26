import { testDevice } from './test-device.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { pack } from '../app/archive.js';
import { fixture } from './fixture.js';
import { genericCableStation } from '../app/cable-catalog.js';

export async function gymLinkFlow({ browser, options, open, openBackup, exportBackup, pick, saved, disconnect, connect }) {
  const context = await testDevice(browser, {...options, viewport:{width:440,height:956}});
  let restoreContext;
  const generic = genericCableStation.id;
  const inputSelector = 'input[name=selection]';
  const dialogs = (page) => page.locator('dialog[open]');
  const panel = (page) => dialogs(page).last();
  const control = (scope, name) => scope.getByRole('button', { name, exact: true });
  const box = (page, id) => panel(page).locator(inputSelector + '[value="' + id + '"]');
  const toggle = async (page, id, expected) => {
    const checkbox = box(page, id);
    assert.notEqual(await checkbox.isChecked(), expected);
    // Touch the wrapping label, as on a phone, rather than issuing a mouse
    // check across a keyboard/focus-driven sheet position change.
    await checkbox.locator('xpath=..').locator('.caption').tap();
    assert.equal(await checkbox.isChecked(), expected);
  };
  const row = (scope, id) => scope.locator('[data-equipment-id="' + id + '"]');
  const heading = (page, name) => panel(page).getByRole('heading', { name, exact: true });
  const showGym = async (page, id) => {
    if (await page.locator('#open-gyms').isVisible()) await page.locator('#open-gyms').tap();
    await page.locator('[data-gym-id="' + id + '"]').tap();
  };
  const toLibrary = async (page) => {
    if (await page.locator('#open-library').isVisible()) await page.locator('#open-library').tap();
  };
  const close = (page) => control(panel(page), '关闭').tap();
  const chooseGym = async (page, title) => {
    await control(page.locator('#filters'), '健身房').tap();
    await control(panel(page), title).tap();
  };
  const ids = (scope) => scope.locator('[data-equipment-id]').evaluateAll((rows) =>
    rows.map((item) => item.dataset.equipmentId));
  const revisions = (page) => page.evaluate(async () => (await (await import('/storage.js')).load()).revision);
  async function restore(page, buffer) {
    await openBackup(page);
    await pick(page, buffer);
    await control(panel(page), '确认导入').tap();
    await saved(page);
  }
  try {
    await context.addInitScript(() => {
      const viewport = Object.assign(new EventTarget(), { height: window.innerHeight, offsetTop: 0, scale: 1 });
      Object.defineProperty(window, 'visualViewport', { value: viewport });
      window.sampleLinkKeyboard = (loss) => {
        viewport.height = window.innerHeight - loss;
        viewport.dispatchEvent(new Event('resize'));
      };
    });
    const page = await open(context);
    const seed = fixture(28);
    seed.data.equipment[2].model = 'RX-22';
    seed.data.gyms.push(
      { id: 'g2', name: '第二测试馆', city: '市区', extension: 42 },
      { id: 'g3', name: '第三测试馆', city: '分区' }
    );
    seed.data.actions.push({ id: 'free', name: '徒手合成动作', equipment_id: null, type: 'other', muscle_tags: ['core'] });
    seed.data.gym_equipment = [
      { gym_id: 'g', equipment_id: 'e0', extra: { note: 'keep with link' } },
      { gym_id: 'g2', equipment_id: 'e0' },
      { gym_id: 'g2', equipment_id: 'e2', extra: 88 },
    ];
    await restore(page, Buffer.from(await (await pack(seed)).arrayBuffer()));
    await showGym(page, 'g');
    assert.deepEqual(await ids(panel(page)), ['e0']);
    assert.equal(await row(panel(page), 'e0').locator('.sub').textContent(), '正握 / 对握');
    await panel(page).evaluate((dialog) => { dialog.dataset.linkFixture = 'same-sheet'; });
    await control(panel(page), '管理器械').scrollIntoViewIfNeeded();
    const parentPosition = await panel(page).evaluate(dialog=>dialog.scrollTop);
    await control(panel(page), '管理器械').tap();
    await heading(page, '选择器械').waitFor();
    assert.equal(await dialogs(page).count(), 1);
    assert.equal(await panel(page).getAttribute('data-link-fixture'), 'same-sheet');
    assert.equal(await page.locator('.dock').isVisible(), false);
    assert.equal(await panel(page).locator(inputSelector).count(), 29);
    assert.equal(await box(page, 'e0').isChecked(), true);
    assert.equal(await box(page, 'free').count(), 0);
    assert.equal(await panel(page).locator('.note, [aria-label="有备注"]').count(), 0);

    const search = panel(page).getByRole('searchbox');
    const clear = () => control(panel(page), '清空搜索');
    const assertCatalogChoices = async (id) => {
      assert.equal(await panel(page).locator('.catalog-tools .search input').count(), 1);
      const label = box(page, id).locator('xpath=..');
      assert.equal(await label.locator('.thumb').count(), 1);
      assert.equal(await label.getAttribute('class'), 'check link-choice catalog-entity-row');
      const fit = await label.evaluate(row => {
        const [thumb, caption, checkbox] = [...row.children].map(el => el.getBoundingClientRect());
        return thumb.right <= caption.left && caption.right <= checkbox.left &&
          row.scrollWidth <= row.clientWidth + 1 && row.getBoundingClientRect().height >= 44;
      });
      assert(fit, 'Image, title and trailing native checkbox must fit as one tap target');
    };
    await assertCatalogChoices('e0');
    assert.equal(await box(page, 'e0').locator('xpath=..').locator('.library-brand').textContent(), 'A');
    assert.equal(await clear().isVisible(), false);
    const filters = () => panel(page).locator('.catalog-filters');
    const filter = name => control(filters(), name);
    const summary = () => panel(page).locator('.equipment-picker-summary');
    const expectCounts = async (results, selected) => {
      assert.equal(await panel(page).locator(inputSelector).count(), results);
      assert.equal(await summary().first().locator('span').first().textContent(), results + ' 项');
      await summary().getByText('已选 ' + selected + ' 项', {exact:true}).waitFor();
    };
    const pickerLayout=()=>panel(page).evaluate(dialog=>{
      const rect = el => {
        const {x,y,width,height}=el.getBoundingClientRect();
        return [x,y,width,height];
      };
      return [rect(dialog), ...['.bar h2','.link-picker-done','.catalog-tools','.search','.catalog-filters','.equipment-picker-summary','.link-choices']
        .map(selector=>rect(dialog.querySelector(selector)))];
    });
    const expectStable=async (expected, reason)=>{
      const actual=await pickerLayout();
      assert(actual.every((row,i)=>row.every((value,j)=>Math.abs(value-expected[i][j])<=1)),
        reason+': '+JSON.stringify({expected,actual}));
      assert.equal(await panel(page).evaluate(dialog=>dialog.scrollTop),0, 'Long and short lists scroll independently of their sheet');
    };
    const list=()=>panel(page).locator('.link-choices');
    const choose = async (name, count) => {
      const option = control(panel(page),name);
      assert.equal(await option.getAttribute('aria-description'),count+' 项');
      await option.tap();
      await heading(page,'选择器械').waitFor();
    };
    await expectCounts(29,1);
    const groupCounts=await panel(page).locator('.catalog-group-count').allTextContents();
    assert.equal(groupCounts.reduce((sum,count)=>sum+Number(count),0),29);
    assert.equal(await filters().locator('> div').count(),4);
    // Narrow and target widths: filters, image/title, checkbox and result/selection labels fit.
    for (const width of [320,440]) {
      await page.setViewportSize({width,height:width===440?956:700});
      await page.evaluate(()=>window.sampleLinkKeyboard(0));
      await assertCatalogChoices('e0');
      const fit = await filters().evaluate(bar=>{
        const bounds=bar.getBoundingClientRect();
        return [...bar.children].every(cell=> {
          const r=cell.getBoundingClientRect();
          return r.left>=bounds.left-1 && r.right<=bounds.right+1 && cell.scrollWidth<=cell.clientWidth+1;
        });
      });
      assert(fit, 'Four filters must stay in their strip at narrow and target widths');
      assert(await summary().evaluate(node=>node.scrollWidth<=node.clientWidth+1));
      const baseline=await pickerLayout();
      assert(await panel(page).evaluate(dialog=>dialog.classList.contains('equipment-link-sheet')));
      assert(await list().evaluate(node=>node.scrollHeight>node.clientHeight && node.clientHeight>100));
      await list().evaluate(node=>{node.scrollTop=280;});
      assert(await list().evaluate(node=>node.scrollTop>0));
      await expectStable(baseline, width+'px scrolled');
      await search.fill('ＲＸ－２２');
      await expectCounts(1,1);
      await expectStable(baseline, width+'px one result');
      assert.equal(await list().evaluate(node=>node.scrollTop),0);
      await search.fill('没有这种合成器械');
      await expectCounts(0,1);
      await expectStable(baseline, width+'px no result');
      await clear().tap();
      await expectCounts(29,1);
      await expectStable(baseline, width+'px restored list');
      if(width===320) {
        // A narrowed visible viewport uses the shell's keyboard geometry;
        // the fixed sheet and internal result scrollport stay within it.
        await page.evaluate(()=>window.sampleLinkKeyboard(260));
        await page.waitForFunction(()=>document.documentElement.style.getPropertyValue('--visible-bottom')==='260px');
        const keyboard=await pickerLayout();
        assert(Math.abs(keyboard[0][1]+keyboard[0][3]-(700-260))<=1);
        await search.fill('ＲＸ－２２');
        await expectCounts(1,1);
        await expectStable(keyboard,'320px keyboard, one result');
        await search.fill('没有这种合成器械');
        await expectCounts(0,1);
        await expectStable(keyboard,'320px keyboard, no result');
        await clear().tap();
        await expectCounts(29,1);
        await expectStable(keyboard,'320px keyboard, restored list');
        await search.press('Enter');
        await page.waitForFunction(()=>!document.documentElement.style.getPropertyValue('--visible-bottom'));
        await page.evaluate(()=>window.sampleLinkKeyboard(0));
      } else await search.evaluate(node=>node.blur());
    }
    const fullLayout=await pickerLayout();
    await filter('类型').tap();
    assert.equal(await control(panel(page),'全部类型').getAttribute('aria-description'),'29 项');
    assert.equal(await control(panel(page),'器械').getAttribute('aria-description'),'28 项');
    assert.equal(await control(panel(page),'哑铃').count(),0);
    assert.equal(await control(panel(page),'杠铃').count(),0);
    assert.equal(await control(panel(page),'史密斯').count(),0);
    assert.equal(await control(panel(page),'其他').count(),0);
    await choose('绳索',1);
    await expectCounts(1,1);
    await expectStable(fullLayout,'One result from type facet');
    await toggle(page,generic,true);
    await filter('部位').tap();
    await choose('肩',1);
    await expectCounts(1,2);
    await filter('健身房').tap();
    await choose('第二测试馆 · 市区',0);
    await expectCounts(0,2);
    await expectStable(fullLayout,'No results from combined facets');
    await panel(page).getByRole('heading',{name:'没有匹配的器械'}).waitFor();
    await control(filters(),'清除健身房').tap();
    await expectCounts(1,2);
    await control(filters(),'清除类型').tap();
    await expectCounts(8,2);
    await filter('品牌').tap();
    assert.equal(await control(panel(page),'A').getAttribute('aria-description'),'0 项');
    await choose('B',7);
    await expectCounts(7,2);
    await control(summary(),'清空搜索和筛选').tap();
    await expectCounts(29,2);
    await expectStable(fullLayout,'All facets cleared');
    assert(await box(page,generic).isChecked(), 'Hidden selections survive across every facet and reset');
    await toggle(page,generic,false);
    await search.fill('ＲＸ－２２');
    await expectCounts(1,1);
    assert.equal(await box(page,'e2').count(),1);
    await search.fill('测试器械0 对握');
    await expectCounts(1,1);
    assert.equal(await box(page,'e0').locator('xpath=..').locator('.sub').textContent(),'X · 对握');
    await search.fill('面拉');
    await expectCounts(1,1);
    assert.match(await box(page,generic).locator('xpath=..').locator('.sub').textContent(),/面拉/);
    await clear().tap();
    await expectCounts(29,1);
    await search.tap();
    assert.equal(await search.evaluate((el) => parseInt(getComputedStyle(el).fontSize, 10)), 16);
    await page.evaluate(() => window.sampleLinkKeyboard(255));
    await page.waitForFunction(() => document.documentElement.style.getPropertyValue('--visible-bottom') === '255px');
    const keyboard=await pickerLayout();
    assert(Math.abs(keyboard[0][1]+keyboard[0][3]-(956-255))<=1);
    await search.fill('没有这种合成器械');
    await expectCounts(0,1);
    await expectStable(keyboard,'440px keyboard, no result');
    await search.fill('Ａ 测试器械2');
    await expectStable(keyboard,'440px keyboard, filtered results');
    await toggle(page, 'e2', true);
    await clear().tap();
    assert.equal(await search.inputValue(), '');
    assert(await search.evaluate(node => node === document.activeElement));
    assert.equal(await panel(page).locator(inputSelector).count(), 29);
    assert.equal(await box(page, 'e2').isChecked(), true, 'Clear search preserves selection draft');
    await search.evaluate(node => {
      node.dispatchEvent(new CompositionEvent('compositionstart'));
      node.value = '测试器械21';
      node.dispatchEvent(new InputEvent('input', {isComposing:true}));
    });
    assert.equal(await panel(page).locator(inputSelector).count(), 29);
    await search.evaluate(node => node.dispatchEvent(new CompositionEvent('compositionend')));
    await box(page, 'e21').waitFor();
    assert.equal(await panel(page).locator(inputSelector).count(), 1);

    await toggle(page, 'e21', true);
    await search.fill('徒手合成动作');
    await panel(page).getByRole('heading',{name:'没有匹配的器械'}).waitFor();
    await panel(page).getByText('已选 3 项').waitFor();
    await search.press('Enter');
    await page.waitForFunction(() => !document.documentElement.style.getPropertyValue('--visible-bottom'));
    await heading(page, '选择器械').waitFor(); // Enter dismisses the keyboard, not the picker.
    await control(panel(page), '取消').tap();
    await heading(page, '测试馆').waitFor();
    assert.deepEqual(await ids(panel(page)), ['e0']);
    assert.equal(await panel(page).getAttribute('data-link-fixture'), 'same-sheet');
    assert.equal(await panel(page).evaluate(dialog=>dialog.classList.contains('equipment-link-sheet')),false);
    assert.equal(await panel(page).evaluate(dialog=>dialog.scrollTop),parentPosition);
    await page.waitForFunction(() => {
      const dialog = document.querySelector('dialog[open]');
      return Math.abs(dialog.getBoundingClientRect().bottom - innerHeight) <= 1;
    });
    // The deliberate stale sample above modeled delayed recovery, not a
    // permanently shrunken OS viewport in every later search in this flow.
    await page.evaluate(() => window.sampleLinkKeyboard(0));

    const rev = await revisions(page);
    await control(panel(page), '管理器械').tap();
    await control(panel(page), '完成').tap();
    await heading(page, '测试馆').waitFor();
    assert.equal(await revisions(page), rev, 'Cancel and unchanged Done must not write');
    await control(panel(page), '管理器械').tap();
    await toggle(page, 'e0', false);
    await panel(page).getByRole('searchbox').fill('测试器械2');
    await toggle(page, 'e2', true);
    await panel(page).getByRole('searchbox').fill('测试器械21');
    await toggle(page, 'e21', true);
    await panel(page).getByRole('searchbox').fill('');
    await filter('类型').tap();
    await choose('绳索',1);
    await assertCatalogChoices(generic);
    await toggle(page, generic, true);
    await control(panel(page), '完成').tap();
    await heading(page, '测试馆').waitFor();
    assert.deepEqual((await ids(panel(page))).sort(), ['e2', 'e21', generic]);
    assert.equal(await revisions(page), rev + 1, 'One Done writes both adds and unlink as a single edit');
    assert.equal(await panel(page).evaluate(dialog=>dialog.classList.contains('equipment-link-sheet')),false);
    await close(page);
    await page.waitForFunction(() => {
      const dock = document.querySelector('.dock');
      return getComputedStyle(dock).visibility === 'visible' &&
        Math.abs(dock.getBoundingClientRect().bottom - innerHeight) <= 1;
    });
    await toLibrary(page);
    await chooseGym(page, '测试馆 · 北区');
    assert.deepEqual((await ids(page.locator('#rows'))).sort(), ['e2', 'e21', generic]);
    await row(page.locator('#rows'), generic).tap();
    assert.equal(await control(panel(page), '编辑器械').count(), 0);
    assert.equal(await control(panel(page), '删除器械').count(), 0);
    await control(panel(page), '编辑所在健身房').tap();
    assert.equal(await box(page, 'g').isChecked(), true);
    assert.equal(await box(page, 'g2').isChecked(), false);
    await toggle(page, 'g2', true);
    await control(panel(page), '完成').tap();
    await heading(page, 'Generic Cable Station').waitFor();
    await panel(page).getByText('等 2 家', { exact: true }).waitFor();
    await close(page);
    await row(page.locator('#rows'), 'e2').tap();
    await control(panel(page), '编辑所在健身房').tap();
    await heading(page, '所在健身房').waitFor();
    assert.equal(await panel(page).evaluate(dialog=>dialog.classList.contains('equipment-link-sheet')),false);
    assert.equal(await dialogs(page).count(), 1);
    assert.equal(await box(page, 'g').isChecked(), true);
    assert.equal(await box(page, 'g2').isChecked(), true);
    await assertCatalogChoices('g');
    assert.equal(await box(page, 'g').locator('xpath=..').locator('.gym-avatar').count(), 1);
    // Native keyboard behavior remains intact despite the trailing checkbox.
    await box(page, 'g').focus();
    await box(page, 'g').press('Space');
    assert.equal(await box(page, 'g').isChecked(), false);

    await panel(page).getByRole('searchbox').fill('分区');
    await toggle(page, 'g3', true);
    await control(panel(page), '完成').tap();
    await heading(page, 'A 测试器械2').waitFor();
    // Without a saved order, the same city/name default applies in the summary.
    assert.equal(await panel(page).locator('.association-first').innerText(), '第三测试馆');
    await panel(page).getByText('等 2 家', { exact: true }).waitFor();
    assert.equal(await panel(page).locator('.association-value').getAttribute('title'),
      '第三测试馆 · 分区、第二测试馆 · 市区');
    await close(page);
    assert.deepEqual(await ids(page.locator('#rows')), ['e21', generic]);
    await showGym(page, 'g3');
    assert.deepEqual(await ids(panel(page)), ['e2']);
    await close(page);
    await showGym(page, 'g2');
    assert.deepEqual((await ids(panel(page))).sort(), ['e0', 'e2', generic]);
    assert.equal(await row(panel(page), 'e0').locator('.sub').textContent(), '正握 / 对握');
    await row(panel(page), generic).tap();
    await heading(page, 'Generic Cable Station').waitFor();
    assert.equal(await control(panel(page), '编辑所在健身房').count(), 0);
    await close(page);
    await close(page);

    // Independent in-memory snapshot in the same browser storage; stale links must lose the CAS.
    const stale = await open(context);
    await showGym(stale, 'g3');
    await control(panel(stale), '管理器械').tap();
    await toggle(stale, 'e0', true);
    await showGym(page, 'g3');
    await control(panel(page), '管理器械').tap();
    await toggle(page, 'e1', true);
    await control(panel(page), '完成').tap();
    await heading(page, '第三测试馆').waitFor();
    await close(page);
    await stale.bringToFront();
    await control(panel(stale), '完成').tap();
    await panel(stale).getByText('资料已在其他窗口更新，请重新打开后再试', { exact: true }).waitFor();
    await control(panel(stale), '取消').tap();
    await heading(stale, '第三测试馆').waitFor();
    assert.deepEqual(await ids(panel(stale)), ['e2']);
    await stale.close();
    await page.bringToFront();

    // Warm offline close/reopen, a real write, and export from the same device.
    await page.close();
    await disconnect(context);
    const offline = await open(context);
    await showGym(offline, 'g3');
    assert.deepEqual((await ids(panel(offline))).sort(), ['e1', 'e2']);
    await control(panel(offline), '管理器械').tap();
    await toggle(offline, 'e1', false);
    await control(panel(offline), '完成').tap();
    await heading(offline, '第三测试馆').waitFor();
    await close(offline);
    const exported = await exportBackup(offline);
    assert.deepEqual(exported.snapshot.data.gym_equipment, [
      seed.data.gym_equipment[1], seed.data.gym_equipment[2],
      { gym_id: 'g', equipment_id: 'e21' },
      { gym_id: 'g', equipment_id: generic },
      { equipment_id: generic, gym_id: 'g2' },
      { equipment_id: 'e2', gym_id: 'g3' },
    ]);
    for (const key of ['equipment', 'actions', 'gyms', 'future']) {
      assert.deepEqual(exported.snapshot.data[key], seed.data[key]);
    }
    await connect(context);
    await offline.close();

    // Archive restores into a separate empty library with saved pairs and image bytes.
    restoreContext = await testDevice(browser, options);
    const restored = await open(restoreContext);
    await restore(restored, exported.bytes);
    const restoredBackup = (await exportBackup(restored)).snapshot;
    assert.deepEqual(restoredBackup.data, exported.snapshot.data);
    const hash = async (blob) => createHash('sha256').update(Buffer.from(await blob.arrayBuffer())).digest('hex');
    assert.equal(await hash(restoredBackup.media.get('media/sample.png')), await hash(seed.media.get('media/sample.png')));
    await showGym(restored, 'g3');
    assert.deepEqual(await ids(panel(restored)), ['e2']);
    await control(panel(restored), '删除健身房').tap();
    await control(panel(restored), '删除健身房').tap();
    await saved(restored);
    await toLibrary(restored);
    await row(restored.locator('#rows'), 'e21').tap();
    const machine = panel(restored);
    assert.equal(await machine.locator('details.equipment-meta[open]').count(), 0);
    await control(machine, '删除器械').tap();
    const confirmation = machine.locator('.inline-equipment-editor');
    await control(confirmation, '取消').tap();
    await confirmation.waitFor({ state: 'detached' });
    assert.equal(await row(restored.locator('#rows'), 'e21').count(), 1);
    await control(machine, '删除器械').tap();
    await control(machine, '确认删除器械').tap();
    await saved(restored);
    const afterDeletes = (await exportBackup(restored)).snapshot.data;
    assert.deepEqual(afterDeletes.gym_equipment, [seed.data.gym_equipment[1], seed.data.gym_equipment[2],
      {gym_id:'g',equipment_id:generic},{equipment_id:generic,gym_id:'g2'}]);
    assert.equal(afterDeletes.actions.find((action) => action.id === 'b').notes, '另一个动作');
    assert.equal(afterDeletes.actions.some((action) => action.id === 'free'), true);
  } finally {
    await connect(context);
    if (restoreContext) await restoreContext.close();
    await context.close();
  }
}
