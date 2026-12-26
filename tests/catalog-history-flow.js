import assert from 'node:assert/strict';
import { pack } from '../app/archive.js';
import { fixture } from './fixture.js';
import { query } from '../app/query.js';
import { createWorkout, createWorkoutSet, workoutAction } from '../app/workout-model.js';

export async function catalogHistoryFlow({browser,options,open,openBackup,pick,saved,exportBackup}) {
  const snapshot = fixture(2), data = snapshot.data;
  const longName = 'Dual Pivot Neutral Row 双手胸托水平划船训练用法';
  Object.assign(data.equipment[0], {brand:'Atlas',name:'Pec Deck',model:'PD-120'});
  delete data.equipment[0].image;
  const fixed = data.actions.filter(a => a.equipment_id === 'e0');
  Object.assign(fixed.find(a => a.variant === '正握'), {variant:'Chest Fly',muscle_tags:['chest']});
  Object.assign(fixed.find(a => a.variant === '对握'), {variant:'Reverse Fly',muscle_tags:['shoulders']});
  data.actions.find(a => a.id === 'a1').variant = longName;
  const note = '这一条是共享的动作备注。'.repeat(45);
  data.cable_metadata = [{definition_id:'cable-face-pull',notes:note,image:null}];
  data.equipment.push({id:'s1',type:'cable',name:'测试绳索站'},{id:'s2',type:'cable',name:'隔壁绳索站'});
  data.cable_station_notes = [{ equipment_id:'s1', definition_id:'cable-face-pull',notes:'本站 7 格' }];
  data.actions.push({id:'d0',type:'dumbbell',equipment_id:null,name:'测试弯举',muscle_tags:['biceps'],notes:''});
  const cat = query(data);
  function move(id,variant, values) {
    const row=cat.find(r=>(r.equipment?.id ?? r.actions[0].id)===id);
    const a=workoutAction(row,variant ? row.actions.find(a=>a.variant===variant) : row.actions[0]);
    a.sets=values.map(([weight,unit,reps,warmup=false,done=true])=>({...createWorkoutSet(a),weight,unit,reps,warmup,done}));
    return a;
  }
  const sessions=[
    ['2025-12-18',[move('s1','面拉',[[11,'kg',9]]),move('e0','Chest Fly',[[31,'kg',7]])]],
    ['2026-12-19',[move('s1','面拉',[[12.5,'kg',12,true],[102.5,'lb',9],[15,'kg',8],[17.5,'kg',6],[45,'kg',4,false,false]]),
      move('s2','面拉',[[41,'kg',7]]),move('e0','Chest Fly',[[36,'lb',7]]),move('e0','Reverse Fly',[[26,'kg',8]]),
      move('d0',null,[[null,'kg',14]]),{kind:'historical_orphan',id:'orphan-h',name:'面拉',source_label:'面拉',sets:[]}]]];
  data.workouts=sessions.map(([date,actions])=>({...createWorkout(new Date(date+'T12:00:00Z')),date,actions}));
  const bytes=Buffer.from(await (await pack(snapshot)).arrayBuffer());
  for (const width of [320,390]) {
    const ctx=await browser.newContext({...options,viewport:{width,height:740}});
    try {
      const p=await open(ctx), dialog=p.locator('dialog[open]').last();
      const btn=(name)=>dialog.getByRole('button',{name,exact:true});
      await openBackup(p); await pick(p,bytes); await btn('确认导入').tap(); await saved(p);
      if(await p.locator('#open-library').isVisible()) await p.locator('#open-library').tap();
      async function openMachine(id, search) {
        await p.locator('#search').fill(search);
        await p.locator('#rows .row[data-equipment-id="'+id+'"]').tap();
      }
      async function history(name) { await btn('查看'+name+'的历史与备注').tap();
        await dialog.locator('.catalog-action-history').waitFor(); assert.equal(await p.locator('dialog[open]').count(),1); }
      async function back() { await btn('返回').tap(); await dialog.locator('.catalog-action-history').waitFor({state:'detached'}); }
      const weights=()=>dialog.locator('.history-result').allTextContents();
      await openMachine('s1','绳索站');
      const opener=btn('查看面拉的历史与备注'); await opener.scrollIntoViewIfNeeded();
      const priorScroll=await dialog.evaluate(n=>n.scrollTop);
      await history('面拉');
      assert.deepEqual(await weights(),['12.5 kg × 12','102.5 lb × 9','15 kg × 8','17.5 kg × 6','11 kg × 9']);
      assert.equal(await dialog.locator('.warmup').count(),1);
      assert.equal(await dialog.locator('.workout-history-set small:not(.warmup)').count(),0);
      assert.deepEqual(await dialog.locator('.workout-history-heading b').allTextContents(),['2026 年 12 月 19 日','2025 年 12 月 18 日']);
      assert.deepEqual(await dialog.locator('.history-note-panel h3').allTextContents(),['本器械备注','通用备注']);
      assert.deepEqual(await dialog.locator('.workout-note').allTextContents(),['本站 7 格',note]);
      await btn('展开备注').tap(); await btn('收起备注').tap();
      const boxes=await dialog.locator('.workout-history-set').evaluateAll(ns=>ns.map(n=>{const b=n.getBoundingClientRect();return [Math.round(b.left),Math.round(b.width),n.scrollWidth-n.clientWidth]}));
      assert.deepEqual(boxes[0],boxes[3]); assert.deepEqual(boxes[0],boxes[4]); assert(boxes.every(b=>b[2]<=1));
      const row = await dialog.locator('.workout-history-set').evaluateAll(cells => cells.slice(0, 3).map(cell => ({
        height: cell.getBoundingClientRect().height,
        bottom: cell.querySelector('.history-result').getBoundingClientRect().bottom,
        fill: getComputedStyle(cell).backgroundColor,
      })));
      assert(row.every(cell => cell.height === row[0].height && Math.abs(cell.bottom - row[0].bottom) < 1),
        'the warm-up label keeps all three results aligned');
      assert.notEqual(row[0].fill, row[1].fill, 'warm-up and working sets are visually distinct');
      assert.equal(await dialog.evaluate(n=>n.scrollWidth<=n.clientWidth+1),true);
      if(process.env.REPFOLIO_HISTORY_SCREENSHOTS) await p.screenshot({path:process.env.REPFOLIO_HISTORY_SCREENSHOTS+'/history-'+browser.browserType().name()+'-'+width+'.png'});
      await back(); assert(Math.abs(await dialog.evaluate(n=>n.scrollTop)-priorScroll)<2);
      assert.equal(await opener.evaluate(n=>n===document.activeElement),true);
      // Cross-feature contract: one real backdrop touch goes back exactly
      // one level; only a second touch may dismiss the restored equipment.
      const dialogId = await dialog.getAttribute('aria-labelledby');
      const restoredScroll = await dialog.evaluate(n=>n.scrollTop);
      await history('面拉');
      await p.evaluate(() => {
        window.__historyBackgroundTaps = 0;
        document.getElementById('library-view').addEventListener('click', () => window.__historyBackgroundTaps++);
      });
      assert((await dialog.boundingBox()).y>10);
      await p.touchscreen.tap(8,5);
      await dialog.locator('.catalog-action-history').waitFor({state:'detached'});
      assert.equal(await p.locator('dialog[open]').count(),1);
      assert.equal(await dialog.getAttribute('aria-labelledby'),dialogId);
      assert.equal(await opener.evaluate(n=>n===document.activeElement),true);
      assert(Math.abs(await dialog.evaluate(n=>n.scrollTop)-restoredScroll)<2);
      assert((await dialog.boundingBox()).y>10);
      await p.touchscreen.tap(8,5); await saved(p);
      assert.equal(await p.evaluate(() => window.__historyBackgroundTaps),0);
      assert.equal(await p.locator('#search').inputValue(),'绳索站');
      await openMachine('s2','绳索站'); await history('面拉');
      assert.deepEqual(await weights(),['41 kg × 7']); assert.equal(await dialog.locator('.workout-note').textContent(),note);
      await p.keyboard.press('Escape'); await dialog.locator('.catalog-action-history').waitFor({state:'detached'}); await btn('关闭').tap();
      await openMachine('equipment-cable-station-unbranded','Generic'); await history('面拉');
      await dialog.getByText('还没有已完成的历史组。').waitFor(); await back(); await btn('关闭').tap();
      await openMachine('e0','Pec Deck');
      await dialog.getByRole('heading',{name:'Atlas Pec Deck',exact:true}).waitFor();
      assert.equal(await dialog.locator('.history-use-guide').count(),1);
      assert.equal(await dialog.locator('.history-action-link').count(),2);
      assert.deepEqual(await dialog.locator('.history-action-chevron').evaluateAll(ns=>ns.map(n=>n.getAttribute('aria-hidden'))),['true','true']);
      const first = btn('查看Chest Fly的历史与备注');
      const second = btn('查看Reverse Fly的历史与备注');
      const edit = dialog.locator('.equipment-use').filter({has:p.getByRole('button',{name:'查看Reverse Fly的历史与备注',exact:true})}).getByRole('button',{name:'编辑用法',exact:true});
      assert.equal(await first.textContent(),'Chest Fly 胸 · 默认');
      assert.equal(await second.textContent(),'Reverse Fly 肩');
      const boxesBefore = await dialog.locator('.equipment-use .use-line').evaluateAll(rows => rows.map(row=>{
        const a=row.querySelector('.history-action-link').getBoundingClientRect();
        const b=row.querySelector('.quiet-detail-action').getBoundingClientRect();
        return {h:row.getBoundingClientRect().height, gap:b.left-a.right, left:a.height, edit:b.height};
      }));
      assert(boxesBefore.every(r=>r.h>=44 && r.h<=48 && r.left>=44 && r.edit>=44 && r.gap>=8),
        'no added row height; history and Edit keep separate comfortable targets');
      if(process.env.REPFOLIO_ENTRY_SCREENSHOTS) {
        await p.locator('#message:empty').waitFor({state:'attached'});
        await p.screenshot({path:process.env.REPFOLIO_ENTRY_SCREENSHOTS+'/equipment-history-entry-'+browser.browserType().name()+'-'+width+'.png'});
      }
      const titleToChevron = await first.evaluate(n => n.lastElementChild.getBoundingClientRect().left -
        n.firstElementChild.getBoundingClientRect().right);
      assert(titleToChevron >= 4 && titleToChevron <= 11, 'the history chevron visually belongs to the title, not Edit');
      const box=await first.boundingBox();
      await first.tap({position:{x:box.width-5,y:box.height/2}});
      await dialog.locator('.catalog-action-history').waitFor();
      assert.deepEqual(await weights(),['36 lb × 7','31 kg × 7']);
      await back();
      assert.equal(await first.evaluate(n=>n===document.activeElement),true);
      await second.focus(); await p.keyboard.press('Enter');
      await dialog.locator('.catalog-action-history').waitFor();
      assert.deepEqual(await weights(),['26 kg × 8']); await back();
      assert.equal(await second.evaluate(n=>n===document.activeElement),true);
      await p.keyboard.press('Tab');
      assert.equal(await edit.evaluate(n=>n===document.activeElement),true);
      await edit.tap();
      await dialog.getByLabel('用法名称').fill('仅测试草稿'); assert.equal(await dialog.locator('.history-action-link').count(),0);
      const [cancel, save] = await dialog.locator('.inline-equipment-footer button').evaluateAll(buttons =>
        buttons.map(button => button.getBoundingClientRect().toJSON()));
      assert(Math.abs(cancel.width - save.width) < 1 && cancel.right < save.left && cancel.top === save.top &&
        cancel.height >= 44 && save.height >= 44, 'inline actions share a row and keep separate touch targets');
      await btn('取消').tap();
      assert.equal(await edit.evaluate(n=>n===document.activeElement),true);
      await btn('关闭').tap();
      await openMachine('e1','测试器械1');
      assert.equal(await dialog.locator('.history-use-guide').count(),0);
      const long=btn('查看'+longName+'的历史与备注');
      const geometry=await long.evaluate(n=>{
        const panel=n.closest('dialog'), edit=n.closest('.use-line').lastElementChild;
        return panel.scrollWidth<=panel.clientWidth+1 &&
          n.getBoundingClientRect().right < edit.getBoundingClientRect().left;
      });
      assert(geometry,'a long bilingual name never overlaps Edit or widens the sheet');
      await history(longName); await back(); await btn('关闭').tap();
      await p.locator('#search').fill('测试弯举'); await p.locator('#rows .row[data-action-ids="d0"]').tap();
      await history('测试弯举'); assert.deepEqual(await weights(),['14 次']);
      await dialog.getByText('暂无备注',{exact:true}).waitFor(); await back(); await btn('关闭').tap();
      const actual=(await exportBackup(p)).snapshot.data;
      assert.deepEqual(actual.workouts,data.workouts); assert.deepEqual(actual.actions,data.actions);
      assert.deepEqual(actual.cable_metadata,data.cable_metadata);
    } finally { await ctx.close(); }
  }
  console.log('catalog history: 320/390 control geometry, native taps, keyboard and focus, standalone and station isolation, no writes');
}
