import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fixture } from './fixture.js';
import { pack } from '../app/archive.js';
import { createWorkout } from '../app/workout-model.js';
import { testDevice } from './test-device.js';

export async function gymMomentsFlow({ browser, options, open, openBackup, pick, saved, exportBackup, disconnect, connect }) {
  const ctx=await testDevice(browser,{...options,viewport:{width:390,height:844}});
  try {
    const p=await open(ctx), engine=browser.browserType().name();
    const seed=fixture(8);
    const longGym={id:'long',name:'合成场馆 · '+ '很长的健身房名称'.repeat(6),
      city:'合成城市 · '+'很长的地点名称'.repeat(6),notes:'合成备注\n'+'较长的场馆备注'.repeat(8),cover_image:'media/sample.png'};
    seed.data.gyms.push({id:'b',name:'测试馆',city:'南区'},{id:'empty',name:'空馆'},longGym);
    (seed.data.workouts ??= []).push({...createWorkout(new Date('2028-01-06T12:00:00Z')),
      id:'synthetic-gym-history',date:'2028-01-06',gym_id:'g',gym_name:'测试馆'});
    const bits=await p.evaluate(()=>{
      const c=document.createElement('canvas');c.width=240;c.height=160;
      const x=c.getContext('2d');x.fillStyle='#284c77';x.fillRect(0,0,240,160);
      x.fillStyle='#ecd6a2';x.fillRect(18,25,80,100);
      const images=[c.toDataURL('image/png').split(',')[1],c.toDataURL('image/jpeg').split(',')[1]];
      c.width=128;c.height=72;x.fillStyle='#284c77';x.fillRect(0,0,128,72);x.fillStyle='#ecd6a2';x.fillRect(10,12,42,45);
      const video=c.toDataURL('image/jpeg').split(',')[1];
      c.width=60;c.height=320;x.fillStyle='#284c77';x.fillRect(0,0,60,320);
      x.fillStyle='#ecd6a2';x.fillRect(9,30,40,180);
      return [...images,video,c.toDataURL('image/png').split(',')[1],c.toDataURL('image/jpeg').split(',')[1]];
    });
    const photo=new Blob([Buffer.from(bits[0],'base64')],{type:'image/png'});
    const thumb=new Blob([Buffer.from(bits[1],'base64')],{type:'image/jpeg'});
    const videoThumb=new Blob([Buffer.from(bits[2],'base64')],{type:'image/jpeg'});
    const portrait=new Blob([Buffer.from(bits[3],'base64')],{type:'image/png'});
    const portraitThumb=new Blob([Buffer.from(bits[4],'base64')],{type:'image/jpeg'});
    const ext=engine==='chromium'?'webm':'mp4';
    const moving=new Blob([await readFile(new URL('./synthetic-story-motion.'+ext,import.meta.url))],{type:'video/'+ext});
    let n=0;
    const item=(video,tall=false)=>{
      const key='moment-'+(++n),path='moments/'+key+'.'+(video?ext:'png'),preview='moments/'+key+'-preview.jpg';
      seed.media.set(path,video?moving:tall?portrait:photo);seed.media.set(preview,video?videoThumb:tall?portraitThumb:thumb);
      return {path,thumb:preview,width:video?128:tall?60:240,height:video?72:tall?320:160};
    };
    const group=(id,gym_id,date,gym_name,items,city='')=>({id,gym_id,date,gym_name,city,items});
    // Same displayed name with different stable IDs (including a deleted venue),
    // historical gym name, unplaced group and two media in one group.
    const historyName='历史馆名 · '+'很长的健身房名称'.repeat(5);
    const historyCity='历史地点 · '+'很长的地点名称'.repeat(6);
    seed.data.moments=[
      group('a-old','g','2028-01-03',historyName,[item(false,true)],historyCity),
      group('other','b','2028-01-04','测试馆',[item(false)]),
      group('deleted','deleted','2028-01-09','测试馆',[item(false)],'北区'),
      group('unplaced',null,'2028-01-05','',[item(false)]),
      group('a-new','g','2028-01-07','测试馆',[item(false),item(true)],'北区'),
    ];
    await openBackup(p);await pick(p,Buffer.from(await (await pack(seed)).arrayBuffer()));
    const btn=(name,root=p)=>root.getByRole('button',{name,exact:true}).last();
    await btn('确认导入').tap();await saved(p);
    await p.addInitScript(()=>{
      const Native=Blob;window.__startupBlobCreations=[];
      window.Blob=new Proxy(Native,{construct(target,args,receiver){
        const blob=Reflect.construct(target,args,receiver);
        window.__startupBlobCreations.push([blob.type,blob.size]);return blob;
      }});
    });
    await disconnect(ctx);await p.reload();
    await p.waitForFunction(()=>document.body.dataset.offline==='ready');
    await p.locator('#records-view .workout-calendar').waitFor();
    await p.locator('#backup:enabled').waitFor({state:'attached'});
    const copied=await p.evaluate(()=>window.__startupBlobCreations);
    for(const asset of [photo,moving])assert(!copied.some(([type,size])=>type===asset.type&&size===asset.size),
      'launch validates actual stored bytes without eagerly copying full-size Moment originals');
    const state=()=>p.evaluate(async()=>{const s=await (await import('/storage.js')).load();
      return {revision:s.revision,data:s.data,media:await Promise.all([...s.media].map(async([path,b])=>[path,b.size,b.type,Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await b.arrayBuffer())))]))};});
    const before=await state();
    await p.evaluate(()=>{window.__startupBlobCreations=[];});
    // Observe actual object URL ownership in this document, never persistent data.
    await p.evaluate(()=>{
      const make=URL.createObjectURL,drop=URL.revokeObjectURL;
      window.momentURLTrace={active:new Map(),payloads:new Map(),created:[],revoked:[]};
      URL.createObjectURL=function(blob){const url=make.call(URL,blob),record={url,type:blob.type,size:blob.size};window.momentURLTrace.active.set(url,record);window.momentURLTrace.payloads.set(url,blob);window.momentURLTrace.created.push(record);return url;};
      URL.revokeObjectURL=function(url){window.momentURLTrace.active.delete(url);window.momentURLTrace.payloads.delete(url);window.momentURLTrace.revoked.push(url);return drop.call(URL,url);};
    });
    const initialCreated=await p.evaluate(()=>window.momentURLTrace.created.length);
    await btn('历程').tap();
    // This document restarted offline. Both decorative assets must be
    // available even if this device has never shown the empty album.
    await p.evaluate(()=>Promise.all(['journey-cover.svg','journey-prints.svg'].map(src=>{
      const image=new Image();image.src=src;return image.decode();
    })));
    assert.equal(await p.locator('.moment-album').count(),0);
    assert.equal(await p.evaluate(()=>window.momentURLTrace.created.length),initialCreated,'statistics must not create moment media URLs');
    await btn('瞬间').tap();
    const global=p.locator('.journey-body .moment-album');
    await global.locator('.moment-entry').first().waitFor();
    assert.equal(await global.locator('.moment-entry').count(),5);
    let globalURLs=await global.locator('.moment-tile img').evaluateAll(ns=>ns.map(n=>n.getAttribute('src')));
    assert.equal(globalURLs.length,6);
    const active=urls=>p.evaluate(us=>us.every(u=>window.momentURLTrace.active.has(u)),urls);
    const released=async urls=>{
      await p.waitForFunction(us=>us.every(u=>!window.momentURLTrace.active.has(u)),urls);
      assert(await p.evaluate(us=>us.every(u=>window.momentURLTrace.revoked.filter(v=>v===u).length===1),urls),'each view releases its own URL exactly once');
    };
    assert(await active(globalURLs));
    const firstURLs=globalURLs;
    const content=p.locator('#content');
    const albumScroll=await content.evaluate(n=>{n.scrollTop=180;return n.scrollTop;});
    assert(albumScroll>0);
    // Segment buttons are at the page top; keyboard activation preserves the
    // pre-switch scroll rather than Playwright's automatic scroll-to-tap.
    await btn('统计').evaluate(e=>e.focus({preventScroll:true}));await p.keyboard.press('Enter');assert.equal(await global.count(),0);await released(firstURLs);
    assert.equal(await content.evaluate(n=>n.scrollTop),0);
    const createdAfterStats=await p.evaluate(()=>window.momentURLTrace.created.length);
    await btn('时长').tap();await btn('天数').tap();
    assert.equal(await p.evaluate(()=>window.momentURLTrace.created.length),createdAfterStats);
    await btn('瞬间').tap();
    assert.equal(await content.evaluate(n=>n.scrollTop),albumScroll,'moments subview scroll independently restored');
    globalURLs=await global.locator('.moment-tile img').evaluateAll(ns=>ns.map(n=>n.getAttribute('src')));
    assert.equal(globalURLs.length,6);assert(await active(globalURLs));
    assert(globalURLs.every(u=>!firstURLs.includes(u)),'new moment tab owns new URLs, old released once');
    // Compare the actual rendered styling rather than assuming that two
    // call sites of momentTimeline necessarily have the same CSS/markup.
    const visual=album=>album.locator('.moment-entry').filter({has:p.locator('time[datetime="2028-01-07"]')}).evaluate(entry=>{
      const q=s=>entry.querySelector(s), props=(s,keys)=>{
        const node=q(s);if(!node)return null;
        const css=getComputedStyle(node);return keys.map(k=>css[k]);
      };
      return {date:q('time').textContent,day:q('time strong')?.textContent,
        dateStyle:props('time',['fontSize','fontWeight','borderInlineEndWidth','fontVariantNumeric']),
        dayStyle:props('time strong',['fontSize','fontWeight','color']),
        title:props('.moment-place h3',['fontSize','fontWeight','color','lineHeight']),
        city:props('.moment-city',['fontSize','fontWeight','color']),
        collage:props('.moment-collage',['borderRadius','gap']),band:props('.moment-grid',['gap']),
        tile:props('.moment-tile',['borderRadius','backgroundColor']),
        play:props('.moment-play',['width','height','backgroundImage']),
        ratios:[...entry.querySelectorAll('.moment-tile')].map(n=>n.style.getPropertyValue('--media-ratio'))};
    });
    const sharedVisual=await visual(global);
    assert.equal(sharedVisual.day,'07');
    await btn('健身房').tap();
    const detail=p.locator('dialog.gym-detail[open]'), gallery=detail.locator('.gym-moments');
    const openGym=async(id,count)=>{
      await p.locator('.gym-row[data-gym-id="'+id+'"]').tap();
      await btn('瞬间 · '+count,detail).waitFor();
    };
    const galleryUrls=()=>gallery.locator('.moment-tile img').evaluateAll(ns=>ns.map(n=>n.getAttribute('src')));
    const dates=()=>gallery.locator('.moment-entry time').evaluateAll(ns=>ns.map(n=>n.dateTime));
    const noEditors=async()=>{
      assert.equal(await gallery.locator('.moment-add,.moment-tool,[aria-label="编辑这个瞬间"]').count(),0);
      assert.equal(await gallery.getByRole('button',{name:'添加瞬间',exact:true}).count(),0);
      assert.equal(await gallery.locator('input[type=file],form').count(),0);
    };
    const openedAt=await p.evaluate(()=>window.momentURLTrace.created.length);
    await openGym('g',2);
    assert.equal(await detail.locator('.moment-tile,.moment-album').count(),0);
    assert.equal(await p.evaluate(index=>window.momentURLTrace.created.slice(index).filter(r=>r.type==='image/jpeg').length,openedAt),0,'detail creates no Moment preview URLs');
    // Verify the actual adjacent menu rows, not a detached mock. Their
    // shared boundary is one CSS pixel (history bottom only); both outer
    // borders remain one pixel with the same color and no intervening gap.
    const checkDetailDivider=async(id,historyCount,momentCount,covered)=>{
      for(const width of [320,390,430]){
        await p.setViewportSize({width,height:720});
        await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
        const geometry=await detail.evaluate(d=>{
          const h=d.querySelector('.gym-history-entry'),m=d.querySelector('.gym-moments-entry'),plans=d.querySelector('.gym-plans-entry'),e=d.querySelector('.gym-detail-heading');
          const r=n=>n.getBoundingClientRect(),a=r(h),b=r(m),c=r(h.querySelector('.arrow')),z=r(m.querySelector('.arrow')),
            ht=r(h.querySelector('span')),mt=r(m.querySelector('span')),hs=getComputedStyle(h),ms=getComputedStyle(m);
          const row=(n,s)=>({top:parseFloat(s.borderBlockStartWidth),bottom:parseFloat(s.borderBlockEndWidth),
            topColor:s.borderBlockStartColor,bottomColor:s.borderBlockEndColor,topStyle:s.borderBlockStartStyle,bottomStyle:s.borderBlockEndStyle,
            minHeight:parseFloat(s.minHeight),text:n.textContent.trim(),paddingStart:parseFloat(s.paddingInlineStart),paddingEnd:parseFloat(s.paddingInlineEnd)});
          return {history:row(h,hs),moments:row(m,ms),plans:row(plans,getComputedStyle(plans)),adjacent:h.nextElementSibling===plans&&plans.nextElementSibling===m&&m.nextElementSibling===e,
            gap:Math.max(Math.abs(r(plans).top-a.bottom),Math.abs(b.top-r(plans).bottom)),heights:[a.height,b.height],rail:[a.left,b.left,ht.left,mt.left],
            widths:[a.width,b.width],arrowRail:[c.left,z.left],arrowCenters:[(c.top+c.bottom-a.top-a.bottom)/2,(z.top+z.bottom-b.top-b.bottom)/2],
            textCenters:[(ht.top+ht.bottom-a.top-a.bottom)/2,(mt.top+mt.bottom-b.top-b.bottom)/2],
            fits:d.scrollWidth<=d.clientWidth+1,cover:!!d.querySelector('.gym-cover img'),notes:!!d.querySelector('.gym-note-text')};
        });
        if(process.env.GYM_MOMENT_SCREENSHOTS){
          await detail.locator('.gym-history-entry').scrollIntoViewIfNeeded();
          await detail.locator('.gym-moments-entry').scrollIntoViewIfNeeded();
          await detail.screenshot({path:process.env.GYM_MOMENT_SCREENSHOTS+'/'+engine+'-divider-'+id+'-'+width+'.png'});
        }
        assert.deepEqual([geometry.history.top,geometry.history.bottom,geometry.plans.top,geometry.plans.bottom,geometry.moments.top,geometry.moments.bottom],[1,1,0,1,0,1],
          'single divider thickness '+id+' '+width+': '+JSON.stringify(geometry));
        assert.equal(geometry.history.topColor,geometry.history.bottomColor);
        assert.equal(geometry.history.bottomColor,geometry.moments.bottomColor);
        assert.deepEqual([geometry.history.topStyle,geometry.history.bottomStyle,geometry.moments.bottomStyle],['solid','solid','solid']);
        assert.deepEqual([geometry.history.text,geometry.moments.text],['训练历史 · '+historyCount,'瞬间 · '+momentCount]);
        assert.deepEqual([geometry.history.minHeight,geometry.moments.minHeight],[52,52]);
        assert.deepEqual(geometry.heights,[52,52]);
        assert.deepEqual([geometry.history.paddingStart,geometry.history.paddingEnd,geometry.moments.paddingStart,geometry.moments.paddingEnd],[0,0,0,0]);
        assert(geometry.adjacent&&Math.abs(geometry.gap)<1&&Math.max(...geometry.rail)-Math.min(...geometry.rail)<1&&
          Math.abs(geometry.widths[0]-geometry.widths[1])<1&&Math.abs(geometry.arrowRail[0]-geometry.arrowRail[1])<1&&
          geometry.arrowCenters.every(y=>Math.abs(y)<2)&&geometry.textCenters.every(y=>Math.abs(y)<2)&&geometry.fits,
          'same aligned row geometry and exact position: '+JSON.stringify(geometry));
        assert.equal(geometry.cover,covered);assert.equal(geometry.notes,covered);
      }
      await p.setViewportSize({width:390,height:720});
      console.log('Gym detail single-divider geometry 320/390/430',engine,id);
    };
    await checkDetailDivider('g',1,2,false);
    const entry=btn('瞬间 · 2',detail);
    await entry.scrollIntoViewIfNeeded();
    const scroll=await detail.evaluate(d=>d.scrollTop);
    if(process.env.GYM_MOMENT_SCREENSHOTS)await detail.screenshot({path:process.env.GYM_MOMENT_SCREENSHOTS+'/'+engine+'-detail.png'});
    await entry.tap();await gallery.waitFor();await noEditors();
    assert.deepEqual(await dates(),['2028-01-07','2028-01-03']);
    assert.equal(await gallery.locator('.moment-tile').count(),3,'N counts groups, not files');
    assert.equal(await gallery.getByText(historyName,{exact:true}).count(),1,'preserve historical venue snapshot');
    let scoped=await galleryUrls();
    assert.equal(scoped.length,3);assert(scoped.every(u=>!globalURLs.includes(u)));assert(await active(scoped));assert(await active(globalURLs));
    assert.deepEqual(await visual(gallery),sharedVisual,'gym and Journey must render the same date, title, collage and play styles');
    for(const width of [320,390,430,440]){
      await p.setViewportSize({width,height:844});
      await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      assert(await gallery.evaluate(n=>n.scrollWidth<=n.clientWidth+1&&[...n.querySelectorAll('.moment-tile')].every(x=>{const a=x.getBoundingClientRect(),b=n.getBoundingClientRect();return a.width>0&&a.left>=b.left-1&&a.right<=b.right+1})));
      const pair=await gallery.locator('.moment-n2 .moment-tile').evaluateAll(ns=>ns.map(n=>n.getBoundingClientRect().toJSON()));
      assert(pair.length===2&&Math.abs(pair[0].top-pair[1].top)<1&&Math.abs(pair[0].bottom-pair[1].bottom)<1,'same shared collage geometry');
      const layouts=await gallery.locator('.moment-entry').evaluateAll(entries=>entries.map(e=>{
        const box=n=>n.getBoundingClientRect(), r=box(e),date=box(e.querySelector('time')),name=box(e.querySelector('.moment-place h3')),
          city=box(e.querySelector('.moment-city')),collage=box(e.querySelector('.moment-collage'));
        return {columns:getComputedStyle(e).gridTemplateColumns.split(' ').length,
          fullWidth:Math.abs(r.right-name.right)<1&&Math.abs(r.left-collage.left)<1&&Math.abs(r.width-collage.width)<1,
          noOverlap:date.right<name.left&&Math.max(date.bottom,name.bottom,city.bottom)<=collage.top,
          date:e.querySelector('time').textContent,datetime:e.querySelector('time').dateTime};
      }));
      assert(layouts.every(r=>r.columns===2&&r.fullWidth&&r.noOverlap&&r.date===r.datetime.replaceAll('-','.')),
        'read-only headers omit the edit track; text and collage fit at '+width+': '+JSON.stringify(layouts));
      const tall=await gallery.locator('.moment-slim .moment-tile').boundingBox();
      assert(tall&&tall.height>844*.46&&tall.height<=844*.78+1&&Math.abs(tall.width/tall.height-60/320)<.005,
        'gym uses the same centered uncropped tall-print cap as Journey');
      if(process.env.GYM_MOMENT_SCREENSHOTS)await detail.screenshot({path:process.env.GYM_MOMENT_SCREENSHOTS+'/'+engine+'-timeline-'+width+'.png'});
    }
    await gallery.locator('.moment-entry').first().getByRole('button',{name:'查看照片 1',exact:true}).tap();
    const viewer=p.locator('.moment-viewer[open]');await viewer.waitFor();
    let photoURL=await viewer.locator('.moment-photo').getAttribute('src');assert(await active([photoURL]));
    const assertSourceBytes=async(url,asset)=>assert.deepEqual(
      Buffer.from(await p.evaluate(async src=>Array.from(new Uint8Array(await window.momentURLTrace.payloads.get(src).arrayBuffer())),url)),
      Buffer.from(await asset.arrayBuffer()));
    await p.waitForFunction(()=>{const img=document.querySelector('.moment-photo');return img?.complete&&img.naturalWidth>0;});
    await assertSourceBytes(photoURL,photo);
    await viewer.locator('.moment-next').tap();
    const video=viewer.locator('video');
    await video.waitFor();
    await p.waitForFunction(()=>{const v=document.querySelector('.moment-video');return v&&!v.paused&&v.currentTime>=.6},{},{timeout:10000});
    const videoURLs=[await video.getAttribute('src'),await video.getAttribute('poster')];
    await assertSourceBytes(videoURLs[0],moving);
    assert(await p.evaluate(([type,size])=>window.__startupBlobCreations.some(([mime,n])=>mime===type&&n===size),[moving.type,moving.size]),
      'first Story video creates the actual native Blob only when needed');
    await released([photoURL]);assert(await active(videoURLs));
    await btn('关闭',viewer).tap();await viewer.waitFor({state:'detached'});await released(videoURLs);
    assert(await active(scoped));assert(await active(globalURLs));await noEditors();
    const copies=await p.evaluate(([type,size])=>window.__startupBlobCreations.filter(([mime,n])=>mime===type&&n===size).length,[moving.type,moving.size]);
    await gallery.locator('.moment-entry').first().getByRole('button',{name:'查看视频 2',exact:true}).tap();
    await viewer.waitFor();await assertSourceBytes(await viewer.locator('.moment-video').getAttribute('src'),moving);
    assert.equal(await p.evaluate(([type,size])=>window.__startupBlobCreations.filter(([mime,n])=>mime===type&&n===size).length,[moving.type,moving.size]),copies,
      'reopening the same original does not create another native Blob copy');
    await btn('关闭',viewer).tap();await viewer.waitFor({state:'detached'});
    // Return via the existing same-sheet replacement, preserving actual focus/scroll.
    await p.setViewportSize({width:390,height:720});await btn('返回',detail).tap();await entry.waitFor();await released(scoped);
    assert(await entry.evaluate(n=>document.activeElement===n));
    assert(Math.abs(await detail.evaluate(d=>d.scrollTop)-scroll)<=4);
    assert(await active(globalURLs));
    // Repeated entry and Escape release only this view.
    await entry.tap();await gallery.waitFor();scoped=await galleryUrls();assert(await active(scoped));
    await p.keyboard.press('Escape');await entry.waitFor();await released(scoped);assert(await active(globalURLs));
    // Existing equipment management and training history still use the same back path.
    await detail.locator('.gym-history-entry').tap();await detail.locator('.gym-history').waitFor();
    assert.equal(await detail.locator('.gym-history time[datetime="2028-01-06"]').count(),1);
    await btn('返回',detail).tap();await entry.waitFor();
    await btn('管理器械',detail).tap();await btn('取消',detail).tap();await entry.waitFor();
    await entry.tap();await gallery.waitFor();scoped=await galleryUrls();
    // Explicit close of replacement (not the Return button).
    await detail.evaluate(d=>d.close());await detail.waitFor({state:'detached'});await released(scoped);assert(await active(globalURLs));
    // Same name does not leak groups or deleted/unplaced snapshots. One-group backdrop return.
    await openGym('b',1);await btn('瞬间 · 1',detail).tap();await gallery.waitFor();
    assert.deepEqual(await dates(),['2028-01-04']);await noEditors();scoped=await galleryUrls();
    assert.equal(await gallery.locator('.moment-city').count(),0);
    assert(await gallery.locator('.moment-entry').evaluate(e=>{
      const t=e.querySelector('time').getBoundingClientRect(),name=e.querySelector('h3').getBoundingClientRect();
      return Math.abs((t.top+t.bottom-name.top-name.bottom)/2)<1&&Math.abs(name.right-e.getBoundingClientRect().right)<1;
    }),'venue without a city centers its title beside the date without editor space');
    const box=await detail.boundingBox();
    assert(box.y>5,'short gallery leaves a backdrop region');
    await p.touchscreen.tap(Math.round(box.x+box.width/2),Math.max(1,Math.round(box.y/2)));
    await btn('瞬间 · 1',detail).waitFor();await released(scoped);
    await btn('关闭',detail).tap();
    // Empty venue entry is usable and creates nothing.
    await openGym('empty',0);await checkDetailDivider('empty',0,0,false);await btn('瞬间 · 0',detail).tap();
    await gallery.getByText('还没有关联到这家健身房的瞬间',{exact:true}).waitFor();
    assert.equal(await gallery.locator('.moment-tile').count(),0);await noEditors();
    await btn('返回',detail).tap();await btn('关闭',detail).tap();
    // Long title/city, cover and multiline notes do not shift the row rail
    // or add a second divider; both zero-count rows remain usable.
    await openGym('long',0);await checkDetailDivider('long',0,0,true);
    await detail.locator('.gym-history-entry').tap();await detail.locator('.gym-history').getByText('还没有关联到这家健身房的训练记录。',{exact:true}).waitFor();
    await btn('返回',detail).tap();await btn('瞬间 · 0',detail).tap();await gallery.waitFor();
    await noEditors();await btn('返回',detail).tap();await btn('关闭',detail).tap();
    // closeAll can dismiss viewer and gallery together without leaking either owner.
    await openGym('g',2);await btn('瞬间 · 2',detail).tap();scoped=await galleryUrls();
    await gallery.locator('.moment-entry').first().getByRole('button',{name:'查看照片 1',exact:true}).tap();
    await viewer.waitFor();photoURL=await viewer.locator('.moment-photo').getAttribute('src');
    await p.evaluate(async()=>{(await import('/ui.js')).closeAll()});
    await viewer.waitFor({state:'detached'});await detail.waitFor({state:'detached'});
    await released([...scoped,photoURL]);assert(await active(globalURLs));
    assert.deepEqual(await state(),before,'read-only gym navigation makes no revision, record or byte changes');
    // Global timeline still supports its existing editor and explicit reassignment.
    await btn('历程').tap();await p.locator('#journey-view .moment-add').waitFor();
    assert.equal(await global.locator('[aria-label="编辑这个瞬间"]').count(),5);
    const older=global.locator('.moment-entry').filter({has:p.locator('time[datetime="2028-01-03"]')});
    await older.getByRole('button',{name:'编辑这个瞬间',exact:true}).tap();
    await p.locator('.moment-editor select').selectOption('b');
    await btn('保存').tap();await saved(p);
    await btn('健身房').tap();await openGym('g',1);await btn('关闭',detail).tap();
    await openGym('b',2);await btn('瞬间 · 2',detail).tap();
    assert.deepEqual(await dates(),['2028-01-04','2028-01-03']);await btn('返回',detail).tap();await btn('关闭',detail).tap();
    const after=await state();
    assert.deepEqual(after.media,before.media,'reassignment preserves all original and preview bytes');
    const expected=structuredClone(before.data);
    Object.assign(expected.moments.find(g=>g.id==='a-old'),{gym_id:'b',gym_name:'测试馆',city:'南区'});
    assert.deepEqual(after.data,expected);
    const exported=await exportBackup(p);
    assert.deepEqual(exported.snapshot.data,expected);
    assert.deepEqual([...exported.snapshot.media.keys()].sort(),[...seed.media.keys()].sort());
    for(const [path,blob] of seed.media)assert.deepEqual(Buffer.from(await exported.snapshot.media.get(path).arrayBuffer()),Buffer.from(await blob.arrayBuffer()));

    // A second window removes the still-unmaterialized original from disk.
    // The old window retains its detached exact snapshot, not a lazy lookup
    // of the newest DB revision. The existing CAS must still reject stale edits.
    const peer=await ctx.newPage();
    try {
      await peer.goto(p.url());
      await peer.locator('#records-view .workout-calendar').waitFor();
      await peer.evaluate(async()=>{
        const {load,edit}=await import('/storage.js'),{deleteMoment}=await import('/moment-model.js');
        const snapshot=await load(), original=snapshot.data.moments.find(g=>g.id==='unplaced');
        await edit(snapshot,data=>deleteMoment(data,original));
      });
    } finally {await peer.close();}
    await p.bringToFront();
    await btn('历程').tap();
    const staleGroup=global.locator('.moment-entry').filter({has:p.locator('time[datetime="2028-01-05"]')});
    await staleGroup.getByRole('button',{name:'查看照片 1',exact:true}).tap();
    await viewer.waitFor();
    await p.waitForFunction(()=>{const img=document.querySelector('.moment-photo');return img?.complete&&img.naturalWidth>0;});
    await assertSourceBytes(await viewer.locator('.moment-photo').getAttribute('src'),photo);
    await btn('关闭',viewer).tap();await viewer.waitFor({state:'detached'});
    await staleGroup.getByRole('button',{name:'编辑这个瞬间',exact:true}).tap();
    await p.locator('.moment-editor input[type=date]').fill('2028-01-06');
    await btn('保存').tap();
    await p.locator('.moment-editor[open]').getByRole('alert').getByText(/资料已在其他窗口更新/).waitFor();
    await btn('取消').tap();
    const latest=await state();
    const deleted=expected.moments.find(g=>g.id==='unplaced'), paths=new Set(deleted.items.flatMap(i=>[i.path,i.thumb]));
    assert.deepEqual(latest.data,{...expected,moments:expected.moments.filter(g=>g.id!=='unplaced')});
    assert.deepEqual(latest.media,after.media.filter(([path])=>!paths.has(path)));
    console.log('Gym Moments read-only entry, exact group filtering, shared Story, lifecycle/scroll, deferred original bytes, stale snapshot and reassignment passed',engine);
  } finally { await connect(ctx);await ctx.close(); }
}
