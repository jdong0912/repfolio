import assert from 'node:assert/strict';
import { pack } from '../app/archive.js';
import { query } from '../app/query.js';
import { createWorkout, createWorkoutSet, workoutAction } from '../app/workout-model.js';
import { fixture } from './fixture.js';
import { selectWorkoutDate } from './workout-calendar-flow.js';

const day = '2026-12-19';
const older = '2026-12-18';
const date = iso => new Date(iso + 'T12:00:00Z');
const button = (p, name) => p.getByRole('button', { name, exact:true }).last();
const station = 'Atlantis Cable Station';
const longStation = 'Atlantis Cable Station International Performance Centre Double Tower';
const lat = '正握宽距高位下拉', row = '窄距对握坐姿划船';

export async function workoutMovementLabelFlow({browser,options,open,openBackup,exportBackup,saved,pick}) {
  const source = fixture(2), data = source.data;
  Object.assign(data.equipment[0], { brand:'PRIME', name:'Seated Row' });
  Object.assign(data.equipment[1], { brand:'Panatta', name:'Hack Squat' });
  Object.assign(data.actions.find(a => a.id === 'a0'), { variant:'双手对握划船' });
  delete data.actions.find(a => a.id === 'a1').variant;
  data.equipment.push({ id:'a-cable', type:'cable', brand:'Atlantis', name:'Cable Station' },
    {id:'long-cable',type:'cable',brand:'Atlantis',name:longStation.substring('Atlantis '.length)});
  data.cable_metadata = [{ definition_id:'cable-lat-wide-overhand', notes:'共享下拉备注', image:null }];
  data.actions.push({id:'smith-demo',name:'深蹲',type:'smith',equipment_id:null,muscle_tags:['lower_body']},
    {id:'barbell-demo',name:'杠铃平板卧推',type:'barbell',equipment_id:null,muscle_tags:['chest']},
    {id:'db-demo',name:'哑铃上斜卧推',type:'dumbbell',equipment_id:null,muscle_tags:['chest']},
    {id:'other-demo',name:'负重健步蹲',type:'other',equipment_id:null,muscle_tags:['lower_body']});
  data.cable_station_notes = [
    {equipment_id:'a-cable',definition_id:'cable-lat-wide-overhand',notes:'第 5 格'},
    {equipment_id:'long-cable',definition_id:'cable-lat-wide-overhand',notes:'第 2 格'},
  ];
  const catalog = query(data);
  const action = (id, use) => {
    const machine = catalog.find(r => (r.equipment?.id ?? r.actions[0].id) === id);
    return workoutAction(machine,use ? machine.actions.find(a=>a.variant === use) : machine.actions[0]);
  };
  const current = {...createWorkout(date(day)),date:day,name:'Upper · 训练动作示例'};
  current.actions = [
    action('db-demo'), action('barbell-demo'), action('smith-demo'), action('other-demo'),
    action('a-cable',lat), action('equipment-cable-station-unbranded',lat), action('a-cable',row),
    action('e0'), action('e1'),
    {kind:'historical_orphan',id:'archive-demo',name:'器械划船',source_label:'器械划船 1',sets:[]},
    action('long-cable',lat),
  ];
  for (const [index, entry] of current.actions.entries()) {
    entry.sets = Array.from({ length:index === 3 ? 0 : 3 }, (_, i) => ({ id:'fixture-set-' + i, unit:'kg',
      weight:30, reps:10, warmup:index === 1 || ([7, 9, 10].includes(index) && i === 0), done:i === 0 }));
  }
  const historySamples = [[action('a-cable',lat),51],[action('equipment-cable-station-unbranded',lat),42],[action('a-cable',row),73]];
  const prior = {...createWorkout(date(older)),date:older,name:'有历史记录的训练',actions:historySamples.map(([entry,weight]) => {
    entry.sets.push({...createWorkoutSet(entry),weight,reps:8,done:true});
    return entry;
  })};
  data.workouts = [prior,current];
  const bytes = Buffer.from(await (await pack(source)).arrayBuffer());
  for (const width of [320,390]) {
    const ctx = await browser.newContext({...options,viewport:{width,height:865}});
    try {
      const p = await open(ctx);
      await p.clock.setFixedTime(date(day));
      await openBackup(p);
      await pick(p,bytes);
      await button(p,'确认导入').click();
      await saved(p);
      await button(p,'训练').tap();
      await selectWorkoutDate(p,day);
      await p.locator('.workout-record').getByText(current.name,{exact:true}).tap();
      const headers = p.locator('.workout-action-header');
      const chevron = headers.first().locator('button.row');
      // This feature is independently based on main; #45 makes initial state collapsed.
      if (await chevron.getAttribute('aria-expanded') === 'true') await chevron.tap();
      assert.deepEqual(await headers.locator('.title').allTextContents(),
        ['哑铃上斜卧推','杠铃平板卧推','深蹲','负重健步蹲',lat,lat,row,
          'PRIME Seated Row','Panatta Hack Squat','器械划船',lat]);
      const formal = '3 正式组', mixed = '2 正式组 · 1 热身组';
      assert.deepEqual(await headers.locator('.sub').allTextContents(),
        ['哑铃 · '+formal,'杠铃 · 3 热身组','史密斯 · '+formal,
          station+' · '+formal,'Generic Cable Station · '+formal,station+' · '+formal,
          '双手对握划船 · '+mixed,formal,mixed,longStation+' · '+mixed]);
      assert.equal(await headers.nth(3).locator('.sub').count(),0,'zero sets do not add a subtitle');
      assert.equal(await headers.locator('.workout-movement-count').count(),current.actions.length - 1);
      const count = headers.last().locator('.workout-movement-count');
      const caption = await count.evaluate(n => {
        const box=n.getBoundingClientRect(), ref=n.parentNode.firstElementChild;
        return { countFits:n.scrollWidth <= n.clientWidth && box.right <= n.parentNode.getBoundingClientRect().right + 1,
          referenceFits:ref.clientWidth > 0, ellipsized:ref.scrollWidth > ref.clientWidth,
          sameLine:Math.abs(box.top - ref.getBoundingClientRect().top) < 1 };
      });
      assert.deepEqual(caption,{countFits:true,referenceFits:true,ellipsized:true,sameLine:width === 390},
        'long station can ellipsize without hiding either count at '+width+'px');
      const layout = await headers.evaluateAll(nodes=>nodes.map(n=>[
        n.querySelector('.caption').getBoundingClientRect().left,
        n.lastElementChild.getBoundingClientRect().left,
      ]));
      assert.equal(new Set(layout.map(([left])=>left)).size,1);
      assert.equal(new Set(layout.map(([,left])=>left)).size,1);
      assert.equal(await p.evaluate(()=>document.getElementById('content').scrollWidth),width);
      assert.equal(await headers.nth(0).locator('.thumb img').getAttribute('src'),'./icon-dumbbell.svg');
      assert.equal(await headers.nth(9).locator('.thumb img').getAttribute('src'),'./icon-other.svg');
      if (process.env.REPFOLIO_MOVEMENT_SCREENSHOTS) {
        await p.locator('#message:empty').waitFor({state:'attached'});
        await p.screenshot({path:process.env.REPFOLIO_MOVEMENT_SCREENSHOTS + '/movement-' +
          browser.browserType().name() + '-' + width + '.png'});
      }
      for (const [i,title,sub,note,weight] of [
        [4,lat,station,'共享下拉备注',51],
        [5,lat,'Generic Cable Station','共享下拉备注',42],
        [6,row,station,'暂无备注',73],
      ]) {
        const card=headers.nth(i);
        const toggle=card.locator('button.row');
        await toggle.tap();
        assert.equal(await toggle.getAttribute('aria-expanded'),'true');
        assert.equal(await card.locator('.sub').textContent(),sub);
        await card.getByRole('button',{name:'查看'+title+' · '+sub+'的详情',exact:true}).tap();
        const dialog=p.locator('.workout-details[open]');
        assert.equal(await dialog.locator('.title').textContent(),title);
        assert.equal(await dialog.locator('.sub').textContent(),sub);
        await dialog.getByText(note,{exact:true}).waitFor();
        assert.deepEqual(await dialog.locator('.history-note-panel h3').allTextContents(),
          i === 4 ? ['本器械备注','通用备注'] : i === 5 ? ['通用备注'] : ['用法备注']);
        assert.equal(await dialog.getByText('第 5 格',{exact:true}).count(),i === 4 ? 1 : 0);
        assert.equal(await dialog.getByText('第 2 格',{exact:true}).count(),0);
        assert.deepEqual(await dialog.locator('.workout-history-set b').allTextContents(),[weight+' kg × 8']);
        await button(p,'关闭').tap();
        await toggle.tap();
        assert.equal(await card.locator('.sub').textContent(),sub+' · '+formal);
      }
      await button(p,'返回训练记录').tap();
      const backup = await exportBackup(p);
      assert.deepEqual(backup.snapshot.data.workouts,data.workouts);
      assert.deepEqual(backup.snapshot.data.cable_metadata,data.cable_metadata);
    } finally {
      await ctx.close();
    }
  }
  console.log('training movement captions: six types, recorded station identity, named default, and narrow rows passed');
}
