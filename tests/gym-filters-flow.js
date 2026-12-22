import assert from 'node:assert/strict';
import { fixture } from './fixture.js';
import { pack } from '../app/archive.js';
import { testDevice } from './test-device.js';
import { createWorkout } from '../app/workout-model.js';

const btn = (scope, name) => scope.getByRole('button', {name, exact:true});
const modal = p => p.locator('dialog[open]');
const ids = p => p.locator('.gym-row').evaluateAll(nodes => nodes.map(n => n.dataset.gymId));
const group = p => p.getByRole('group', {name:'筛选健身房',exact:true});
const state = p => p.evaluate(async () => {
  const {data,revision} = await (await import('/storage.js')).load();
  return {data,revision};
});
const openGym = async p => { await p.locator('#open-gyms').tap(); await group(p).waitFor(); };
const eq = async (p, expected) => assert.deepEqual(await ids(p),expected);

export async function gymFiltersFlow({browser,options,open,openBackup,pick,saved}) {
  for (const width of [320,390]) {
    const ctx = await testDevice(browser,{...options, viewport:{width,height:700}});
    try {
      const p = await open(ctx);
      const seed = fixture();
      seed.data.gyms = [
        {id:'g', name:'Lake Gym',city:'Austin'},
        {id:'g2',name:'Riverside Gym',city:'Boston'},
        {id:'g3',name:'North Gym',city:'austin'},
        {id:'g4',name:'Quiet Gym'},
        {id:'g5',name:'East Gym',city:'Chicago'},
      ];
      seed.data.gym_order = {version:1,ids:['g3','g5','g','g4','g2']};
      Object.assign(seed.data.equipment[0],{brand:'Prime',name:'Row',model:'RX-100'});
      Object.assign(seed.data.equipment[1],{brand:'Arsenal',name:'Press',model:'P-201'});
      Object.assign(seed.data.equipment[2],{brand:'Prime',name:'Row',model:'RX-200'});
      seed.data.equipment.push({id:'cable-a',type:'cable',brand:'Prime',name:'Cable Station',model:'CS-300'});
      seed.data.actions.push({id:'only-action',type:'other',name:'俯卧撑',equipment_id:null,muscle_tags:['chest']});
      seed.data.gym_equipment = [
        {gym_id:'g',equipment_id:'e0'},{gym_id:'g',equipment_id:'e1'},
        {gym_id:'g2',equipment_id:'e0'},{gym_id:'g3',equipment_id:'e1'},
        {gym_id:'g5',equipment_id:'e2'},{gym_id:'g4',equipment_id:'cable-a'},
      ];
      seed.data.workouts = ['2028-01-01','2028-01-01','2028-01-02'].map((date,i) =>
        Object.assign(createWorkout(new Date(100 + i)), {date, gym_id:'g', gym_name:'Lake Gym'}));
      await openBackup(p);
      await pick(p,Buffer.from(await (await pack(seed)).arrayBuffer()));
      await btn(modal(p),'确认导入').tap(); await saved(p);
      await openGym(p);
      const baseline = await state(p);
      await eq(p,seed.data.gym_order.ids);
      const trigger = (name, caption = '') => btn(group(p),name + (caption ? '，' + caption : ''));
      const check = (text) => modal(p).getByRole('checkbox',{name:text,exact:true}).locator('xpath=..');
      const done = async () => { await btn(modal(p),'完成').tap(); await modal(p).waitFor({state:'detached'}); };
      const search = () => modal(p).getByRole('searchbox',{name:'搜索品牌、器械或型号',exact:true});
      assert.equal(await p.locator('.gym-filter-summary').isVisible(),false);
      const geometry = await group(p).evaluate(bar => {
        const bounds = bar.getBoundingClientRect();
        const boxes = [...bar.querySelectorAll('button:not([hidden])')].map(node=>node.getBoundingClientRect());
        return bounds.width > 0 && boxes.length === 2 && boxes.every(b => b.height >= 44 &&
          b.width >= 44 && b.left >= bounds.left && b.right <= bounds.right);
      });
      assert.equal(geometry,true);
      await trigger('城市').tap();
      await check('Austin').tap();
      await check('Boston').tap();
      await done();
      assert.equal(await trigger('城市','已选 2 项').evaluate(node=>document.activeElement===node),true);
      await eq(p,['g3','g','g2']);
      assert.equal(await btn(p,'排序').isVisible(),false);

      await trigger('器械').tap();
      await search().fill('ＰＲＩＭＥ ＲＸ－１００');
      await check('Prime Row RX-100').tap();
      assert.equal(await modal(p).getByRole('checkbox',{name:'Prime Row RX-200',exact:true}).count(),0);
      await search().fill('arsenal press');
      await check('Arsenal Press P-201').tap();
      await modal(p).getByText('已选 2 项',{exact:true}).waitFor();
      await done();
      await eq(p,['g']);
      await p.locator('.gym-filter-summary').getByText('1 家健身房').waitFor();
      const active = await group(p).evaluate(bar => {
        const bounds=bar.getBoundingClientRect();
        const boxes=[...bar.querySelectorAll('button:not([hidden])')].map(n=>n.getBoundingClientRect());
        return boxes.length===4 && boxes.every(b=>b.width>=44 && b.height>=44 && b.left>=bounds.left && b.right<=bounds.right);
      });
      assert(active);
      await p.locator('.gym-row').getByRole('img',{name:'力量训练 2 天',exact:true}).waitFor();
      if (process.env.REPFOLIO_GYM_FILTER_SCREENSHOTS) {
        await p.locator('#message:empty').waitFor({state:'attached'});
        const stem = browser.browserType().name() + '-' + width;
        await p.screenshot({path:process.env.REPFOLIO_GYM_FILTER_SCREENSHOTS + '/gym-filters-' + stem + '.png'});
      }

      await p.locator('.gym-row[data-gym-id="g"]').tap();
      await modal(p).getByRole('heading',{name:'Lake Gym',exact:true}).waitFor();
      await btn(modal(p),'关闭').tap();
      await trigger('城市','已选 2 项').tap();
      await check('Austin').tap();
      await p.keyboard.press('Escape'); await modal(p).waitFor({state:'detached'});
      await eq(p,['g']);
      await trigger('城市','已选 2 项').tap();
      await check('Austin').tap(); await done();
      await p.getByRole('heading',{name:'没有匹配的健身房'}).waitFor();
      await p.locator('.gym-filter-summary').getByText('0 家健身房').waitFor();
      await btn(group(p),'清除器械').tap();
      await eq(p,['g2']);
      assert.equal(await trigger('器械').evaluate(node=>document.activeElement===node),true);
      await btn(p,'全部清除').tap();
      await eq(p,seed.data.gym_order.ids);
      assert.deepEqual(await state(p),baseline,'filter interactions never write storage');

      // A gym without a city is still selectable. Same-name models are distinct
      // inventory options, and a standalone action is never a machine choice.
      await trigger('城市').tap();
      await check('未填写城市').tap(); await done();
      await eq(p,['g4']);
      await btn(group(p),'清除城市').tap();
      await trigger('器械').tap();
      await search().fill('俯卧撑');
      await modal(p).getByText('没有匹配的器械。',{exact:true}).waitFor();
      await search().fill('rx-200');
      await check('Prime Row RX-200').tap(); await done();
      await eq(p,['g5']);
      await btn(p,'全部清除').tap();
      await btn(p,'排序').tap();
      assert.equal(await group(p).isVisible(),false);
      const grip = p.getByRole('button',{name:'调整Lake Gym的顺序',exact:true});
      await grip.press('ArrowUp');
      await p.waitForFunction(() => document.querySelectorAll('.gym-sort-item')[1]?.dataset.gymId === 'g');
      await grip.press('ArrowUp');
      await p.waitForFunction(() => document.querySelector('.gym-sort-item')?.dataset.gymId === 'g');
      await btn(p,'完成健身房排序').tap();
      await trigger('城市').tap();
      await check('Austin').tap(); await done();
      await eq(p,['g','g3']);
      await p.locator('.gym-row[data-gym-id="g"]').getByRole('img',{name:'力量训练 2 天',exact:true}).waitFor();
      const custom = (await state(p)).data.gym_order.ids;
      assert.deepEqual(custom,['g','g3','g5','g4','g2']);
      assert.deepEqual((await state(p)).data.gym_equipment,baseline.data.gym_equipment);
      await p.reload(); await openGym(p);
      await eq(p,custom);
      assert.equal(await p.locator('.gym-filter-summary').isVisible(),false);
      console.log('Gym city/equipment filters on ' + browser.browserType().name() + ' ' + width + ': compose, exact inventory, search, empty, cancel, clear, order and reload passed');
    } finally { await ctx.close(); }
  }
}
