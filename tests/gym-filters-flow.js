import { genericCableStation } from '../app/cable-catalog.js';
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

// Use actual PNGs with edge marks, including the bottom strip that a square
// logo cropped into the old wide thumbnail lost.
const edgeMarks = [
  [.5,.035,[243,52,63]], [.5,.965,[35,76,216]], [.035,.5,[30,164,91]], [.965,.5,[249,178,34]],
];
const gymImage = async (p, width, height) => new Blob([Uint8Array.from(await p.evaluate(async ({width,height,marks}) => {
  const canvas = Object.assign(document.createElement('canvas'), {width,height});
  const context = canvas.getContext('2d');
  context.fillStyle = width === height ? '#111827' : '#99b7bf';
  context.fillRect(0,0,width,height);
  context.fillStyle = width === height ? '#edf2f4' : '#335f51';
  if (width === height) {
    context.beginPath(); context.arc(width/2,height/2,width/3,0,2*Math.PI); context.fill();
  } else {
    context.beginPath(); context.moveTo(0,height*.77); context.lineTo(width*.37,height*.25);
    context.lineTo(width*.72,height*.64); context.lineTo(width,height*.46);
    context.lineTo(width,height); context.lineTo(0,height); context.fill();
  }
  for (const [i, mark] of marks.entries()) {
    context.fillStyle = 'rgb(' + mark[2].join(',') + ')';
    if (i === 0) context.fillRect(0,0,width,height*.065);
    if (i === 1) context.fillRect(0,height*.935,width,height*.065);
    if (i === 2) context.fillRect(0,0,width*.065,height);
    if (i === 3) context.fillRect(width*.935,0,width*.065,height);
  }
  return [...new Uint8Array(await (await new Promise(resolve=>canvas.toBlob(resolve))).arrayBuffer())];
}, {width,height,marks:edgeMarks}))], {type:'image/png'});

async function checkGymPhoto(p, image, {width,height,intrinsic = true, maxWidth, maxHeight}) {
  await image.evaluate(node => node.decode());
  const layout = await image.evaluate(node => {
    const box = node.getBoundingClientRect(), wrapper = node.parentElement.getBoundingClientRect();
    const css = getComputedStyle(node);
    return {width:box.width,height:box.height,sourceWidth:node.naturalWidth,sourceHeight:node.naturalHeight,
      parentWidth:wrapper.width, offset:box.left + box.width/2 - wrapper.left - wrapper.width/2, fit:css.objectFit};
  });
  assert.deepEqual([layout.sourceWidth,layout.sourceHeight],[width,height]);
  assert.equal(layout.fit,'contain');
  assert(Math.abs(layout.offset) <= 1, 'image stays horizontally centered');
  assert(layout.width <= Math.min(layout.parentWidth,maxWidth ?? Infinity) + 1 &&
    layout.height <= maxHeight + 1);
  if (intrinsic) assert(Math.abs(layout.width/layout.height - width/height) <= .025, 'actual image box matches source aspect ratio');
  const screenshot = (await image.screenshot()).toString('base64');
  const samples = await p.evaluate(async ({screenshot,ratio,marks}) => {
    const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(screenshot),s=>s.charCodeAt(0))],{type:'image/png'}));
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const w=img.naturalWidth, h=img.naturalHeight;
      const canvas = Object.assign(document.createElement('canvas'),{width:w,height:h});
      const context = canvas.getContext('2d',{willReadFrequently:true});
      context.drawImage(img,0,0);
      const dw = Math.min(w,h*ratio), dh = Math.min(h,w/ratio);
      return marks.map(([x,y]) => [...context.getImageData(Math.floor((w-dw)/2+x*dw),
        Math.floor((h-dh)/2+y*dh),1,1).data].slice(0,3));
    } finally { URL.revokeObjectURL(url); }
  }, {screenshot,ratio:width/height,marks:edgeMarks});
  for (const [i,expected] of edgeMarks.entries()) {
    assert(samples[i].every((value,j) => Math.abs(value - expected[2][j]) <= 25),
      'all four photo edges render without clipping: ' + JSON.stringify(samples));
  }
}

