import { openSettings } from './settings-navigation.js';
import assert from 'node:assert/strict';
import { deflateSync, crc32 } from 'node:zlib';
import { pack } from '../app/archive.js';
import { fixture } from './fixture.js';
import { assertCatalogFilterLayout, assertWorkoutPickerScrollRail, exerciseWorkoutPickerScrollRail } from './catalog-filter-layout.js';
import { testDevice } from './test-device.js';
import { assertVenueGroupLayout, assertVenueRuleMark, traceVenueAvatarURLs, assertVenueAvatarBytes, assertVenueAvatarReleased } from './venue-group-layout.js';

// Small but asymmetric and distinct RGB catalog photos. No real media.
function patternedPhoto(width,height){
  const chunk=(type,data)=>{
    const label=Buffer.from(type),size=Buffer.alloc(4),crc=Buffer.alloc(4);
    size.writeUInt32BE(data.length);crc.writeUInt32BE(crc32(Buffer.concat([label,data])));
    return Buffer.concat([size,label,data,crc]);
  };
  const header=Buffer.alloc(13);header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;header[9]=2;
  const raw=Buffer.alloc(height*(width*3+1));
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=y*(width*3+1)+1+x*3;raw[i]=(x*11+y*3)%256;raw[i+1]=(x*7+y*17)%256;raw[i+2]=(x+y*13)%256;
  }
  return new Blob([Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))])],{type:'image/png'});
}

