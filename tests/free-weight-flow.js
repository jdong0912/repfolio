import assert from 'node:assert/strict';
import { pack } from '../app/archive.js';
import { testDevice } from './test-device.js';
import { freeWeightFixture } from './free-weight-fixture.js';

const exact = (scope, name) => scope.getByRole('button', { name, exact: true }).last();
const dialog = (p) => p.locator('dialog[open]').last();
const labels = (root) => root.locator('.row .title').allTextContents();
const type = async (scope, p, name) => {
  await scope.getByRole('button', { name: /^类型(?:，|$)/ }).tap();
  await exact(dialog(p), name).tap();
};

export async function freeWeightFlow({ browser, options, open, openBackup, exportBackup, pick, saved }) {
  const context = await testDevice(browser, { ...options, viewport: { width: 390, height: 844 } });
  const source = freeWeightFixture();
  source.data.equipment.push({ id: 'chest-press', type: 'equipment', brand: 'Zeta', name: 'Chest Press',
    default_action_id: 'press' });
  for (const machine of source.data.equipment) delete machine.image;
  source.media.clear();
  source.data.actions.push({ id: 'press', equipment_id: 'chest-press', variant: '正握', muscle_tags: ['chest'] });
  source.data.actions.push({id:'archive-use',equipment_id:'e0',variant:'Archived only',muscle_tags:['back'],archived:true});
  source.data.gyms.push({id:'west',name:'西馆',city:'合成城'});
  source.data.gym_equipment.push({gym_id:'west',equipment_id:'e0'});
  const p = await open(context);
  const library = p.locator('#rows');
  const filters = p.locator('#filters');
  const search = p.locator('#search');
  try {
    await openBackup(p);
    await pick(p, Buffer.from(await (await pack(source)).arrayBuffer()));
    await exact(p, '确认导入').tap();
    await saved(p);
    if (!(await library.isVisible())) await exact(p.locator('nav'), '动作').tap();

    const headings = () => library.locator('.catalog-group-heading').evaluateAll(nodes => nodes.map(n=>n.firstChild.textContent));
    const counts = () => library.locator('.catalog-group-count').allTextContents().then(values=>values.map(Number));
    const choiceCount = async (name, expected) => {
      const option=exact(dialog(p),name);
      assert.equal(await option.locator('.facet-count').textContent(),String(expected));
      assert.equal(await option.getAttribute('aria-description'),expected+' 项');
      assert.equal(await option.isEnabled(),true);
    };
    const clearChoice = async (name, selected = true) => {
      const option = exact(dialog(p), name);
      assert.equal(await option.textContent(), name);
      assert.equal(await option.locator('.facet-count').count(), 0);
      assert.equal(await option.getAttribute('aria-description'), null);
      assert.equal(await option.getAttribute('aria-pressed'), String(selected));
      assert.equal(await option.isEnabled(), true);
    };
    const typePartition = async expected => {
      const offered = (await dialog(p).locator('.facet-count').allTextContents()).map(Number);
      assert.equal(offered.length, 7); // all + the six mutually exclusive types
      assert.equal(offered[0], expected);
      assert.equal(offered.slice(1).reduce((sum,n)=>sum+n,0), expected);
    };
    const equipmentHeadings = ['器械 · 胸', '器械 · 肩'];
    const ordered = [...equipmentHeadings, '绳索', '哑铃', '杠铃', '史密斯', '其他'];
    assert.deepEqual(await headings(), ordered);
    assert.deepEqual(await counts(), [2,1,2,1,2,1,3]);
    assert.deepEqual(await library.locator('.catalog-group-heading').evaluateAll(nodes=>
      nodes.map(n=>[n.getAttribute('aria-label'),n.getAttribute('aria-description')])),
      ordered.map((name,i)=>[name,[2,1,2,1,2,1,3][i]+' 项']));
    assert.equal(await library.locator('.row .facet-count').count(),0);
    assert.equal(await filters.locator('.facet-count').count(),0);
    await exact(filters,'类型').tap();
    for(const [name,count] of [['全部类型',12],['器械',3],['绳索',2],['哑铃',1],['杠铃',2],['史密斯',1],['其他',3]]) await choiceCount(name,count);
    await typePartition(12);
    await exact(dialog(p),'取消').tap();
    // An unlinked standalone has no gym or brand; e0 occurs in two gyms and parts.
    await exact(filters,'健身房').tap();
    await clearChoice('全部健身房');
    await choiceCount('测试馆 · 北区',2); await choiceCount('西馆 · 合成城',1);
    await exact(dialog(p),'西馆 · 合成城').tap();
    assert.equal(await p.locator('#summary span').first().textContent(),'1 项'); // e0 has two uses
    await filters.getByRole('button',{name:'健身房，西馆 · 合成城',exact:true}).tap();
    await clearChoice('全部健身房',false); await exact(dialog(p),'全部健身房').tap();
    assert.equal(await library.locator('.row').count(),12);
    for (const width of [320, 390]) {
      await p.setViewportSize({ width, height: 700 });
      const visibleParts = () => library.getByRole('heading', { level: 2, name: /^器械 · / }).evaluateAll(nodes=>nodes.map(n=>n.firstChild.textContent));
      assert.deepEqual(await visibleParts(), equipmentHeadings);
      assert.deepEqual(await library.locator('.row').evaluateAll(rows => rows.slice(0,3).map(r => r.dataset.equipmentId)),
        ['e0', 'chest-press', 'e1']);
      const separator = await library.locator('.catalog-part-heading').evaluate(heading => {
        const previous = heading.previousElementSibling, next = heading.nextElementSibling;
        const partLine = getComputedStyle(heading, '::before'), rowLine = getComputedStyle(previous, '::before');
        return {
          between: heading.getBoundingClientRect().top - previous.getBoundingClientRect().bottom,
          heading: heading.getBoundingClientRect().height,
          next: next.dataset.equipmentId, stillBoundary: next.classList.contains('boundary'),
          partLeft: partLine.left, partTop: partLine.top, height: partLine.height,
          partColor: partLine.backgroundColor, rowLeft: rowLine.left, rowTop: rowLine.top,
          nextLine: getComputedStyle(next, '::before').content,
        };
      });
      assert.equal(separator.between, 6);
      assert(separator.heading >= 18 && separator.heading <= 26);
      assert.deepEqual({ ...separator, heading: 0, height: 0 }, {
        between:6, heading:0, next:'e1', stillBoundary:true, partLeft:'0px', partTop:'-3px', height:0,
        partColor:'rgb(204, 208, 217)', rowLeft:width===320?'92px':'97px', rowTop:'0px', nextLine:'none',
      });
      assert(parseFloat(separator.height) > 0 && parseFloat(separator.height) <= 1);
      if (process.env.REPFOLIO_PART_HEADING_SHOTS && browser.browserType().name() === 'chromium') {
        await p.locator('#message').filter({ hasText: '资料已导入' }).waitFor({ state: 'hidden' });
        await p.screenshot({ path: process.env.REPFOLIO_PART_HEADING_SHOTS + '/repfolio-equipment-parts-' + width + '.png' });
      }

      // A multi-use row moves to the currently matched section without
      // duplication; typing doesn't focus a heading or interfere with scroll.
      const scroll = () => p.locator('#content').evaluate(node => node.scrollTop);
      await search.tap();
      await search.pressSequentially('对握');
      assert.deepEqual(await visibleParts(), ['器械 · 背']);
      assert.equal(await library.locator('.row[data-equipment-id="e0"]').getAttribute('data-action-ids'), 'b');
      assert.equal(await library.locator('.catalog-part-heading,.catalog-group-heading').first().locator('.catalog-group-count').textContent(),' 1');
      assert.equal(await search.evaluate(node => node === document.activeElement), true);
      assert.equal(await scroll(), 0);
      await search.press('Enter');
      assert.equal(await search.evaluate(node => node === document.activeElement), false);
      // Multi-use machine plus both cable stations match the same action text.
      await exact(filters,'类型').tap();
      await typePartition(3); await choiceCount('器械',1); await choiceCount('绳索',2);
      await exact(dialog(p),'取消').tap();
      await exact(filters,'部位').tap();
      await clearChoice('全部部位'); await choiceCount('背',3); await choiceCount('胸',0);
      await exact(dialog(p),'背').tap();
      await exact(filters,'品牌').tap();
      await clearChoice('全部品牌'); await choiceCount('A',1); await choiceCount('B',0);
      await exact(dialog(p),'A').tap();
      assert.equal(await library.locator('.row').count(),1);
      await exact(filters,'健身房').tap();
      await clearChoice('全部健身房'); await choiceCount('测试馆 · 北区',1);
      await exact(dialog(p),'测试馆 · 北区').tap();
      await exact(filters,'类型').tap();
      await typePartition(1); await choiceCount('全部类型',1); await choiceCount('器械',1); await choiceCount('绳索',0);
      await exact(dialog(p),'绳索').tap();
      assert.equal(await library.locator('.row').count(),0);
      await exact(p,'清空搜索和筛选').tap();
      await search.fill('Archived only');
      assert.equal(await library.locator('.row').count(),0);
      await search.fill('没有这个动作');
      assert.deepEqual(await visibleParts(), []);
      assert.equal(await p.locator('#summary span').first().textContent(),'0 项');
      await exact(filters,'类型').tap(); await typePartition(0); await exact(dialog(p),'取消').tap();
      await search.fill('');
      await search.press('Enter');

      await exact(filters, '部位').tap();
      await exact(dialog(p), '背').tap();
      assert.deepEqual(await visibleParts(), ['器械 · 背']);
      assert.equal(await library.locator('.row[data-equipment-id="e0"]').count(), 1);
      await exact(filters, '清除部位').tap();
      assert.deepEqual(await visibleParts(), equipmentHeadings);

      const categories = {
        '哑铃': ['哑铃双臂卧推'],
        '杠铃': ['杠铃推举', 'EZ 杆弯举'],
        '史密斯': ['史密斯卧推'],
        '绳索': ['Atlantis Cable Station', 'Generic Cable Station'],
        '器械': ['A 测试器械0', 'B 测试器械1', 'Zeta Chest Press'],
        '其他': ['俯卧撑', '地雷杆斜推', '山羊挺身'],
      };
      for (const [name, want] of Object.entries(categories)) {
        await type(filters, p, name);
        assert.deepEqual((await labels(library)).sort(), want.sort(), name);
        assert.deepEqual(await headings(), name === '器械' ? equipmentHeadings : [name]);
        const selected = filters.getByRole('button', { name: '类型，' + name, exact: true });
        assert.equal(await selected.locator('.clip').evaluate((node) => node.scrollWidth <= node.clientWidth), true);
      }
      assert.equal(await p.locator('#content').evaluate((node) => node.scrollWidth), width);
      await type(filters, p, '全部类型');
    }
    assert.deepEqual(await headings(), ordered);
    await type(filters, p, '哑铃');
    await search.fill('卧推');
    await library.locator('[data-action-ids="fw-db"]').tap();
    await dialog(p).getByRole('heading', { name: '哑铃双臂卧推', exact: true }).waitFor();
    assert.equal(await dialog(p).getByText('合成备注', { exact: true }).isVisible(), true);
    assert.equal(await exact(dialog(p), '编辑器械').count(), 0);
    await exact(dialog(p), '关闭').tap();

    await exact(p, '训练').tap();
    await exact(p, '新建训练').tap();
    await exact(p, '自由力量训练').tap();
    await exact(p, '添加动作').tap();
    const picker = p.locator('.workout-picker');
    assert.deepEqual(await picker.locator('.catalog-group-heading').allTextContents(),
      ['器械', '绳索', '哑铃', '杠铃', '史密斯', '其他']);
    assert.equal(await picker.locator('.catalog-part-heading').count(), 0);
    assert.equal(await picker.locator('.catalog-group-count').count(),0);
    await picker.getByRole('button',{name:/^类型(?:，|$)/}).tap();
    assert.equal(await dialog(p).locator('.facet-count').count(),0);
    await exact(dialog(p),'取消').tap();
    await type(picker, p, '哑铃');
    assert.equal(await picker.locator('.catalog-summary span').textContent(),'1 个动作');
    const row = picker.locator('[data-action-ids="fw-db"]');
    assert.equal(await row.getAttribute('aria-pressed'), 'false');
    await row.tap();
    assert.equal(await row.getAttribute('aria-pressed'), 'true');
    assert.equal(await picker.locator('input[type=checkbox]').count(), 0);
    await exact(p, '添加 1 个动作').tap();
    await p.locator('.workout-movement').getByText('哑铃双臂卧推', { exact: true }).waitFor();
    await exact(p, '返回训练记录').tap();
    const { snapshot } = await exportBackup(p);
    const movement = snapshot.data.workouts[0].actions[0];
    assert.equal(movement.action_id, 'fw-db');
    assert.equal(movement.equipment_id, null);
    assert.equal(movement.use, '');
    assert.deepEqual(snapshot.data.equipment, source.data.equipment);
    console.log('Equipment heading projection, exact part divider geometry, search and unchanged training picker passed on ' + browser.browserType().name());
  } finally {
    await context.close();
  }
}
