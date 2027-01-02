import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
const longMachine = 'PRIME Seated Row International Performance Centre Unilateral Converging Chest Supported Machine';
const longStation = 'Atlantis Cable Station International Performance Centre Double Tower';
const lat = '正握宽距高位下拉', row = '窄距对握坐姿划船';

export async function workoutMovementLabelFlow({browser,options,open,openBackup,exportBackup,saved,pick,disconnect,connect}) {
  const source = fixture(2), data = source.data;
  Object.assign(data.equipment[0], { brand:'PRIME', name:longMachine.substring('PRIME '.length) });
  Object.assign(data.equipment[1], { brand:'Panatta', name:'Hack Squat', image:'media/second.png' });
  source.media.set('media/second.png', new Blob([readFileSync('dist/icon-512.png')], {type:'image/png'}));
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
  const current = {...createWorkout(date(day)),date:day,name:'Upper · 训练动作示例',running_since:date(day).getTime()};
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
          longMachine,'Panatta Hack Squat','器械划船',lat]);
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
      // Test the actual collapsed and expanded training rows at the target
      // portrait width and a narrow phone. The rest of this existing flow
      // continues to verify counts, history, notes and backup equivalence.
      if (width===390) await p.setViewportSize({width:440,height:956});
      const card = p.locator('.workout-overview');
      assert.deepEqual(await card.locator('.workout-progress-number').allTextContents(),['4/6','6/24']);
      assert.deepEqual(await card.locator('.workout-progress-label').allTextContents(),['热身组','正式组']);
      const progressLayout=await card.evaluate(n=>{
        const box=e=>e.getBoundingClientRect();
        const title=n.querySelector('.workout-title'),h=box(title);
        const columns=[...n.querySelectorAll('.workout-progress-column')];
        const boxes=columns.map(box),nums=columns.map(c=>box(c.querySelector('.workout-progress-done')));
        return {gap:columns.every(c=>Math.abs(box(c.querySelector('.workout-progress-number')).top-
          box(c.querySelector('.workout-progress-label')).bottom-4)<1),
          equal:Math.abs(boxes[0].width-boxes[1].width)<1,
          aligned:Math.abs(nums[0].bottom-nums[1].bottom)<1,
          fit:boxes[1].right<=h.right+1&&boxes[0].left>=box(title.querySelector('button')).right,
          center:Math.abs((boxes[0].top+boxes[0].bottom-h.top-h.bottom)/2)<1,
          titleVisible:box(title.querySelector('h1')).width>50,
          plainTypography:columns.every(c=>['.workout-progress-number','.workout-progress-done','.workout-progress-total'].every(sel=>{
            const style=getComputedStyle(c.querySelector(sel));
            return Math.abs(parseFloat(style.fontSize)-.9*parseFloat(getComputedStyle(document.documentElement).fontSize))<.01 &&
              style.fontWeight==='500' && style.color==='rgb(97, 112, 135)';
          }))};
      });
      assert.deepEqual(progressLayout,{gap:true,equal:true,aligned:true,fit:true,center:true,titleVisible:true,plainTypography:true});
      assert.equal(await card.count(),1,'one shared identity and timer surface');
      if(process.env.REPFOLIO_PROGRESS_SHOTS) await card.screenshot({path:process.env.REPFOLIO_PROGRESS_SHOTS+
        '/' + browser.browserType().name() + '-' + p.viewportSize().width + '.png'});
      const overview = await card.evaluate(node=>{
        const box=n=>n.getBoundingClientRect();
        const bounds=box(node), title=node.querySelector('.workout-title'),
          meta=node.querySelector('.workout-meta'), tools=node.querySelector('.workout-session-tools');
        const children=[title,meta,tools], positions=children.map(box);
        return {
          sameCard:children.every(child=>child.parentElement===node),
          ordered:positions[0].bottom<=positions[1].top && positions[1].bottom<=positions[2].top,
          fits:[...positions,...[...node.querySelectorAll('button')].map(box)].every(r=>r.left>=bounds.left-1 && r.right<=bounds.right+1),
          hitTargets:[...node.querySelectorAll('.workout-tool, .workout-timer-toggle, .workout-order-trigger')].every(n=>box(n).height>=44),
          hasSharedSilver:getComputedStyle(node).backgroundImage.includes('linear-gradient'),
          hasDial:getComputedStyle(node,'::before').backgroundImage.includes('workout-dial.svg'),
          transparentTimer:getComputedStyle(tools).backgroundImage==='none' &&
            getComputedStyle(tools).boxShadow==='none',
          compact:Math.abs(bounds.height-positions.reduce((sum,r)=>sum+r.height,8))<=1,
          noGym:meta.querySelectorAll(':scope > span').length===1,
          running:!!tools.querySelector('[aria-label="停止训练计时"]'),
          firstActionGap:box(document.querySelector('.workout-action-header')).top-bounds.bottom,
        };
      });
      assert.deepEqual(overview,{sameCard:true,ordered:true,fits:true,hitTargets:true,hasSharedSilver:true,
        hasDial:true,transparentTimer:true,compact:true,noGym:true,running:true,firstActionGap:3},
        'active workout with no gym keeps the shared card, controls and list geometry');
      // Track already decoded photos, illustrations/type icons, URL allocations,
      // and load events, not just geometry after the new images have loaded.
      // Before the fix all 11 image nodes were replaced and both blob URLs
      // revoked/recreated on every click.
      await p.evaluate(async () => {
        const images=[...document.querySelectorAll('.workout-action-header .thumb img')];
        await Promise.all(images.map(img=>img.decode()));
        const originalCreate=URL.createObjectURL, originalRevoke=URL.revokeObjectURL;
        const src=images.map(img=>img.src);
        const counts={created:0,revoked:0,loads:0,removed:0,srcChanges:0};
        URL.createObjectURL=function(...args){counts.created++;return originalCreate.apply(this,args);};
        URL.revokeObjectURL=function(...args){counts.revoked++;return originalRevoke.apply(this,args);};
        const list=document.querySelector('.workout-movements');
        const load=e=>{if(e.target.matches('.workout-action-header .thumb img'))counts.loads++;};
        document.addEventListener('load',load,true);
        const observer=new MutationObserver(records=>{
          for(const record of records){
            if(record.type==='attributes' && images.includes(record.target))counts.srcChanges++;
            for(const node of record.removedNodes)
              if(images.some(img=>node===img||node.contains(img)))counts.removed++;
          }
        });
        observer.observe(list.parentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['src']});
        window.movementImageProbe={images,src,counts,stop(){
          observer.disconnect();document.removeEventListener('load',load,true);
          URL.createObjectURL=originalCreate;URL.revokeObjectURL=originalRevoke;
        }};
      });
      const longRow=headers.nth(7).locator('button.row');
      const shortRow=headers.nth(2).locator('button.row');
      const titleGeometry=locator=>locator.locator('.title').evaluate(n=>{
        const style=getComputedStyle(n);
        return {text:n.textContent,height:n.clientHeight,line:parseFloat(style.lineHeight),
          scrollWidth:n.scrollWidth,clientWidth:n.clientWidth,scrollHeight:n.scrollHeight,
          whitespace:style.whiteSpace,overflow:style.overflow,textOverflow:style.textOverflow,
          clamp:style.webkitLineClamp,font:style.fontSize,weight:style.fontWeight};
      });
      const collapsed=await titleGeometry(longRow);
      const short=await titleGeometry(shortRow);
      assert.equal(collapsed.text,longMachine);
      assert.equal(collapsed.whitespace,'nowrap');
      assert.equal(collapsed.textOverflow,'ellipsis');
      assert.equal(collapsed.overflow,'hidden');
      assert(collapsed.height<=collapsed.line+1 && collapsed.scrollWidth>collapsed.clientWidth);
      assert.equal(short.text,'深蹲');
      assert(short.height<=short.line+1 && short.scrollWidth<=short.clientWidth);
      assert.equal(await longRow.getAttribute('aria-expanded'),'false');
      await longRow.tap();
      assert.equal(await longRow.getAttribute('aria-expanded'),'true');
      const expandedTitle=await titleGeometry(longRow);
      assert.deepEqual(expandedTitle,collapsed,'expanded long title retains the exact one-line ellipsis and complete DOM text');
      // Both open at once (independent candidates); collapse A and B in turn.
      await shortRow.tap();
      assert.equal(await longRow.getAttribute('aria-expanded'),'true');
      assert.equal(await shortRow.getAttribute('aria-expanded'),'true');
      await longRow.tap();
      assert.equal(await longRow.getAttribute('aria-expanded'),'false');
      assert.deepEqual(await titleGeometry(longRow),collapsed);
      assert.deepEqual(await titleGeometry(shortRow),short);
      assert.deepEqual(await titleGeometry(shortRow),short,'short titles keep the same natural single line when expanded');
      await shortRow.tap();
      assert.equal(await shortRow.getAttribute('aria-expanded'),'false');
      const imageEvidence=await p.evaluate(async()=>{
        await new Promise(requestAnimationFrame);
        const probe=window.movementImageProbe;
        const current=[...document.querySelectorAll('.workout-action-header .thumb img')];
        const result={count:current.length,same:current.every((img,i)=>img===probe.images[i]),
          sources:current.every((img,i)=>img.src===probe.src[i]),
          decoded:current.every(img=>img.complete&&img.naturalWidth>0),...probe.counts};
        probe.stop();delete window.movementImageProbe;
        return result;
      });
      console.log('Workout expansion image evidence '+p.viewportSize().width+'px: '+JSON.stringify(imageEvidence));
      assert.deepEqual(imageEvidence,{count:11,same:true,sources:true,decoded:true,created:0,revoked:0,loads:0,removed:0,srcChanges:0},
        'expansion/collapse never reattaches, reloads or recreates the thumbnail sources');
      await headers.nth(7).getByRole('button',{name:/^查看.*的详情$/}).tap();
      const fullDetail=p.locator('.workout-details[open] .title');
      assert.equal(await fullDetail.textContent(),longMachine);
      await button(p,'关闭').tap();
      if (width===390) await p.setViewportSize({width,height:865});
      if (width===320) await connect(ctx);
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
        await dialog.getByText(note,{exact:true}).first().waitFor();
        assert.deepEqual(await dialog.locator('.history-note-panel h3').allTextContents(),
          i === 5 ? ['通用备注'] : ['本器械备注','通用备注']);
        assert.equal(await dialog.getByText('第 5 格',{exact:true}).count(),i === 4 ? 1 : 0);
        assert.equal(await dialog.getByText('第 2 格',{exact:true}).count(),0);
        assert.deepEqual(await dialog.locator('.workout-history-set b').allTextContents(),[weight+' kg × 8']);
        await button(p,'关闭').tap();
        await toggle.tap();
        assert.equal(await card.locator('.sub').textContent(),sub+' · '+formal);
      }
      // Start in the running workout, not the Action Library. No second sheet or navigation.
      const info = index => headers.nth(index).getByRole('button',{name:/^查看.*的详情$/}).tap();
      const dialog = p.locator('.workout-details[open]');
      const tap = name => dialog.getByRole('button',{name,exact:true}).tap();
      const edit = async (label, text, commit = true) => {
        await tap('编辑'+label);
        await dialog.getByRole('textbox',{name:label}).fill(text);
        await tap(commit ? '保存' : '取消');
        await dialog.getByRole('heading',{name:'历史与备注',exact:true}).waitFor();
      };
      const expected = structuredClone(data);
      if(width===320){
        const first=headers.nth(0).locator('button.row'), second=headers.nth(1).locator('button.row');
        const frame=p.locator('.workout-movement').first();
        const input=frame.getByLabel('第 1 组次数',{exact:true});
        await first.tap();
        // Hold the actual native IDB open before its transaction begins.
        // Forward its successful result only after collapse/reopen, so the
        // editor's own queued numeric commit (not a mocked write) resolves.
        await p.evaluate(()=>{
          const open=IDBFactory.prototype.open;
          IDBFactory.prototype.open=function(...args){
            if(args[0]!=='repfolio')return open.apply(this,args);
            IDBFactory.prototype.open=open;
            const request=open.apply(this,args), facade={};
            request.onsuccess=()=>{
              facade.result=request.result;
              window.finishNumericWrite=()=>facade.onsuccess();
            };
            request.onerror=()=>{facade.error=request.error;facade.onerror();};
            return facade;
          };
        });
        await input.fill('9');
        await p.waitForFunction(()=>typeof window.finishNumericWrite==='function');
        await second.tap();
        assert.equal(await first.getAttribute('aria-expanded'),'true');
        assert.equal(await input.inputValue(),'9','blur to another action keeps pending value');
        await first.tap();
        assert.equal(await frame.locator('.workout-sets').count(),0);
        await first.tap();
        assert.equal(await input.inputValue(),'9','rapid reopen cannot revert a pending edit');
        await p.evaluate(()=>{window.finishNumericWrite();delete window.finishNumericWrite;});
        await p.locator('.workout-save-mark[data-state=idle]').waitFor({state:'attached'});
        assert.equal(await input.inputValue(),'9');
        assert.equal(await frame.getByRole('button',{name:'第 1 组完成'}).getAttribute('aria-pressed'),'true');
        await first.tap();await second.tap();
        expected.workouts[1].actions[0].sets[0].reps=9;
      }
      const active = headers.nth(7).locator('button.row');
      await active.tap();
      await info(7);
      if (width===320) await disconnect(ctx);
      await edit('用法备注','取消这一条',false);
      await dialog.getByText('暂无备注',{exact:true}).waitFor();
      await edit('用法备注','座位 3 格\n脚稍靠前');
      await dialog.getByText('座位 3 格 脚稍靠前',{exact:true}).waitFor();
      await edit('用法备注','');
      await dialog.getByText('暂无备注',{exact:true}).waitFor();
      await edit('用法备注','座位 4 格');
      expected.actions.find(a=>a.id==='a0').notes='座位 4 格';
      await tap('关闭');
      assert.equal(await active.getAttribute('aria-expanded'),'true','expanded sets survive editing');
      await info(4);
      await edit('本器械备注','第 7 格');
      expected.cable_station_notes[0].notes='第 7 格';
      await dialog.getByText('共享下拉备注',{exact:true}).waitFor();
      await edit('通用备注','共享修改');
      expected.cable_metadata[0].notes='共享修改';
      await tap('关闭');
      await info(10);
      await dialog.getByText('第 2 格',{exact:true}).waitFor();
      await dialog.getByText('共享修改',{exact:true}).waitFor();
      await tap('关闭');
      await info(5);
      assert.equal(await dialog.getByRole('button',{name:'编辑本器械备注'}).count(),0);
      await dialog.getByText('共享修改',{exact:true}).waitFor();
      await tap('关闭');
      if (width===320) await connect(ctx);
      assert.equal(await headers.nth(9).getByRole('button',{name:/^查看.*的详情$/}).count(),0);
      // A failed write doesn't dismiss the editor or lose the text.
      if (width===320) {
        await info(7);
        await tap('编辑用法备注');
        await dialog.getByRole('textbox',{name:'用法备注'}).fill('失败后重试');
        await p.evaluate(()=>{
          const previous=IDBDatabase.prototype.transaction;
          IDBDatabase.prototype.transaction=function(names,mode,...args) {
            const tx=previous.call(this,names,mode,...args);
            if (mode==='readwrite') {
              IDBDatabase.prototype.transaction=previous;
              queueMicrotask(()=>tx.abort());
            }
            return tx;
          };
        });
        await tap('保存');
        await dialog.getByRole('alert').filter({hasText:/保存失败/}).waitFor();
        assert.equal(await dialog.getByRole('textbox',{name:'用法备注'}).inputValue(),'失败后重试');
        await tap('保存');
        await dialog.getByText('失败后重试',{exact:true}).waitFor();
        expected.actions.find(a=>a.id==='a0').notes='失败后重试';
        await tap('关闭');
      }
      // Concurrent real IndexedDB writer wins; stale sheet retains its draft and cannot overwrite it.
      if (width===390) {
        await info(7);
        await tap('编辑用法备注');
        const draft=dialog.getByRole('textbox',{name:'用法备注'});
        await draft.fill('未保存的草稿');
        const peer=await open(ctx);
        await peer.evaluate(async()=>{
          const {load,edit} = await import('/storage.js');
          await edit(await load(),d=>{d.actions.find(a=>a.id==='a0').notes='另一个窗口';});
        });
        await peer.close();
        await tap('保存');
        await dialog.getByText('资料已在其他窗口更新，请重新打开后再试',{exact:true}).waitFor();
        assert.equal(await draft.inputValue(),'未保存的草稿');
        expected.actions.find(a=>a.id==='a0').notes='另一个窗口';
        await tap('取消');
        await tap('关闭');
      }
      await p.evaluate(()=>{
        const revoke=URL.revokeObjectURL;
        const sources=[...document.querySelectorAll('.workout-action-header .thumb img')]
          .map(img=>img.src).filter(src=>src.startsWith('blob:'));
        const revoked=new Set();
        URL.revokeObjectURL=function(src){revoked.add(src);return revoke.call(this,src);};
        window.exitPhotoProbe={sources,revoked,stop(){URL.revokeObjectURL=revoke;}};
      });
      await button(p,'返回训练记录').tap();
      assert(await p.evaluate(()=>{
        const probe=window.exitPhotoProbe;
        const released=probe.sources.length===2&&probe.sources.every(src=>probe.revoked.has(src));
        probe.stop();delete window.exitPhotoProbe;
        return released;
      }),'leaving the workout still releases its live photo URLs');
      const backup = await exportBackup(p);
      assert.deepEqual(backup.snapshot.data,expected,'only explicitly edited notes changed, not sets/timer/snapshots');
      if (width===390) {
        const restored=await browser.newContext({...options,viewport:{width,height:865}});
        try {
          const next=await open(restored);
          await openBackup(next);
          await pick(next,backup.bytes);
          await button(next,'确认导入').tap();
          await saved(next);
          await next.reload();
          const again=await exportBackup(next);
          assert.deepEqual(again.snapshot.data,expected);
          assert.deepEqual(again.snapshot.manifest.extension,source.manifest.extension);
          assert.deepEqual([...again.snapshot.media.keys()],[...source.media.keys()]);
          for (const [key,blob] of source.media) assert.deepEqual(
            await again.snapshot.media.get(key).arrayBuffer(), await blob.arrayBuffer());
        } finally { await restored.close(); }
      }
    } finally {
      await ctx.close();
    }
  }
  console.log('training movement captions: six types, recorded station identity, named default, and narrow rows passed');
}