// Synthetic old-v8 library, including existing plans, unknown fields and media.
export async function venuePlanFlow({browser,options,open,openBackup,pick,saved,exportBackup,disconnect,connect}) {
  const width=Number(process.env.VENUE_PLAN_TOUCH_WIDTH)||(browser.browserType().name()==='webkit'?320:390);
  const context=await testDevice(browser,{...options,viewport:{width,height:844}});
  let fresh;
  const source=fixture(4);
  const longBrand='超长合成器械品牌名称'.repeat(8);
  source.data.equipment[3].brand=longBrand;
  source.data.equipment[1].name='测试器械1·长名称与排序手柄边距检查';
  source.data.equipment[0].image='media/portrait.png';
  source.data.equipment[1].image='media/landscape.png';
  source.media.set('media/portrait.png',patternedPhoto(24,96));
  source.media.set('media/landscape.png',patternedPhoto(96,24));
  source.media.set('media/gym-cover.png',patternedPhoto(80,40));
  source.data.gyms[0].cover_image='media/gym-cover.png';
  source.data.gyms.push({id:'g2',name:'远端馆',city:'南区',cover_image:'media/gym-cover.png'});
  source.data.gym_equipment.push({equipment_id:'e2',gym_id:'g2'});
  source.data.equipment.push({id:'cs',type:'cable',name:'Cable Station',brand:'合成'});
  source.data.gym_equipment.push({equipment_id:'cs',gym_id:'g'});
  source.data.actions.push({id:'solo',name:'俯卧撑',type:'other',equipment_id:null,muscle_tags:['chest'],illustration_key:'burpee-broad-jump'});
  source.data.training_ideas=[{id:'idea',name:'既有思路',days:[{id:'day',name:'既有日',items:[]}],future:'keep'}];
  source.data.workouts=[{id:'prior-workout',name:'既有训练',date:'2026-01-01',created_at:1,gym_id:'g',gym_name:'测试馆',elapsed_ms:1000,running_since:null,actions:[{id:'entry',equipment_id:'e0',action_id:'a0',cable_definition_id:null,type:'equipment',name:'A 测试器械0',use:'正握',image:'media/sample.png',unit:'kg',sets:[{id:'set',weight:60,reps:8,unit:'kg',warmup:false,done:true}]}]}];
  source.data.cardio=[{id:'prior-cardio',type:'hiit',date:'2026-01-01',created_at:2,duration_s:1800}];
  const oldBytes=Buffer.from(await (await pack(source)).arrayBuffer());
  try {
    const p=await open(context);
    let page=p;
    const panel=()=>page.locator('dialog[open]').last();
    const btn=(name,scope=page)=>scope.getByRole('button',{name,exact:true}).last();
    const tap=(name,scope=page)=>btn(name,scope).tap();
    const f=(name)=>panel().getByLabel(name,{exact:true}).last();
    const screen=()=>page.locator('#plans-view');
    async function plans(){
      await page.locator('#open-plans:enabled').tap();
      await tap('方案',screen());
    }
    async function restored(bytes){
      await openBackup(page);await pick(page,bytes);await tap('确认导入',panel());await saved(page);
    }
    const read=()=>page.evaluate(()=>new Promise((resolve,reject)=>{
      const req=indexedDB.open('repfolio');req.onerror=()=>reject(req.error);
      req.onsuccess=()=>{const db=req.result,tx=db.transaction('state');
        const get=tx.objectStore('state').get('current');tx.oncomplete=()=>{db.close();resolve(get.result);};
        tx.onabort=()=>reject(tx.error);};
    }));
    const data=async()=>(await read()).data;
    const drafts=async()=>(await data()).training_plans??[];
    const byName=async(name)=>(await drafts()).find(x=>x.name===name);
    const fit=async()=>{
      const prior=page.viewportSize();
      for(const w of [320,390,430]){
        await page.setViewportSize({width:w,height:844});
        assert(await page.evaluate(()=>{
          const el=[...document.querySelectorAll('dialog[open]')].at(-1)||document.querySelector('#plans-view');
          return el.scrollWidth<=el.clientWidth+1&&document.documentElement.scrollWidth<=innerWidth+1;
        }),'plan overflow at '+w);
      }
      await page.setViewportSize(prior);
    };
    async function create(name,gym){
      await tap('新建训练方案',screen());await tap('从零创建',panel());
      await f('方案名称').fill(name);
      if(gym){
        await tap('健身房',panel());
        const search = panel().getByRole('searchbox',{name:'搜索健身房或城市',exact:true});
        assert.equal(await panel().locator('.catalog-tools .search').count(),1);
        assert.equal(await btn('未指定健身房',panel()).getAttribute('aria-pressed'),'true');
        assert.equal(await btn(gym,panel()).locator('.thumb').count(),1);
        const count=await panel().locator('.catalog-single-choice').count();
        await search.fill('没有匹配的合成场馆');
        assert.equal(await panel().locator('.catalog-single-choice').count(),1);
        await tap('清空搜索',panel());
        assert.equal(await search.inputValue(),'');
        assert.equal(await panel().locator('.catalog-single-choice').count(),count);
        await fit();
        await tap(gym,panel());
      }
      await tap('创建方案',panel());await saved(page);
    }
    const goBack=async()=>{
      const back=screen().locator('.plan-back');
      await back.first().tap();
    };
    const choose=async(eid,uses)=>{
      const row=panel().locator('.row[data-equipment-id="'+eid+'"]');
      await row.waitFor();await row.tap();
      for(const use of uses) await panel().getByRole('checkbox',{name:use,exact:true}).check();
    };
    const row=()=>panel().locator('.row[data-equipment-id]');
    await restored(oldBytes);
    await traceVenueAvatarURLs(page);
    if(await page.locator('#open-library').isVisible())await page.locator('#open-library:enabled').tap();
    await assertCatalogFilterLayout(page,page.locator('#filters'),4);
    await tap('类型',page.locator('#filters'));await tap('器械',panel());
    await assertCatalogFilterLayout(page,page.locator('#filters'),4,{selectedType:true});await tap('清除类型',page.locator('#filters'));
    await page.locator('#open-gyms:enabled').tap();
    await assertCatalogFilterLayout(page,page.locator('.gym-filter-bar'),2);
    await plans();
    await tap('新建训练方案',screen());await tap('从零创建',panel());
    assert.equal(await f('方案名称').inputValue(),'');
    await tap('取消',panel());await saved(page);
    assert.deepEqual(await data(),source.data);
    await create('无馆空方案');
    assert.equal((await byName('无馆空方案')).gym_id,null);
    assert.deepEqual((await byName('无馆空方案')).items,[]);
    await tap('＋ 添加训练项',screen());await tap('取消',panel());
    // New-item cancellation must leave the original empty plan intact.
    if(await panel().count()) await tap('取消',panel());
    await saved(page);assert.deepEqual((await byName('无馆空方案')).items,[]);
    await goBack();
    assert.match(await screen().innerText(),/未指定健身房/);
    await tap('新建训练方案',screen());await tap('从零创建',panel());await f('方案名称').fill('无馆空方案');
    assert.match(await panel().innerText(),/同一健身房已有同名方案/);
    assert(await btn('创建方案',panel()).isEnabled());
    await tap('取消',panel());await saved(page);
    assert.equal((await drafts()).length,1);
    const longName='合成很长的场馆专属训练方案'.repeat(8);
    await create(longName,'测试馆 · 北区');
    await fit();
    const shot=async(name)=>{if(process.env.VENUE_PLAN_TOUCH_SHOTS)await page.screenshot({path:process.env.VENUE_PLAN_TOUCH_SHOTS+'/'+browser.browserType().name()+'-'+width+'-'+name+'.png'});};
    let venue=(await byName(longName));assert.equal(venue.gym_id,'g');
    await tap('＋ 添加训练项',screen());
    assert.equal(await row().filter({hasText:'测试器械2'}).count(),0,'other gym machine cannot be chosen');
    assert.equal(await row().filter({hasText:'俯卧撑'}).count(),1,'standalone action belongs to scoped picker');
    assert.equal(await row().filter({hasText:'Generic Cable Station'}).count(),0,'generic cable station not tied to gym');
    const facets=()=>panel().locator('.catalog-filters');
    await assertCatalogFilterLayout(page,facets(),3);await shot('bound-three-facets');
    assert.equal(await panel().locator('.catalog-tools .catalog-filters').count(),1);
    assert.equal(await panel().locator('.catalog-list [data-equipment-id="e0"] .library-brand').count(),1);

    await tap('品牌',facets());await assertWorkoutPickerScrollRail(page,panel(),{options:true});await tap(longBrand,panel());
    assert.equal(await row().count(),1);assert.equal(await row().first().getAttribute('data-equipment-id'),'e3');
    await assertCatalogFilterLayout(page,facets(),3,{selectedLongBrand:true});await shot('selected-long-brand');
    await tap('清除品牌',facets());
    assert.equal(await row().filter({hasText:'测试器械0'}).count(),1);
    assert.equal(await row().filter({hasText:'测试器械2'}).count(),0);
    assert.equal(await row().filter({hasText:'俯卧撑'}).count(),1);
    await tap('类型',facets());await tap('器械',panel());
    assert.equal(await row().filter({hasText:'俯卧撑'}).count(),0);
    await assertCatalogFilterLayout(page,facets(),3,{selectedType:true});await shot('bound-selected-type');
    await tap('清除类型',facets());assert.equal(await row().filter({hasText:'俯卧撑'}).count(),1);
    await exerciseWorkoutPickerScrollRail(page,panel(),browser.browserType().name());
    await choose('e0',['正握','对握']);await shot('picker');
    await tap('添加 2 个候选',panel());
    assert.equal(await f('热身组').inputValue(),'0');
    assert.equal(await f('正式组').inputValue(),'1');
    await f('热身组').fill('9999');await f('正式组').fill('9999');await fit();await shot('editor');
    await tap('保存',panel());await saved(page);
    // Highest valid set count must fit without splitting any of its digits.
    const detailRows=()=>screen().locator('.venue-item-row');
    const prior=page.viewportSize();
    for(const w of [320,390,430]){
      await page.setViewportSize({width:w,height:844});
      const geometry=await detailRows().first().evaluate(row=>{
        const columns=row.querySelector('.plan-columns'),warm=columns.querySelector(':scope > .plan-warm'),work=columns.querySelector(':scope > strong');
        const candidate=columns.firstElementChild.getBoundingClientRect();
        const range=node=>{const r=document.createRange();r.selectNodeContents(node);return [...r.getClientRects()].map(b=>({left:b.left,right:b.right,top:b.top,bottom:b.bottom}));};
        const labels=[...document.querySelectorAll('#plans-view .plan-section .plan-column-label')].map(e=>e.getBoundingClientRect().toJSON());
        return {warm:range(warm),work:range(work),candidate:candidate.toJSON(),labels};
      });
      assert.equal(geometry.warm.length,1,'9999 warmup wrapped at '+w);
      assert.equal(geometry.work.length,1,'9999 working wrapped at '+w);
      const [warm]=geometry.warm,[work]=geometry.work;
      assert(warm.left>=geometry.candidate.right-1&&warm.right<=work.left+1&&work.right<=w+1,'set count overlaps neighboring columns at '+w);
      assert.equal(geometry.labels.length,2);assert(geometry.labels[0].right<=geometry.labels[1].left+1);
    }
    await page.setViewportSize(prior);await shot('9999-portrait');
    assert.deepEqual((await byName(longName)).items.map(i=>[i.warmup_sets,i.work_sets]),[[9999,9999]]);
    await detailRows().first().tap();await f('热身组').fill('2');await f('正式组').fill('3');await tap('保存',panel());await saved(page);
    venue=await byName(longName);let [item]=venue.items;
    assert.deepEqual([item.warmup_sets,item.work_sets],[2,3]);assert.equal(item.candidates.length,2);
    const itemId=item.id, [first,second]=item.candidates;
    assert.deepEqual([first.action_id,second.action_id],['a0','b']);
    const cards=(row)=>row.locator('.venue-candidate');
    const primary=(row)=>row.locator('.venue-candidate-copy > strong').allTextContents();
    const secondary=(row)=>row.locator('.venue-candidate-copy > small:first-of-type').allTextContents();
    const photo=(row)=>row.locator('.venue-plan-photo img, .thumb img').first();
    async function assertPhoto(row,path){
      const pic=photo(row);await pic.waitFor();
      await page.waitForFunction(e=>e.complete&&e.naturalWidth>0,await pic.elementHandle());
      assert(await pic.evaluate(async (e,path)=>{
        const {load}=await import('/storage.js');
        const source=(await load()).media.get(path);
        const url=URL.createObjectURL(source);
        try{
          const expected=new Image();expected.src=url;await expected.decode();
          const png=image=>{const c=document.createElement('canvas');c.width=image.naturalWidth;c.height=image.naturalHeight;c.getContext('2d').drawImage(image,0,0);return c.toDataURL();};
          return e.src.startsWith('blob:')&&e.naturalWidth===expected.naturalWidth&&e.naturalHeight===expected.naturalHeight&&png(e)===png(expected);
        }finally{URL.revokeObjectURL(url);}
      },path), 'actual candidate thumbnail is not the catalog photo');
    }
    const overview=screen().locator('.venue-plan-overview');
    async function overviewFit(){
      const prior=page.viewportSize();
      const back=await screen().locator('.plan-back').boundingBox();
      assert(back.width>=44&&back.height>=44,'back target stays usable with a short label');
      for(const w of [320,390,430]){
        await page.setViewportSize({width:w,height:844});
        const gymBox=await overview.locator('.venue-location').boundingBox();
        const metaBox=await overview.locator('.plan-meta').boundingBox();
        assert(gymBox&&metaBox&&gymBox.x+gymBox.width<=metaBox.x+1,'gym and stats overlap at '+w);
        assert(Math.abs(gymBox.y+gymBox.height/2-(metaBox.y+metaBox.height/2))<2,'gym and stats not on same row at '+w);
        assert(metaBox.x+metaBox.width<=w&&gymBox.x>=0);
      }
      await page.setViewportSize(prior);
      await fit();
    }
    async function sharedCount(row,warm,work){
      const groups=row.locator('.plan-columns').first();
      assert.equal(await groups.locator(':scope > .plan-warm').count(),1);
      assert.equal(await groups.locator(':scope > strong').count(),1);
      assert.equal(await groups.locator(':scope > .plan-warm').textContent(),String(warm));
      assert.equal(await groups.locator(':scope > strong').textContent(),String(work));
      assert.equal(await row.locator('.venue-or').count(),1);
    }
    await overviewFit();
    assert.deepEqual(await primary(detailRows().first()),['A 测试器械0','A 测试器械0']);
    assert.deepEqual(await secondary(detailRows().first()),['正握','对握']);
    await sharedCount(detailRows().first(),2,3);
    async function photoFit(){
      const prior=page.viewportSize();
      for(const w of [320,390,430]){
        await page.setViewportSize({width:w,height:844});
        const clipped=await detailRows().evaluateAll(rows=>rows.flatMap(row=>[...row.querySelectorAll('.venue-candidate')].map((candidate,i,list)=>{
          const thumb=candidate.querySelector('.venue-plan-photo'),img=thumb?.querySelector('img');
          if(!thumb||!img)return null;
          const tb=thumb.getBoundingClientRect(),ib=img.getBoundingClientRect(),cb=candidate.getBoundingClientRect();
          const next=list[i+1]?.getBoundingClientRect();
          return ib.left>=tb.left-1&&ib.right<=tb.right+1&&ib.top>=tb.top-1&&ib.bottom<=tb.bottom+1&&ib.bottom<=cb.bottom+1&&(!next||ib.bottom<next.top);
        }))).then(v=>v.filter(x=>x!==null));
        assert(clipped.length>=2&&clipped.every(Boolean),'photo escapes thumbnail or overlaps next OR candidate at '+w);
      }
      await page.setViewportSize(prior);
    }
    for(const candidate of await cards(detailRows().first()).all())await assertPhoto(candidate,'media/portrait.png');
    await photoFit();
    await shot('photo-or-detail');
    // Reorder candidate priority inside the draft, not the saved item. Exercise
    // three identities, actual touch, the first Save tap, and deletion after a move.
    await detailRows().first().tap();
    await tap('＋ 添加候选动作',panel());await choose('cs',['面拉']);await tap('添加 1 个候选',panel());
    const editorCandidates=()=>panel().locator('.venue-candidate-order .venue-candidate');
    const editorOrder=()=>editorCandidates().locator('.venue-candidate-copy > strong').allTextContents();
    const candidateGrip=i=>editorCandidates().nth(i).locator('.gym-sort-grip');
    assert.deepEqual(await editorOrder(),['正握','对握','面拉']);
    await fit();await shot('candidate-sort');
    // The candidate list uses the same trusted-touch primitive as the gym-group manager.
    async function dragCandidate(from,to,offset=0){
      const a=await candidateGrip(from).boundingBox(),b=await candidateGrip(to).boundingBox();
      const start={x:Math.round(a.x+a.width/2),y:Math.round(a.y+a.height/2)};
      const end={x:start.x,y:Math.round(b.y+b.height/2+offset)};
      const engine=browser.browserType().name();
      const client=engine==='chromium'?await context.newCDPSession(page):page._connection.toImpl(page).delegate._pageProxySession;
      let last=[];
      const touch=async(type,point)=>{
        const points=point?[{...point,id:1}]:[];
        const actual=engine==='webkit'&&type==='touchEnd'&&!points.length?last:points;
        last=points;await client.send('Input.dispatchTouchEvent',{type,touchPoints:actual});
      };
      await touch('touchStart',start);
      for(let i=1;i<=7;i++)await touch('touchMove',{x:start.x,y:Math.round(start.y+i*(end.y-start.y)/7)});
      await touch('touchEnd');if(engine==='chromium')await client.detach();
    }
    // Center-to-center, then normal finger imprecision in both directions.
    await dragCandidate(1,0);assert.deepEqual(await editorOrder(),['对握','正握','面拉'],'second candidate drops onto the first grip center');
    await dragCandidate(0,1);assert.deepEqual(await editorOrder(),['正握','对握','面拉'],'first candidate drops onto the second grip center');
    await dragCandidate(1,0,3);assert.deepEqual(await editorOrder(),['对握','正握','面拉'],'second candidate moves first with a slightly low release');
    await dragCandidate(0,1,-3);assert.deepEqual(await editorOrder(),['正握','对握','面拉'],'first candidate moves second with a slightly high release');
    await dragCandidate(2,1);assert.deepEqual(await editorOrder(),['正握','面拉','对握'],'third candidate drops onto the second grip center');
    await dragCandidate(1,0,-3);assert.deepEqual(await editorOrder(),['面拉','正握','对握'],'second candidate can move first again after reordering');
    await dragCandidate(0,2);assert.deepEqual(await editorOrder(),['正握','对握','面拉'],'first candidate can skip the second and move last');
    await dragCandidate(2,0);assert.deepEqual(await editorOrder(),['面拉','正握','对握'],'last candidate can skip the second and move first');
    assert.deepEqual((await byName(longName)).items,[item],'drag must not save before confirmation');
    assert.equal(await panel().locator('.venue-candidate-order .venue-or:visible').count(),2);
    await tap('保存',panel());await saved(page);
    const reordered=(await byName(longName)).items[0];
    assert.equal(reordered.id,itemId);assert.equal(reordered.candidates[0].equipment_id,'cs');
    assert.deepEqual(reordered.candidates.slice(1),[first,second]);
    assert.deepEqual([reordered.warmup_sets,reordered.work_sets],[2,3]);
    await detailRows().first().tap();assert.deepEqual(await editorOrder(),['面拉','正握','对握']);
    await candidateGrip(0).press('ArrowDown');assert.deepEqual(await editorOrder(),['正握','面拉','对握']);
    await tap('移除候选动作 2',panel());assert.deepEqual(await editorOrder(),['正握','对握']);
    await tap('保存',panel());await saved(page);assert.deepEqual((await byName(longName)).items,[item]);
    // Order-only changes are dirty; discarding them restores the original priority.
    await detailRows().first().tap();await candidateGrip(0).press('ArrowDown');
    assert.deepEqual(await editorOrder(),['对握','正握']);
    await tap('取消',panel());await tap('放弃修改',panel());await saved(page);
    assert.deepEqual((await byName(longName)).items,[item]);
    await detailRows().first().tap();assert.match(await panel().innerText(),/编辑第 1 项/);
    await tap('＋ 添加候选动作',panel());
    await panel().locator('.row[data-equipment-id=e0]').tap();
    for(const name of ['正握','对握']){
      const check=panel().getByRole('checkbox',{name:new RegExp(name)});assert.equal(await check.isDisabled(),true);
    }
    await tap('取消',panel());
    await f('正式组').fill('7');
    await tap('移除候选动作 2',panel());
    await tap('取消',panel());await tap('放弃修改',panel());await saved(page);
    assert.deepEqual((await byName(longName)).items,[item]);
    await detailRows().first().tap();
    await tap('移除候选动作 2',panel());await tap('移除候选动作 1',panel());
    await tap('保存',panel());
    assert.match(await panel().innerText(),/至少保留一个候选动作/);
    assert.deepEqual((await byName(longName)).items,[item]);
    await tap('取消',panel());await tap('放弃修改',panel());await saved(page);
    await detailRows().first().tap();
    await tap('移除候选动作 2',panel());await tap('＋ 添加候选动作',panel());
    await choose('cs',['面拉']);await tap('添加 1 个候选',panel());
    await tap('保存',panel());await saved(page);
    const changed=(await byName(longName)).items[0];assert.equal(changed.id,itemId);
    assert.deepEqual(changed.candidates[0],first);assert.equal(changed.candidates[1].equipment_id,'cs');
    assert(changed.candidates[1].cable_definition_id);
    await tap('＋ 添加训练项',screen());await choose('e1',['正握']);
    const solo=panel().locator('.row[data-equipment-id=""]').filter({hasText:'俯卧撑'});
    const soloArtwork=solo.locator('img.catalog-illustration');
    assert.equal(await soloArtwork.getAttribute('src'),'/hiit-burpee-broad-jump.svg');
    assert(await soloArtwork.evaluate(async img=>{await img.decode();return img.naturalWidth>0;}));
    await solo.tap();
    await tap('添加 2 个候选',panel());await f('正式组').fill('2');await tap('保存',panel());await saved(page);
    let before=(await byName(longName)).items;
    assert.deepEqual(await primary(detailRows().first()),['A 测试器械0','合成 Cable Station']);
    assert.deepEqual(await secondary(detailRows().first()),['正握','面拉']);
    assert.deepEqual(await primary(detailRows().last()),['B '+source.data.equipment[1].name,'俯卧撑']);
    assert(!((await cards(detailRows().last()).last().locator('.venue-candidate-copy > small').allTextContents()).includes('俯卧撑')),'standalone action name must not repeat');
    await sharedCount(detailRows().first(),2,3);await sharedCount(detailRows().last(),0,2);
    await assertPhoto(cards(detailRows().last()).first(),'media/landscape.png');await photoFit();await fit();
    const standalonePhoto=cards(detailRows().last()).last().locator('img.catalog-illustration');
    assert.equal(await standalonePhoto.getAttribute('src'),'/hiit-burpee-broad-jump.svg');
    assert(await standalonePhoto.evaluate(async img=>{await img.decode();return img.naturalWidth>0;}));
    // Missing-image cable and standalone candidates render local assets, never the neighboring machine image.
    for(const fallback of [cards(detailRows().first()).last(),cards(detailRows().last()).last()]){
      const thumb=fallback.locator('.venue-plan-photo, .thumb').first();
      assert.equal(await thumb.count(),1);
      const img=thumb.locator('img');
      if(await img.count()) assert(!String(await img.getAttribute('src')).startsWith('blob:'),'incorrect borrowed image');
      else assert.equal(await thumb.locator('svg').count(),1);
    }
    assert.deepEqual(before[1].candidates.map(c=>c.action_id),['a1','solo']);
    await tap('排序',screen());
    const sorted=()=>panel().locator('.venue-sort-row');
    const ordinals=()=>sorted().locator('.venue-sort-ordinal').allTextContents();
    const identities=()=>sorted().locator('.venue-candidate-copy > small:first-of-type').allTextContents();
    assert.deepEqual(await ordinals(),['01','02']);
    assert.deepEqual(await sorted().locator('.venue-candidate-copy > strong').allTextContents(),['正握','正握']);
    assert.deepEqual(await identities(),['A 测试器械0','B '+source.data.equipment[1].name]);
    assert.deepEqual(await sorted().locator('.venue-sort-more').allTextContents(),['另有 1 个候选','另有 1 个候选']);
    const grips=await sorted().locator('.gym-sort-grip').evaluateAll(nodes=>nodes.map(e=>e.getAttribute('aria-label')));
    assert.match(grips[0],/第 1 项.*正握.*测试器械0/);assert.match(grips[1],/第 2 项.*正握.*测试器械1/);
    await fit();await shot('sort');
    await panel().locator('.gym-sort-grip').first().press('ArrowDown');
    await page.waitForFunction(()=>document.querySelector('dialog[open]')?.ariaBusy==='false');
    assert.deepEqual(await ordinals(),['01','02']);
    assert.deepEqual(await identities(),['B '+source.data.equipment[1].name,'A 测试器械0']);
    const afterGrips=await sorted().locator('.gym-sort-grip').evaluateAll(nodes=>nodes.map(e=>e.getAttribute('aria-label')));
    assert.match(afterGrips[0],/第 1 项.*测试器械1/);assert.match(afterGrips[1],/第 2 项.*测试器械0/);
    await tap('完成',panel());await saved(page);
    assert.deepEqual((await byName(longName)).items,before.toReversed());
    await shot('detail');const beforeList=await read();await goBack();await shot('list');
    const initialGroup=screen().locator('.venue-gym-group[data-gym-id=g]');
    await assertVenueGroupLayout(screen().locator('.venue-gym-group'),{data:beforeList.data,ids:['g',''],width:page.viewportSize().width});
    const initialAvatar=await assertVenueAvatarBytes(page,initialGroup,source.media.get('media/gym-cover.png'));
    await screen().locator('.venue-plan-row').filter({hasText:longName}).tap();
    await assertVenueAvatarReleased(page,initialAvatar);assert.deepEqual(await read(),beforeList,'opening plan list/detail must not write');
    if(process.env.VENUE_PLAN_TOUCH_SHOTS){
      await tap('方案操作',screen());await tap('编辑方案',panel());await f('方案名称').fill('推 · 胸优先');await tap('保存',panel());await saved(page);
      await shot('normal-detail');await detailRows().last().tap();await shot('normal-existing-editor');
      await tap('＋ 添加候选动作',panel());await shot('normal-picker');await tap('取消',panel());await tap('取消',panel());await saved(page);
      await goBack();await shot('normal-list');await screen().locator('.venue-plan-row').filter({hasText:'推 · 胸优先'}).tap();
      await tap('方案操作',screen());await tap('编辑方案',panel());await f('方案名称').fill(longName);await tap('保存',panel());await saved(page);
    }
    // The previous data, old IDs, future fields and original bytes must survive.
    const savedPlan=await exportBackup(page);const {training_plans,...other}=savedPlan.snapshot.data;
    assert.deepEqual(other,source.data);
    for(const [path,blob] of source.media)assert.deepEqual(await savedPlan.snapshot.media.get(path).arrayBuffer(),await blob.arrayBuffer());
    assert.equal(savedPlan.snapshot.manifest.counts.training_plans,2);
    await disconnect(context);
    try{await page.reload();await page.locator('#open-plans:enabled').waitFor();await plans();
      await screen().locator('.venue-plan-row').filter({hasText:longName}).tap();await fit();
      assert.deepEqual((await byName(longName)).items,before.toReversed());
    }finally{await connect(context);}
    fresh=await testDevice(browser,{...options,viewport:{width,height:844}});
    page=await open(fresh);await restored(savedPlan.bytes);await plans();
    await screen().locator('.venue-plan-row').filter({hasText:longName}).tap();
    assert.deepEqual(await drafts(),training_plans);
    await tap('方案操作',screen());await tap('编辑方案',panel());
    await tap('健身房',panel());await tap('未指定健身房',panel());await tap('保存',panel());
    if(await panel().count()&&await btn('确认',panel()).isVisible())await tap('确认',panel());
    await saved(page);
    assert.equal((await byName(longName)).gym_id,null);
    assert.deepEqual((await byName(longName)).items,before.toReversed());
    await tap('＋ 添加训练项',screen());assert.equal(await row().filter({hasText:'测试器械2'}).count(),1);
    await assertCatalogFilterLayout(page,panel().locator('.catalog-filters'),4);await shot('unbound-four-facets');
    await exerciseWorkoutPickerScrollRail(page,panel(),browser.browserType().name());
    await tap('取消',panel());if(await panel().count())await tap('取消',panel());await saved(page);
    await detailRows().first().tap();await tap('删除训练项',panel());
    await tap('取消',panel());await tap('取消',panel());await saved(page);
    assert.deepEqual((await byName(longName)).items,before.toReversed());
    await detailRows().first().tap();await tap('删除训练项',panel());await tap('删除训练项',panel());await saved(page);
    assert.deepEqual((await byName(longName)).items,[before[0]]);
    await tap('方案操作',screen());await tap('删除训练方案',panel());
    await tap('取消',panel());if(await panel().count())await tap('关闭',panel());await saved(page);
    assert(await byName(longName));
    await tap('方案操作',screen());await tap('删除训练方案',panel());await tap('删除训练方案',panel());await saved(page);
    assert.equal(await byName(longName),undefined);assert.equal((await drafts()).length,1);
    const final=await exportBackup(page);
    const {training_plans: remaining,...unchanged}=final.snapshot.data;
    assert.deepEqual(unchanged,source.data);assert.equal(remaining[0].name,'无馆空方案');
    for(const [path,blob] of source.media)assert.deepEqual(await final.snapshot.media.get(path).arrayBuffer(),await blob.arrayBuffer());
    // A different app surface (or an older v8 reader) can unlink/remove a
    // catalog owner without knowing about plans. Exercise actual persisted
    // catalog mutations with the same storage and model APIs, then reopen UI.
    page=p;
    const originalPlans=await drafts();
    async function catalogChange(kind,id){
      await page.evaluate(async({kind,id})=>{
        const {load,edit}=await import('/storage.js');
        const {remove,linkEquipment}=await import('/model.js');
        await edit(await load(),d=>{
          if(kind==='unlink')linkEquipment(d,'g',new Set(['e1','e3','cs']));
          else remove(d,kind,id);
        });
      },{kind,id});
      await page.reload();await page.locator('#open-plans:enabled').waitFor();
      await plans();await screen().locator('.venue-plan-row').filter({hasText:longName}).tap();
      assert.deepEqual(await drafts(),originalPlans,'catalog mutations never cascade to plan data');
    }
    await catalogChange('unlink','e0');
    assert.match(await screen().innerText(),/不再属于本馆|未关联|不属于/);
    await catalogChange('equipment','e0');
    assert.match(await screen().innerText(),/不可用|已删除/);
    assert.equal(await primary(detailRows().last()).then(v=>v[0]),'A 测试器械0','deleted machine name snapshot stays visible');
    assert.equal(await cards(detailRows().last()).first().locator('img[src^="blob:"]').count(),0,'stale candidate must not borrow media');
    await catalogChange('gyms','g');
    assert.match(await screen().innerText(),/已删除|不可用/);
    // Preserved stale candidate remains visible and editable, even after removal.
    await detailRows().last().tap();
    assert.match(await panel().innerText(),/不可用|已删除/);
    await tap('移除候选动作 1',panel());await tap('保存',panel());await saved(page);
    assert.equal((await byName(longName)).items.at(-1).candidates.length,1);
    // Inline management only touches the selected gym group. Inject several
    // interleaved synthetic plans into the same isolated installed library;
    // exercise the actual management controls and durable storage thereafter.
    await page.evaluate(async()=>{
      const {load,edit}=await import('/storage.js');
      await edit(await load(),d=>{
        d.gyms.push({id:'g3',name:'另一场馆',city:'西区'},
          {id:'g4',name:'测试馆',city:'东区',cover_image:'media/sample.png'},
          {id:'g5',name:'合成长场馆名称'.repeat(14),city:'合成长城市名称'.repeat(8)},
          {id:'g6',name:'第六场馆',city:'合成区'});
        d.gym_order={version:1,ids:['g2','g3','g5','g4','g6']};
        d.calendar_color_rules=[
          {id:'a1-rule-wild',pattern:' pUl* ',color:'aqua',future:{untouched:true}},
          {id:'a1-rule-later',pattern:'PULL*',color:'violet',future:'keep'}
        ];
        const make=(id,name,gym_id,gym_name)=>({id,name,gym_id,gym_name,items:[]});
        d.training_plans.push(
          make('mg-a','测试排序 甲','g2','远端馆'),
          make('mg-other-a','另一场馆甲','g3','另一场馆'),
          make('mg-null-a','未指定甲',null,''),
          make('mg-b','排序长名称'.repeat(12),'g2','远端馆'),
          make('mg-other-b','另一场馆乙','g3','另一场馆'),
          {...make('mg-c','测试排序 丙','g2','远端馆'),items:Array.from({length:7},(_,i)=>({
            id:'regular-item-'+i,warmup_sets:0,work_sets:2,candidates:[{id:'regular-candidate-'+i,name:'俯卧撑',use:'',type:'other',
              equipment_id:null,action_id:'solo',cable_definition_id:null}]
          }))},
          {...make('mg-null-b','未指定乙',null,''),items:Array.from({length:14},(_,i)=>({
            id:'trio-item-'+i,warmup_sets:0,work_sets:8,candidates:[{id:'trio-candidate-'+i,name:'俯卧撑',use:'',type:'other',
              equipment_id:null,action_id:'solo',cable_definition_id:null}]
          }))},
          {...make('mg-single','PuLL · 背','g4','测试馆'),calendar_color:'rose',future:{untouched:true}},
          {...make('mg-large','大容量长方案名'.repeat(8),'g5','合成长场馆名称'.repeat(14)),items:Array.from({length:120},(_,i)=>({
            id:'big-item-'+i,warmup_sets:0,work_sets:9999,candidates:[{id:'big-candidate-'+i,name:'俯卧撑',use:'',type:'other',
              equipment_id:null,action_id:'solo',cable_definition_id:null}]
          }))},
          make('mg-six','无封面方案','g6','第六场馆'));
      });
    });
    await page.reload();await page.locator('#open-plans:enabled').waitFor();await traceVenueAvatarURLs(page);await plans();
    const managementRead=await read();const managementBase=structuredClone(managementRead.data);
    let expected=structuredClone(managementBase);
    const group=()=>screen().locator('.venue-gym-group[data-gym-id=g2]');
    const managed=()=>group().locator('.venue-group-manage-row');
    const order=()=>managed().evaluateAll(rows=>rows.map(r=>r.dataset.id));
    const rowGrip=id=>group().locator('.venue-group-manage-row[data-id="'+id+'"] .gym-sort-grip');
    const expectGroupOrder=async ids=>{
      await page.waitForFunction(ids=>JSON.stringify([...document.querySelectorAll('.venue-group-manage-row')].map(r=>r.dataset.id))===JSON.stringify(ids),ids);
      const target=expected.training_plans.filter(p=>p.gym_id==='g2');
      const sorted=ids.map(id=>target.find(p=>p.id===id));let i=0;
      expected.training_plans=expected.training_plans.map(p=>p.gym_id==='g2'?sorted[i++]:p);
      await page.waitForFunction(async ids=>{
        const {load}=await import('/storage.js');
        return JSON.stringify((await load()).data.training_plans.filter(p=>p.gym_id==='g2').map(p=>p.id))===JSON.stringify(ids);
      },ids);
      assert.deepEqual(await data(),expected,'reorder changed a different group or plan content');
    };
    // Normal management entry is a quiet shared list-edit glyph and keeps the exact
    // accessible action name and a group-specific description. Done remains
    // a blue text control. Every target stays at least 44px at all phone widths.
    async function toggleStyle(r,active){
      const button=r.getByRole('button',{name:active?'完成':'管理',exact:true});
      assert.equal(await button.count(),1);
      assert.equal(await button.textContent(),active?'完成':'');
      assert.equal(await button.locator('svg.list-edit-icon[aria-hidden=true]').count(),active?0:1);
      assert.equal(await button.evaluate(e=>getComputedStyle(e).color),active?'rgb(34, 90, 244)':'rgb(101, 108, 121)');
      if(!active)assert.equal(await button.getAttribute('aria-label'),'管理');
      const label=await r.locator('.venue-group-label').innerText();
      const description=await button.evaluate(e=>{
        const id=e.getAttribute('aria-describedby');
        return id&&document.querySelectorAll('[id="'+CSS.escape(id)+'"]').length===1
          ? document.getElementById(id)?.innerText : null;
      });
      assert.equal(description,label,'group control must reference its own unique location label');
      const b=await button.boundingBox();
      assert(b&&b.width>=44&&b.height>=44&&b.x>=0&&b.x+b.width<=page.viewportSize().width+1,
        'group management target must be at least 44px and fit the phone');
    }
    const allGroups=screen().locator('.venue-gym-group');
    const expectedGroupIds=['g2','g3','g5','g4','g6','g',''];
    const togglePrior=page.viewportSize();
    const groupShots=async(mode,w,h=844)=>{
      if(process.env.VENUE_GROUP_SHOTS){
        await page.locator('#content').evaluate(n=>n.scrollTop=0);
        await page.screenshot({path:process.env.VENUE_GROUP_SHOTS+'/'+browser.browserType().name()+'-'+mode+'-'+w+(h===568?'-short':'')+'.png'});
        if(mode==='normal'&&h===844){
          await screen().locator('.venue-gym-group[data-gym-id=g5]').scrollIntoViewIfNeeded();
          await page.screenshot({path:process.env.VENUE_GROUP_SHOTS+'/'+browser.browserType().name()+'-stress-'+w+'.png'});
          await page.locator('#content').evaluate(n=>n.scrollTop=0);
        }
      }
    };
    const directorySizes=[[320,568],[320,844],[390,844],[430,844],[440,956]];
    // The short pair and unbound trio fit side by side. The trio with a
    // long name and all singletons must still receive full-width rows.
    const directoryLayout=width=>({data:expected,ids:expectedGroupIds,width,across:width>=400?['g3','']:[]});
    for(const [w,h] of directorySizes){
      await page.setViewportSize({width:w,height:h});
      await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      await assertVenueGroupLayout(allGroups,directoryLayout(w));
      for(const r of await allGroups.all())await toggleStyle(r,false);
      await groupShots('normal',w,h);
    }
    const matchingRow=()=>screen().locator('.venue-plan-row[data-id=mg-single]');
    const unrelatedRow=()=>screen().locator('.venue-plan-row[data-id=mg-six]');
    await assertVenueRuleMark(matchingRow(),'aqua'); // case, whitespace, wildcard, earlier matching rule
    await assertVenueRuleMark(unrelatedRow(),'blue'); // unmatched default, no manual plan setting
    await page.setViewportSize(togglePrior);
    const cover=await assertVenueAvatarBytes(page,group(),source.media.get('media/gym-cover.png'));
    await assertVenueAvatarBytes(page,screen().locator('.venue-gym-group[data-gym-id=g4]'),source.media.get('media/sample.png'));
    await page.locator('#open-library:enabled').tap();await page.locator('#library-view').waitFor({state:'visible'});
    await assertVenueAvatarReleased(page,cover);await plans();
    const nextCover=await assertVenueAvatarBytes(page,group(),source.media.get('media/gym-cover.png'));assert.notEqual(nextCover,cover);
    assert.deepEqual(await read(),managementRead,'group render/resize/tab return must not create a revision');
    await shot('group-normal');
    // Track the actual connected nodes (including neutral avatars) through
    // edit-mode transitions. Matching URL strings alone cannot prove that
    // an image was never detached and forced to decode again.
    async function toggleKeepingAvatars(name,scope) {
      await page.waitForFunction(()=>[...document.querySelectorAll('#plans-view .venue-group-avatar img')]
        .every(n=>n.complete&&n.naturalWidth>0));
      await page.evaluate(()=>{
        const root=document.querySelector('#plans-view');
        const nodes=[...root.querySelectorAll('.venue-group-avatar > *')];
        const urls=nodes.map(n=>n.getAttribute('src'));
        const trace=window.__venueAvatarURLTrace;
        const baseline=trace.revoked.length;
        const touched=[];
        const inspect=records=>{
          for(const r of records) {
            if(r.type==='attributes'&&nodes.includes(r.target))touched.push('src');
            if(r.type==='childList'&&[...r.removedNodes].some(old=>nodes.some(n=>old.contains(n))))touched.push('detach');
          }
        };
        const observer=new MutationObserver(inspect);
        observer.observe(root,{subtree:true,childList:true,attributes:true,attributeFilter:['src']});
        window.__venueStableAvatars=()=>{
          inspect(observer.takeRecords());observer.disconnect();
          const after=[...root.querySelectorAll('.venue-group-avatar > *')];
          return {same:after.length===nodes.length&&after.every((n,i)=>n===nodes[i]&&n.isConnected&&
            n.getAttribute('src')===urls[i]&&(n.tagName!=='IMG'||(n.complete&&n.naturalWidth>0&&trace.blobs.has(urls[i])))),
            touched,revoked:trace.revoked.slice(baseline).filter(u=>urls.includes(u))};
        };
      });
      await tap(name,scope);
      const result=await page.evaluate(()=>{const result=window.__venueStableAvatars();delete window.__venueStableAvatars;return result;});
      assert.deepEqual(result,{same:true,touched:[],revoked:[]},'management must keep every avatar connected and decoded');
    }
    await toggleKeepingAvatars('管理',group());
    assert.equal(await group().locator('.venue-group-avatar img').getAttribute('src'),nextCover);
    assert.deepEqual(await read(),managementRead,'entering management must not write');
    assert.deepEqual(await order(),['mg-a','mg-b','mg-c']);
    assert.equal(await screen().locator('.venue-group-manage-row').count(),3);
    assert.equal(await group().locator('.venue-plan-row').count(),0);
    assert.equal(await screen().locator('.venue-plan-row').count(),expected.training_plans.length-3);
    for(const [w,h] of directorySizes){
      const prior=page.viewportSize();await page.setViewportSize({width:w,height:h});await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));await group().scrollIntoViewIfNeeded();
      await toggleStyle(group(),true);
      await assertVenueGroupLayout(allGroups,{...directoryLayout(w),managing:'g2'});
      await groupShots('management',w,h);
      await toggleStyle(screen().locator('.venue-gym-group[data-gym-id=g3]'),false);
      for(const r of await managed().all()){
        const del=await r.locator('.venue-group-delete').boundingBox(),grip=await r.locator('.gym-sort-grip').boundingBox();
        assert(del&&grip&&del.width>=40&&grip.width>=40&&del.x<grip.x&&grip.x+grip.width<=w+1,'management controls overlap or clip at '+w);
      }
      await page.setViewportSize(prior);
    }
    await fit();await shot('group-managing');
    await rowGrip('mg-a').press('ArrowDown');await expectGroupOrder(['mg-b','mg-a','mg-c']);
    // Actual touch input moves a row within the active group only. Chromium
    // exposes CDP and pinned Playwright WebKit exposes WPE page-proxy input
    // (see the existing day-order-flow/plan-flow trusted-touch fixtures).
    async function dragGroup(from,to,after=false){
      await group().scrollIntoViewIfNeeded();
      const a=await rowGrip(from).boundingBox(), b=await rowGrip(to).boundingBox();
      const start={x:Math.round(a.x+a.width/2),y:Math.round(a.y+a.height/2)};
      const end={x:start.x,y:Math.round(b.y+b.height/2+(after?5:-5))};
      const engine=browser.browserType().name();
      const client=engine==='chromium'?await context.newCDPSession(page):page._connection.toImpl(page).delegate._pageProxySession;
      let last=[];
      async function touch(type,point){
        const points=point?[{...point,id:1}]:[];
        const actual=engine==='webkit'&&type==='touchEnd'&&!points.length?last:points;
        last=points;await client.send('Input.dispatchTouchEvent',{type,touchPoints:actual});
      }
      await touch('touchStart',start);for(let i=1;i<=7;i++)await touch('touchMove',{x:start.x,y:Math.round(start.y+i*(end.y-start.y)/7)});await touch('touchEnd');
      if(engine==='chromium')await client.detach();
    }
    await dragGroup('mg-c','mg-b');await expectGroupOrder(['mg-c','mg-b','mg-a']);
    const deleteA=()=>group().locator('.venue-group-manage-row[data-id=mg-a] .venue-group-delete');
    await deleteA().tap();assert.match(await panel().innerText(),/测试排序 甲/);await tap('取消',panel());await saved(page);
    assert.deepEqual(await data(),expected);assert.deepEqual(await order(),['mg-c','mg-b','mg-a']);
    await deleteA().tap();await tap('删除方案',panel());await saved(page);
    await assertVenueAvatarReleased(page,nextCover);
    await assertVenueAvatarBytes(page,group(),source.media.get('media/gym-cover.png'));
    expected.training_plans=expected.training_plans.filter(p=>p.id!=='mg-a');
    assert.deepEqual(await data(),expected);assert.deepEqual(await order(),['mg-c','mg-b']);
    // First genuine press after touch drag must work even when it exits the
    // managing group's lifetime, opens another group, or leaves the Plan tab.
    // No retries: the first touch is the actual user gesture under test.
    await dragGroup('mg-b','mg-c');await expectGroupOrder(['mg-b','mg-c']);
    await toggleKeepingAvatars('完成',group());assert.equal(await managed().count(),0);
    await toggleStyle(group(),false);
    assert.deepEqual(await group().locator('.venue-plan-row strong').allTextContents(),['排序长名称'.repeat(12),'测试排序 丙']);
    await tap('管理',group());await dragGroup('mg-c','mg-b');await expectGroupOrder(['mg-c','mg-b']);
    const otherGroup=screen().locator('.venue-gym-group[data-gym-id=g3]');
    await toggleKeepingAvatars('管理',otherGroup);
    assert.equal(await managed().count(),0);assert.equal(await otherGroup.locator('.venue-group-manage-row').count(),2);
    await toggleKeepingAvatars('完成',otherGroup);await tap('管理',group());
    await dragGroup('mg-b','mg-c');await expectGroupOrder(['mg-b','mg-c']);
    await page.locator('#open-library:enabled').tap();await page.locator('#library-view').waitFor({state:'visible'});
    await plans();
    assert.equal(await screen().locator('.venue-group-manage-row').count(),0);
    await tap('管理',group());assert.equal(await managed().count(),2);
    await rowGrip('mg-b').press('ArrowDown');await expectGroupOrder(['mg-c','mg-b']);
    await tap('完成',group());
    // An unbound group also supports isolated management, not just named gyms.
    const unbound=screen().locator('.venue-gym-group[data-gym-id=""]');
    await toggleKeepingAvatars('管理',unbound);
    const nullRows=unbound.locator('.venue-group-manage-row');
    assert.equal(await nullRows.count(),3);assert.equal(await group().locator('.venue-group-manage-row').count(),0);
    await unbound.locator('.venue-group-manage-row[data-id=mg-null-b] .gym-sort-grip').press('ArrowUp');
    const nullOrder=expected.training_plans.filter(p=>p.gym_id===null);
    [nullOrder[1],nullOrder[2]]=[nullOrder[2],nullOrder[1]];
    let nullIndex=0;expected.training_plans=expected.training_plans.map(p=>p.gym_id===null?nullOrder[nullIndex++]:p);
    await page.waitForFunction(ids=>JSON.stringify([...document.querySelectorAll('.venue-group-manage-row')].map(r=>r.dataset.id))===JSON.stringify(ids),nullOrder.map(p=>p.id));
    await page.waitForFunction(()=>document.querySelector('.venue-group-management').getAttribute('aria-busy')==='false');
    assert.deepEqual(await data(),expected);
    await toggleKeepingAvatars('完成',unbound);
    // The real Training → Settings → calendar rule editor is the only write path here.
    // Changes are immediately projected by name, never persisted on plans.
    // The injected unknown calendar_color field is intentionally ignored as
    // a manual override and, like other future fields, remains byte-for-byte.
    const openRules=async()=>{
      const before=await read();
      await openSettings(page);await tap('日历颜色规则');
      return before.revision;
    };
    const returnFromRules=async(revision,color)=>{
      await page.waitForFunction(async revision=>(await (await import('/storage.js')).load()).revision===revision+1,revision);
      await tap('关闭',panel());await plans();
      await matchingRow().waitFor();await assertVenueRuleMark(matchingRow(),color);await assertVenueRuleMark(unrelatedRow(),'blue');
      const now=await read();assert.equal(now.revision,revision+1,'rule view must not create extra revision');
      assert.deepEqual(now.data,expected,'calendar rule edit changed plan or other existing data');
    };
    let ruleRevision=await openRules();
    const later=page.locator('.calendar-rule-list li[data-id=a1-rule-later]');
    await later.locator('.gym-sort-grip').tap();await tap('向上移',panel());
    await page.locator('.calendar-rule-list li:first-child[data-id=a1-rule-later]').waitFor();
    expected.calendar_color_rules.reverse();
    await returnFromRules(ruleRevision,'violet');
    ruleRevision=await openRules();
    await later.locator('.calendar-rule-open').tap();await tap('杏橙',panel());await tap('保存',panel());
    await page.getByRole('dialog',{name:'编辑规则',exact:true}).waitFor({state:'detached'});
    expected.calendar_color_rules[0].color='orange';
    await returnFromRules(ruleRevision,'orange');
    ruleRevision=await openRules();
    await later.locator('.calendar-rule-open').tap();await tap('删除规则',panel());await tap('删除规则',panel());
    await later.waitFor({state:'detached'});
    expected.calendar_color_rules=expected.calendar_color_rules.filter(r=>r.id!=='a1-rule-later');
    await returnFromRules(ruleRevision,'aqua');
    const groupBackup=await exportBackup(page);
    assert.deepEqual(groupBackup.snapshot.data,expected);
    assert.deepEqual(await groupBackup.snapshot.media.get('media/sample.png').arrayBuffer(),await source.media.get('media/sample.png').arrayBuffer());
    assert.deepEqual(await groupBackup.snapshot.media.get('media/gym-cover.png').arrayBuffer(),await source.media.get('media/gym-cover.png').arrayBuffer());
    await disconnect(context);
    try{await page.reload();await page.locator('#open-plans:enabled').waitFor();await plans();
      assert.equal(await group().locator('.venue-plan-row').count(),2);assert.deepEqual(await data(),expected);
      await assertVenueRuleMark(matchingRow(),'aqua');await assertVenueRuleMark(unrelatedRow(),'blue');
    }finally{await connect(context);}
    console.log('Venue plans: scoped and standalone candidates, shared sets, draft cancellation, reorder, deletion, offline and ZIP restore',width);
  }finally{await fresh?.close();await context.close();}
}