export async function gymFiltersFlow({browser,options,open,openBackup,pick,saved}) {
  for (const width of [320,390]) {
    const ctx = await testDevice(browser,{...options, viewport:{width,height:700}});
    try {
      const p = await open(ctx);
      const seed = fixture();
      seed.data.gyms = [
        {id:'g', name:'Lake Gym',city:'Austin',cover_image:'media/gym-logo.png'},
        {id:'g2',name:'Riverside Gym',city:'Boston',cover_image:'media/gym-landscape.png'},
        {id:'g3',name:'North Gym',city:'austin'},
        {id:'g4',name:'安静 Quiet Gym'},
        {id:'g5',name:'East Gym International Training Center West Wing Long Name',city:'Chicago metropolitan area extended very long city name'},
        {id:'g6',name:'No linked equipment',city:'Denver'},
      ];
      seed.media.set('media/gym-logo.png',await gymImage(p,640,640));
      seed.media.set('media/gym-landscape.png',await gymImage(p,960,540));
      seed.data.gym_order = {version:1,ids:['g3','g5','g','g4','g2','g6']};
      Object.assign(seed.data.equipment[0],{brand:'Prime',name:'Row',model:'RX-100'});
      Object.assign(seed.data.equipment[1],{brand:'Arsenal',name:'Press',model:'P-201'});
      Object.assign(seed.data.equipment[2],{brand:'Prime',name:'Row',model:'RX-200'});
      seed.data.equipment.push({id:'cable-a',type:'cable',brand:'Prime',name:'Cable Station',model:'CS-300'});
      seed.data.actions.push({id:'only-action',type:'other',name:'俯卧撑',equipment_id:null,muscle_tags:['chest']});
      seed.data.gym_equipment = [
        {gym_id:'g',equipment_id:'e0'},{gym_id:'g',equipment_id:'e1'},
        {gym_id:'g2',equipment_id:'e0'},{gym_id:'g3',equipment_id:'e1'},
        {gym_id:'g5',equipment_id:'e2'},{gym_id:'g4',equipment_id:'cable-a'},
        {gym_id:'g4',equipment_id:genericCableStation.id},
      ];
      seed.data.workouts = ['2028-01-01','2028-01-01','2028-01-02'].map((date,i) =>
        Object.assign(createWorkout(new Date(100 + i)), {date, gym_id:'g', gym_name:'Lake Gym'}));
      await openBackup(p);
      await pick(p,Buffer.from(await (await pack(seed)).arrayBuffer()));
      await btn(modal(p),'确认导入').tap(); await saved(p);
      await openGym(p);
      const baseline = await state(p);
      await eq(p,seed.data.gym_order.ids);
      const gymRow = id=>p.locator('.gym-row[data-gym-id="'+id+'"]');
      for(const [id,n] of [['g',2],['g2',1],['g3',1],['g4',2],['g5',1]]) {
        assert.equal(await gymRow(id).getByRole('img',{name:'已关联器械 '+n+' 项',exact:true}).count(),1);
      }
      assert.equal(await gymRow('g6').locator('.gym-equipment-count').count(),0);
      assert.equal(await gymRow('g4').locator('.gym-row-subtitle .clip').count(),0);
      // Compare the long row to the original title and plain-city caption
      // at the same width. Only the city can visually elide; never the name.
      const heights=await gymRow('g5').evaluate(row=>{
        const before=row.cloneNode(true), sub=before.querySelector('.gym-row-subtitle');
        sub.className='sub';
        sub.textContent=sub.querySelector('.clip').textContent;
        before.style.visibility='hidden';
        row.parentElement.append(before);
        const result=[row.getBoundingClientRect().height,before.getBoundingClientRect().height];
        before.remove();
        return result;
      });
      assert(heights[0]<=heights[1], 'count must not enlarge long rows');
      assert.equal(await gymRow('g5').locator('.title').textContent(),seed.data.gyms.find(g=>g.id==='g5').name);
      const positions=await gymRow('g5').evaluate(row=>{
        const city=row.querySelector('.gym-row-subtitle .clip'),count=row.querySelector('.gym-equipment-count'),visit=row.querySelector('.gym-visit-count');
        return [city.scrollWidth>city.clientWidth,city.getBoundingClientRect().right<=count.getBoundingClientRect().left,count.getBoundingClientRect().right<visit.getBoundingClientRect().left];
      });
      assert.deepEqual(positions,[true,true,true]);
      const coverCases = [['g',640,640],['g2',960,540]];
      for (const [id,w,h] of coverCases) {
        const row = p.locator('.gym-row[data-gym-id="' + id + '"]');
        await checkGymPhoto(p,row.locator('.thumb img'),{width:w,height:h,maxWidth:84,maxHeight:72});
        assert.equal(Math.round((await row.boundingBox()).height),84,'cover does not enlarge rows');
      }
      await p.locator('#content').evaluate(node=>{node.scrollTop=0;});
      const trigger = (name, caption = '') => btn(group(p),name + (caption ? '，' + caption : ''));
      const check = (text) => modal(p).getByRole('checkbox',{name:text,exact:true}).locator('xpath=..');
      const done = async () => { await btn(modal(p),'完成').tap(); await modal(p).waitFor({state:'detached'}); };
      const search = () => modal(p).getByRole('searchbox',{name:'搜索品牌、器械或型号',exact:true});
      const nameSearch = p.getByRole('searchbox',{name:'搜索健身房名称',exact:true});
      assert.equal(await p.locator('.gym-filter-summary').isVisible(),false);
      const geometry = await group(p).evaluate(bar => {
        const bounds = bar.getBoundingClientRect();
        const boxes = [...bar.querySelectorAll('button:not([hidden])')].map(node=>node.getBoundingClientRect());
        return bounds.width > 0 && boxes.length === 2 && boxes.every(b => b.height >= 44 &&
          b.width >= 44 && b.left >= bounds.left && b.right <= bounds.right);
      });
      assert.equal(geometry,true);
      const expectCount=async(name,n)=>{
        assert.equal(await check(name).locator('.facet-count').textContent(),String(n));
        assert.equal(await check(name).locator('input').getAttribute('aria-description'),n+' 家健身房');
      };
      if (width === 390) {
        await nameSearch.fill('gym');
        await eq(p,['g3','g5','g','g4','g2']);
        assert.equal(await btn(p,'排序').isVisible(),false);
        await nameSearch.evaluate(input => {
          input.dispatchEvent(new CompositionEvent('compositionstart'));
          input.value = 'an';
          input.dispatchEvent(new InputEvent('input'));
          input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}));
        });
        assert(await nameSearch.evaluate(input => input === document.activeElement));
        await eq(p,['g3','g5','g','g4','g2']);
        await nameSearch.evaluate(input => {
          input.value = '安静';
          input.dispatchEvent(new CompositionEvent('compositionend'));
        });
        await eq(p,['g4']);
        await nameSearch.press('Enter');
        assert(await nameSearch.evaluate(input => input !== document.activeElement));
        await trigger('城市').tap();
        await modal(p).getByText('全部城市 1',{exact:true}).waitFor();
        await expectCount('Austin',0); await expectCount('未填写城市',1);
        await btn(modal(p),'取消').tap();
        await nameSearch.fill('Prime');
        await eq(p,[]);
        await p.getByText('试试只输入馆名中的几个字。',{exact:true}).waitFor();
        await btn(p,'全部清除').tap();
        assert.equal(await nameSearch.inputValue(),'');
        assert(await btn(p,'排序').isVisible());
      }
      await trigger('城市').tap();
      await modal(p).getByText('全部城市 6',{exact:true}).waitFor();
      await expectCount('Austin',2); await expectCount('Boston',1); await expectCount('Denver',1);
      await check('Austin').tap();
      await check('Boston').tap();
      await done();
      assert.equal(await trigger('城市','已选 2 项').evaluate(node=>document.activeElement===node),true);
      await eq(p,['g3','g','g2']);
      assert.equal(await btn(p,'排序').isVisible(),false);

      if (width === 390) {
        await nameSearch.fill('  ＬＡＫＥ  ');
        await eq(p,['g']);
        await trigger('器械').tap();
        await modal(p).getByText('全部器械 1',{exact:true}).waitFor();
        await expectCount('Prime Row RX-100',1);
        await btn(modal(p),'取消').tap();
        await nameSearch.fill('Austin');
        await eq(p,[]);
        await p.getByRole('heading',{name:'没有匹配的健身房'}).waitFor();
        await p.getByText('试试其他馆名，或减少筛选条件。',{exact:true}).waitFor();
        await btn(p,'清空搜索').tap();
        assert(await nameSearch.evaluate(input => input === document.activeElement));
        await eq(p,['g3','g','g2']);
      }
      await trigger('器械').tap();
      await modal(p).getByText('全部器械 3',{exact:true}).waitFor();
      await expectCount('Prime Row RX-100',2); await expectCount('Arsenal Press P-201',2);
      assert.equal(await modal(p).locator('.catalog-tools .search').count(),1);
      const equipmentChoice = check('Prime Row RX-100');
      assert.equal(await equipmentChoice.locator('.library-brand').textContent(),'Prime');
      assert.equal(await equipmentChoice.locator('.thumb img').count(),1);
      assert(await equipmentChoice.evaluate(row => {
        const [image, caption, number, checkbox] = [...row.children].map(el=>el.getBoundingClientRect());
        return image.right<=caption.left && caption.right<=number.left && number.right<=checkbox.left &&
          row.scrollWidth<=row.clientWidth+1;
      }),'320/390px equipment facet choice must preserve count and checkbox');

      await expectCount('Prime Row RX-200',0); await expectCount('Prime Cable Station CS-300',0);
      await search().fill('ＰＲＩＭＥ ＲＸ－１００');
      await check('Prime Row RX-100').locator('.caption').tap();
      assert.equal(await modal(p).getByRole('checkbox',{name:'Prime Row RX-200',exact:true}).count(),0);
      await btn(modal(p),'清空搜索').tap();
      assert.equal(await search().inputValue(),'');
      assert.equal(await check('Prime Row RX-100').locator('input').isChecked(),true);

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
      await modal(p).getByRole('heading',{name:'场馆器械 · 2',exact:true}).waitFor();
      assert.equal(await modal(p).locator('.gym-equipment .row').count(),2);
      await checkGymPhoto(p,modal(p).locator('.gym-cover img'),{width:640,height:640,maxHeight:245});
      await btn(modal(p),'编辑健身房').tap();
      const editor = modal(p).last();
      await checkGymPhoto(p,editor.locator('.preview img'),{width:640,height:640,intrinsic:false,maxHeight:96});
      await btn(editor,'取消').tap();
      await btn(modal(p),'关闭').tap();
      await trigger('城市','已选 2 项').tap();
      await modal(p).getByText('全部城市 1',{exact:true}).waitFor();
      await expectCount('Austin',1); await expectCount('Boston',0); await expectCount('Denver',0);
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
      await p.locator('.gym-row[data-gym-id="g2"]').tap();
      await checkGymPhoto(p,modal(p).locator('.gym-cover img'),{width:960,height:540,maxHeight:245});
      await btn(modal(p),'关闭').tap();
      await nameSearch.fill('north');
      await eq(p,[]);
      await btn(p,'全部清除').tap();
      assert.equal(await nameSearch.inputValue(),'');
      await eq(p,seed.data.gym_order.ids);
      assert.deepEqual(await state(p),baseline,'filter interactions never write storage');

      // A gym without a city is still selectable. Same-name models are distinct
      // inventory options, and a standalone action is never a machine choice.
      await trigger('城市').tap();
      await check('未填写城市').tap(); await done();
      await eq(p,['g4']);
      await btn(group(p),'清除城市').tap();
      await trigger('器械').tap();
      await search().fill('generic cable');
      await expectCount('Generic Cable Station',1);
      assert.equal(await check('Generic Cable Station').locator('.thumb img').count(),1);
      await check('Generic Cable Station').locator('.caption').tap();
      await done(); await eq(p,['g4']);
      await btn(p,'全部清除').tap();
      await trigger('器械').tap();
      await search().fill('俯卧撑');
      await modal(p).getByText('没有匹配的器械。',{exact:true}).waitFor();
      await search().fill('rx-200');
      await check('Prime Row RX-200').tap(); await done();
      await eq(p,['g5']);
      await btn(p,'全部清除').tap();
      await btn(p,'排序').tap();
      assert.equal(await group(p).isVisible(),false);
      assert.equal(await nameSearch.isVisible(),false);
      for (const [id,w,h] of coverCases) {
        const image = p.locator('.gym-sort-item[data-gym-id="' + id + '"] .thumb img');
        await checkGymPhoto(p,image,{width:w,height:h,maxWidth:84,maxHeight:72});
      }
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
      assert.deepEqual(custom,['g','g3','g5','g4','g2','g6']);
      assert.deepEqual((await state(p)).data.gym_equipment,baseline.data.gym_equipment);
      await p.reload(); await openGym(p);
      await eq(p,custom);
      assert.equal(await p.locator('.gym-filter-summary').isVisible(),false);
      console.log('Gym name, city and equipment filters on ' + browser.browserType().name() + ' ' + width + ': compose, exact inventory, search, empty, cancel, clear, order and reload passed');
    } finally { await ctx.close(); }
  }
}
