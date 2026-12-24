import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {testDevice} from './test-device.js';

const btn=(p,s)=>p.getByRole('button',{name:s,exact:true}).last();
const snapshot=p=>p.evaluate(async()=>{const s=await (await import('/storage.js')).load();return {data:s.data,revision:s.revision,paths:[...s.media.keys()]};});
const openEditor=p=>btn(p,'添加瞬间').click();
const originalGym='Original Synthetic Gym · '+ '超长场馆名'.repeat(10);

// Observe only the synthetic 24-photo picker. Do not schedule or replace any
// application work: native functions receive the original arguments, and the
// original encoder callback is invoked exactly once, on its original task.
export async function observeManyPhotos(p, files, exercise) {
  const probe=await p.evaluateHandle(count=>{
    const editor=document.querySelector('.moment-editor'), picker=editor.querySelector('input[type=file]');
    const now=performance.now(), events=[], urls=new Map(), images=new WeakMap(), canvases=new WeakMap();
    const cleanups=[];
    const record=(event,detail={})=>events.push({ms:Math.round(performance.now()-now),event,...detail});
    const ordinal=file=>{
      const match=/^many-(\d+)\.png$/.exec(file?.name??'');
      const i=match?Number(match[1]):-1;
      return i>=0&&i<count?i:null;
    };
    const status=()=>({open:editor.open,busy:editor.getAttribute('aria-busy'),inert:editor.querySelector('.body')?.inert,
      rows:editor.querySelectorAll('.moment-edit-row').length,error:editor.querySelector('[role=alert]')?.textContent,
      visibility:document.visibilityState});
    let previous;
    const state=()=>{
      const current=status(), key=JSON.stringify(current);
      if(key!==previous){previous=key;record('editor',current);}
    };
    const observer=new MutationObserver(state);
    observer.observe(editor,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['aria-busy','inert','open']});
    state();
    const onPicker=e=>{if(e.target===picker)record(e.type,{trusted:e.isTrusted,files:[...picker.files].map(f=>({i:ordinal(f),bytes:f.size,type:f.type}))});};
    for(const name of ['input','change']) document.addEventListener(name,onPicker,true);
    const visibility=()=>state();
    document.addEventListener('visibilitychange',visibility);
    const replace=(owner,name,wrap)=>{
      const original=owner[name];
      owner[name]=wrap(original);
      cleanups.push(()=>{owner[name]=original;});
    };
    replace(URL,'createObjectURL',original=>function(file){
      const url=Reflect.apply(original,this,arguments), i=ordinal(file);
      if(i!==null){urls.set(url,i);record('object-url',{i,bytes:file.size,type:file.type});}
      return url;
    });
    const src=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'src');
    Object.defineProperty(HTMLImageElement.prototype,'src',{...src,set(value){
      if(urls.has(value)){
        const i=urls.get(value);
        images.set(this,i);record('image-start',{i});
        const done=e=>{
          this.removeEventListener('load',done,true);this.removeEventListener('error',done,true);
          record('image-'+e.type,{i,width:this.naturalWidth,height:this.naturalHeight});
        };
        this.addEventListener('load',done,true);this.addEventListener('error',done,true);
        cleanups.push(()=>{this.removeEventListener('load',done,true);this.removeEventListener('error',done,true);});
      }
      return Reflect.apply(src.set,this,[value]);
    }});
    cleanups.push(()=>Object.defineProperty(HTMLImageElement.prototype,'src',src));
    // prepareMoment currently waits native image load rather than .decode().
    // Match the canvas to the actual decoded source, not merely its ordering.
    replace(CanvasRenderingContext2D.prototype,'drawImage',original=>function(image){
      const result=Reflect.apply(original,this,arguments);
      if(images.has(image))canvases.set(this.canvas,images.get(image));
      return result;
    });
    let encode=0;
    replace(HTMLCanvasElement.prototype,'toBlob',original=>function(callback,...args){
      if(!canvases.has(this))return Reflect.apply(original,this,arguments);
      const i=canvases.get(this), id=++encode, start=performance.now();
      record('encode-start',{i,id,width:this.width,height:this.height,type:args[0]});
      return Reflect.apply(original,this,[function(blob){
        record('encode-done',{i,id,durationMs:Math.round(performance.now()-start),null:blob===null,bytes:blob?.size,type:blob?.type});
        return Reflect.apply(callback,this,arguments);
      },...args]);
    });
    const report=()=>{
      state();
      const last=editor.querySelectorAll('.moment-edit-row')[count-1], rect=last?.getBoundingClientRect();
      return {elapsedMs:Math.round(performance.now()-now),status:status(),
        lastRowVisible:!!(rect?.width&&rect?.height&&getComputedStyle(last).visibility!=='hidden'),events:[...events]};
    };
    const dispose=()=>{
      observer.disconnect();
      for(const name of ['input','change'])document.removeEventListener(name,onPicker,true);
      document.removeEventListener('visibilitychange',visibility);
      for(const undo of cleanups.reverse())undo();
    };
    return {report,dispose};
  },files.length);
  const start=Date.now();
  // A stuck renderer must not turn a diagnostic into a second unbounded wait.
  const bounded=async(fn,ms=1500)=>{
    let timer;
    try{return await Promise.race([fn(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('diagnostic query deadline')),ms);})]);}
    finally{clearTimeout(timer);}
  };
  const read=()=>bounded(()=>probe.evaluate(o=>o.report()));
  const print=(phase,result)=>console.log('MOMENT_24_DIAGNOSTIC',JSON.stringify({phase,...result}));
  try {
    // The original picker and its existing 10s visibility assertion remain
    // authoritative. No import retry, no change to the default timeout.
    await exercise();
    try {print('passed',await read());} catch {print('passed-probe-unavailable',{});}
  } catch(originalError) {
    let result;
    try{result=await read();print('failed-original-deadline',result);}
    catch{print('failed-original-deadline-probe-unavailable',{});}
    const deadline=start+45000;
    // Diagnostic only: capture healthy late completion or an actual importer
    // error. Neither result can waive the original assertion.
    try{
      while(Date.now()<deadline&&(!result||result.status.busy==='true'||(!result.status.error&&result.status.rows<files.length))){
        await new Promise(resolve=>setTimeout(resolve,Math.min(500,Math.max(0,deadline-Date.now()))));
        if(Date.now()>=deadline)break;
        result=await bounded(()=>probe.evaluate(o=>o.report()),Math.min(1500,Math.max(1,deadline-Date.now())));
        if(!result.status.open)break;
      }
      print('failed-final-observation',result??{unavailable:true});
    }catch{print('failed-final-observation-unavailable',{});}
    throw originalError;
  } finally {
    try{await bounded(()=>probe.evaluate(o=>o.dispose()));}catch{}
    try{await bounded(()=>probe.dispose());}catch{}
  }
}

async function editorLayout(p) {
  const initial=p.viewportSize();
  for (const [width,large] of [[320,false],[375,false],[390,false],[430,false],[390,true]]) {
    await p.setViewportSize({width,height:initial.height});
    await p.evaluate(large=>document.documentElement.style.fontSize=large?'22px':'',large);
    const g=await p.locator('.moment-edit-fields').evaluate(row=>{
      const rect=n=>n.getBoundingClientRect().toJSON();
      const [date,gym]=row.querySelectorAll('input[type=date],select');
      return {row:rect(row),date:rect(date),gym:rect(gym),labels:[...row.children].map(rect),
        scroll:row.scrollWidth,client:row.clientWidth};
    });
    const {date:a,gym:b,labels:[l,r]}=g, near=(x,y)=>Math.abs(x-y)<=1;
    assert(near(a.height,b.height) && a.height>=44 && near(a.width,b.width),'equal touch boxes');
    assert(near(a.x,l.x) && near(b.x,r.x) && near(a.right,l.right) && near(b.right,r.right));
    assert(g.scroll<=g.client+1 && a.x>=g.row.x-1 && b.right<=g.row.right+1,'controls within the sheet');
    // Outer boxes alone missed an actual iPhone bug: measure the rasterized
    // date and select glyph positions inside their own control screenshots.
    const center=async(loc,isSelect)=>{
      const screenshot=(await loc.screenshot({scale:'css'})).toString('base64');
      return p.evaluate(async ({screenshot,isSelect})=>{
        const url=URL.createObjectURL(new Blob([Uint8Array.from(atob(screenshot),s=>s.charCodeAt(0))],{type:'image/png'}));
        try {
          const img=new Image();img.src=url;await img.decode();
          const canvas=Object.assign(document.createElement('canvas'),{width:img.naturalWidth,height:img.naturalHeight});
          const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);
          const {width:w,height:h}=canvas, px=ctx.getImageData(0,0,w,h).data;
          let top=h,bottom=-1;
          // Ignore the rounded perimeter and native dropdown indicator.
          for(let y=1;y<h-1;y++)for(let x=8;x<w-(isSelect?36:16);x++){
            const i=(y*w+x)*4;
            if(Math.max(px[i],px[i+1],px[i+2])<120){top=Math.min(top,y);bottom=Math.max(bottom,y);}
          }
          return {ink:bottom>=top,offset:(top+bottom+1-h)/2,top,bottom,h};
        } finally {URL.revokeObjectURL(url);}
      },{screenshot,isSelect});
    };
    const dc=await center(p.locator('.moment-edit-fields input[type=date]'),false);
    const gc=await center(p.locator('.moment-edit-fields select'),true);
    assert(dc.ink&&gc.ink&&Math.abs(dc.offset)<=Math.max(3.5,dc.h*.075)&&Math.abs(gc.offset)<=Math.max(3.5,gc.h*.075)&&Math.abs(dc.offset-gc.offset)<=3,
      'actual control glyphs centered: '+JSON.stringify({width,large,dc,gc}));
    if(width===320 || large) assert(near(a.x,b.x) && b.y>a.bottom && r.y>=a.bottom+8,'stack without clipping');
    else assert(near(l.y,r.y) && near(a.y,b.y) && near(a.bottom,b.bottom) && near(b.x-a.right,12),'aligned controls with real gutter');
  }
  await p.evaluate(()=>document.documentElement.style.removeProperty('font-size'));
  await p.setViewportSize(initial);
}
async function viewerLayout(p) {
  const initial=p.viewportSize();
  for (const [width,height,large] of [[320,720],[375,812],[390,844],[430,932],[390,510],[844,390],[390,844,true]]) {
    await p.evaluate(large=>document.documentElement.style.fontSize=large?'22px':'',Boolean(large));
    await p.setViewportSize({width,height});
    await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const g=await p.locator('.moment-viewer').evaluate(d=>{
      const r=n=>n.getBoundingClientRect().toJSON(),body=d.querySelector('.body');
      return {dialog:r(d),bar:r(d.querySelector('.bar')),stage:r(d.querySelector('.moment-stage')),
        media:r(d.querySelector('.moment-stage :is(img,video)')),controls:r(d.querySelector('.moment-controls')),
        buttons:[...d.querySelectorAll('.moment-nav')].map(r),stamp:r(d.querySelector('.moment-controls time')),
        dialogScroll:d.scrollHeight,dialogClient:d.clientHeight,bodyScroll:body.scrollHeight,bodyClient:body.clientHeight};
    });
    assert(g.dialog.top>=-1 && g.dialog.bottom<=height+1);
    assert(g.bar.bottom<=g.stage.top+1&&g.stage.height>0&&g.stage.bottom<=g.controls.top+1);
    assert(g.media.top>=g.stage.top-1&&g.media.bottom<=g.stage.bottom+1&&g.controls.bottom<=g.dialog.bottom+1,
      'entire viewer image/video and bottom controls fit, including a tall venue title');
    assert(g.buttons.length===2&&g.buttons.every(b=>b.width>=44&&b.height>=44&&b.bottom<=height+1&&b.top>=g.controls.top-1&&b.bottom<=g.controls.bottom+1&&b.top>=g.stage.bottom-1));
    assert(g.buttons[0].right<=g.stamp.left+1&&g.buttons[1].left>=g.stamp.right-1&&Math.abs(g.buttons[0].width-g.buttons[1].width)<=1,'reserved symmetric footer tracks');
    const video=p.locator('.moment-stage video');
    if(await video.count()) {
      const expected=await video.evaluate(v=>{const st=v.closest('.moment-stage'),w=st.clientWidth,h=st.clientHeight,r=v.width/v.height;return {w:Math.min(w,h*r),h:Math.min(h,w/r)};});
      assert(Math.abs(g.media.width-expected.w)<1.5&&Math.abs(g.media.height-expected.h)<1.5,
        'video retains maximum natural contain size');
      for(const b of g.buttons)assert(b.right<=g.media.left+1||b.left>=g.media.right-1||b.bottom<=g.media.top+1||b.top>=g.media.bottom-1,
        'navigation never overlaps the native video element');
    }
    assert(g.dialogScroll<=g.dialogClient+1&&g.bodyScroll<=g.bodyClient+1,'viewer never scrolls actions offscreen');
    assert(await p.locator('.moment-viewer').evaluate(d=>{
      const bar=d.querySelector('.bar'),progress=d.querySelector('.moment-story-progress'),stamp=d.querySelector('.moment-controls time');
      const b=bar.getBoundingClientRect(),r=progress.getBoundingClientRect(),t=stamp.getBoundingClientRect(),outer=d.getBoundingClientRect();
      return r.bottom<=b.top+1&&getComputedStyle(bar).borderBottomWidth==='0px'&&Math.abs((t.left+t.right-outer.left-outer.right)/2)<1;
    }),'segments above header, no old divider, centered date');
  }
  await p.evaluate(()=>document.documentElement.style.removeProperty('font-size'));
  if(p.context().browser()?.browserType().name()==='chromium') {
    const cdp=await p.context().newCDPSession(p);
    try {
      await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:24,right:0,bottom:18,left:35}});
      await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      assert(await p.locator('.moment-viewer').evaluate(d=>{
        const r=n=>n.getBoundingClientRect(),dialog=r(d),stamp=r(d.querySelector('.moment-controls time'));
        return Math.abs((stamp.left+stamp.right-dialog.left-dialog.right)/2)<1&&
          [...d.querySelectorAll('.moment-nav')].every(n=>{const b=r(n);return b.left>=dialog.left+34&&b.right<=dialog.right+1&&b.bottom<=dialog.bottom-17;});
      }),'asymmetric safe areas do not shift the date or obscure navigation');
    } finally {await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:0,left:0,right:0,bottom:0}});await cdp.detach();}
  }
  await p.setViewportSize(initial);
}
async function story(p,count,index) {
  await p.waitForFunction(i=>[...document.querySelectorAll('.moment-story-segment')].findIndex(n=>n.hasAttribute('data-current'))===i,index);
  const result=await p.locator('.moment-viewer').evaluate(d=>{
    const segments=[...d.querySelectorAll('.moment-story-segment')].map(n=>({selected:n.hasAttribute('data-current'),color:getComputedStyle(n).backgroundColor,width:n.getBoundingClientRect().width,r:n.getBoundingClientRect().right}));
    const buttons=[...d.querySelectorAll('.moment-nav')];
    return {segments,status:d.querySelector('.moment-story-status').textContent,prev:buttons[0].getAttribute('aria-disabled'),next:buttons[1].getAttribute('aria-disabled'),right:d.getBoundingClientRect().right,footer:buttons.every(b=>b.parentElement===d.querySelector('.moment-controls')),icons:buttons.map(b=>getComputedStyle(b.querySelector('span')).visibility),single:buttons.every(b=>getComputedStyle(b).visibility==='hidden'),tabs:buttons.map(b=>b.tabIndex)};
  });
  assert.equal(result.segments.length,count);assert.equal(result.segments.filter(x=>x.selected).length,1);
  assert.equal(result.segments[index].color,'rgb(255, 255, 255)');
  assert.equal(new Set(result.segments.filter(x=>!x.selected).map(x=>x.color)).size,count===1?0:1);
  assert(result.segments.every(x=>x.width>0&&x.r<=result.right+1&&Math.abs(x.width-result.segments[0].width)<1));
  assert.equal(result.status,'第 '+(index+1)+' 项，共 '+count+' 项');
  assert.equal(result.prev,String(index===0));assert.equal(result.next,String(index===count-1));
  assert(result.footer,'same fixed bottom nav for every item');
  assert.deepEqual(result.icons,[index===0?'hidden':'visible',index===count-1?'hidden':'visible']);
  assert.equal(result.single,count===1);assert.deepEqual(result.tabs,[index===0?-1:0,index===count-1?-1:0]);
}
async function tapNav(p,side) {
  const b=await p.locator('.moment-'+side).boundingBox();
  await p.touchscreen.tap(Math.round(b.x+b.width/2),Math.round(b.y+b.height/2));
}
async function photoPoint(p,side) {const b=await p.locator('.moment-stage').boundingBox();return {x:Math.round(b.x+b.width*(side==='prev'?.25:.75)),y:Math.round(b.y+b.height/2)};}
async function tapPhoto(p,side) {const b=await photoPoint(p,side);await p.touchscreen.tap(b.x,b.y);}
async function swipeNav(p,ctx,engine,side,dx,dy=0,multi=false,photo=false) {
  const b=photo?await photoPoint(p,side):await p.locator('.moment-'+side).boundingBox(),start={id:1,x:photo?b.x:Math.round(b.x+b.width/2),y:photo?b.y:Math.round(b.y+b.height/2)};
  const end={...start,x:start.x+dx,y:start.y+dy};
  const proto=engine==='chromium'?await ctx.newCDPSession(p):p._connection.toImpl(p).delegate._pageProxySession;
  await proto.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[start]});
  if(multi)await proto.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[start,{...start,id:2,x:start.x-30}]});
  const moved=multi?[end,{...start,id:2,x:start.x-30}]:[end];
  await proto.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:moved});
  await proto.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:engine==='webkit'?moved:[]});
  if(engine==='chromium'&&multi)await proto.send('Emulation.setPageScaleFactor',{pageScaleFactor:1});
}
// A native touch can complete without the compatibility click (observed in
// Chromium under concurrent CI). Force exactly that condition and still
// require one, and only one, footer navigation. Keyboard/mouse stay native.
async function exerciseFooterTap(p,ctx,engine) {
  await story(p,3,0);
  await p.evaluate(()=>{
    const b=document.querySelector('.moment-next');
    window.footerTrace={up:0,click:0,prevented:false};
    b.addEventListener('pointerup',()=>window.footerTrace.up++,{once:true});
    b.addEventListener('touchend',e=>{e.preventDefault();window.footerTrace.prevented=e.defaultPrevented;},{once:true,passive:false});
    b.addEventListener('click',()=>window.footerTrace.click++,{once:true});
  });
  await tapNav(p,'next');await story(p,3,1);
  const trace=await p.evaluate(()=>window.footerTrace);
  assert.equal(trace.up,1);assert.equal(trace.click,0,'no compatibility click reaches footer action');
  if(engine==='chromium')assert(trace.prevented,'touchend intentionally withheld the compatibility click');
  // A canceled or dragged touch must not advance the story, and a fresh
  // deliberate tap remains effective immediately.
  assert.equal(await p.locator('.moment-next').evaluate(b=>{
    const r=b.getBoundingClientRect(),xy={clientX:r.x+r.width/2,clientY:r.y+r.height/2},opts={...xy,bubbles:true,cancelable:true,pointerId:77,pointerType:'touch',isPrimary:true,button:0};
    for(const type of ['pointerdown','pointercancel','pointerup'])b.dispatchEvent(new PointerEvent(type,opts));
    return b.dispatchEvent(new MouseEvent('click',{...xy,bubbles:true,cancelable:true,detail:1}));
  }),false,'canceled touch cannot later trigger a compatibility click');
  await story(p,3,1);
  await swipeNav(p,ctx,engine,'next',-75);await story(p,3,1);
  await swipeNav(p,ctx,engine,'next',-75,0,true);await story(p,3,1);
  if(engine==='chromium'){
    const b=await p.locator('.moment-next').boundingBox(),at={id:1,x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height/2)},cdp=await ctx.newCDPSession(p);
    try {
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[at]});
      // A real stationary release delayed by renderer load must not be
      // classified as a dragged photo or require a second touch.
      await p.evaluate(()=>{const end=performance.now()+800;while(performance.now()<end){}});
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    }finally{await cdp.detach();}
    await story(p,3,2);
  }else {await tapNav(p,'next');await story(p,3,2);}
  await tapNav(p,'next');await story(p,3,2);
  await p.locator('.moment-prev').focus();await p.keyboard.press('Enter');await story(p,3,1);
  await p.locator('.moment-next').focus();await p.keyboard.press('Space');await story(p,3,2);
  await p.locator('.moment-prev').click();await story(p,3,1);
  await tapNav(p,'prev');await story(p,3,0);
}
async function exerciseStoryVideo(p,ctx,engine) {
  const node=p.locator('.moment-stage video');
  await node.waitFor();
  await p.waitForFunction(()=>{const v=document.querySelector('.moment-video');return v?.readyState>=2});
  assert(await node.evaluate(v=>v.muted&&v.defaultMuted&&v.playsInline&&v.controls&&v.poster.startsWith('blob:')));
  // A short synthetic clip either plays automatically or offers a manual
  // fallback; completion never advances the manual story.
  await p.waitForFunction(()=>{const v=document.querySelector('.moment-video');return v?.ended||!document.querySelector('.moment-manual-play').hidden},{},{timeout:10000});
  await story(p,4,3);
  await btn(p,'开启声音').click();assert.equal(await node.evaluate(v=>v.muted),false);
  await btn(p,'关闭声音').click();assert.equal(await node.evaluate(v=>v.muted),true);
  const videoBox=await node.boundingBox();
  await p.touchscreen.tap(Math.round(videoBox.x+videoBox.width/2),Math.round(videoBox.y+videoBox.height/2));
  await story(p,4,3); // native player click cannot navigate
  await p.touchscreen.tap(Math.round(videoBox.x+videoBox.width*.22),Math.round(videoBox.y+videoBox.height-8));
  await story(p,4,3); // native seek / media controls cannot navigate
  const proto=engine==='chromium'?await ctx.newCDPSession(p):p._connection.toImpl(p).delegate._pageProxySession;
  const from={id:1,x:Math.round(videoBox.x+videoBox.width*.35),y:Math.round(videoBox.y+videoBox.height-10)},to={...from,x:Math.round(videoBox.x+videoBox.width*.8)};
  await proto.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[from]});
  await proto.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[to]});
  await proto.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:engine==='webkit'?[to]:[]});
  await story(p,4,3);
  assert(await node.evaluate(v=>{v.dispatchEvent(new PointerEvent('pointercancel',{bubbles:true,pointerType:'touch',isPrimary:true}));return v.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,detail:1}));}),'native video gesture cancellation must not suppress later controls');
  await story(p,4,3);
  await node.focus();await p.keyboard.press('ArrowLeft');await story(p,4,3);
  await node.evaluate(async v=>{await v.play();v.pause();});
  await p.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
  assert(await node.evaluate(v=>v.paused&&v.muted));
  await p.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
  assert(await node.evaluate(v=>v.paused&&v.muted),'foregrounding never restarts media');
  const old=await node.elementHandle();
  await tapNav(p,'prev');await story(p,4,2);
  assert(await old.evaluate(v=>v.paused&&v.muted&&!v.hasAttribute('src')&&!v.hasAttribute('poster')));
  await old.dispose();
  // Policy rejection: the real poster remains and the explicit play button
  // recovers when playback is permitted again.
  await p.evaluate(()=>{window.storyOriginalPlay=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){return Promise.reject(new DOMException('test policy','NotAllowedError'))}});
  await tapNav(p,'next');await story(p,4,3);
  await btn(p,'播放视频').waitFor();
  assert(await p.locator('.moment-poster').isVisible());
  await p.evaluate(()=>{HTMLMediaElement.prototype.play=window.storyOriginalPlay;delete window.storyOriginalPlay});
  await btn(p,'播放视频').click();await p.waitForFunction(()=>document.querySelector('.moment-manual-play').hidden);
  await story(p,4,3);
  await tapNav(p,'prev');await story(p,4,2);
  // Late rejection from a released item must never replace the next photo or
  // add an error. An unsupported decoder keeps a poster rather than a black pane.
  await p.evaluate(()=>{window.storyOriginalPlay=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){return new Promise((resolve,reject)=>{window.storyLateReject=reject})}});
  await tapNav(p,'next');await story(p,4,3);await tapNav(p,'prev');await story(p,4,2);
  await p.evaluate(()=>{window.storyLateReject(new DOMException('late','NotAllowedError'));HTMLMediaElement.prototype.play=window.storyOriginalPlay;delete window.storyOriginalPlay;delete window.storyLateReject});
  await p.waitForTimeout(80);assert.equal(await p.locator('.moment-play-error:visible').count(),0);await story(p,4,2);
  await tapNav(p,'next');await story(p,4,3);
  await p.locator('.moment-video').evaluate(v=>{const u=URL.createObjectURL(new Blob(['not a codec'],{type:'video/mp4'}));v.addEventListener('error',()=>URL.revokeObjectURL(u),{once:true});v.src=u;v.load()});
  await p.getByText('当前设备无法播放此视频',{exact:true}).waitFor();
  assert(await p.locator('.moment-poster').isVisible());await story(p,4,3);
}
// Only unrelated gym setup/renaming is seeded. All moment writes use the actual editor.
async function setSyntheticGym(p, renamed=false) {
  await p.evaluate(async ({renamed,originalGym})=>{
    const {load,edit}=await import('/storage.js');
    await edit(await load(),d=>{
      const name=renamed?'Renamed Test Gym':originalGym,city=renamed?'New City':'Original City';
      if(renamed) Object.assign(d.gyms.find(g=>g.id==='test-gym'),{name,city});
      else d.gyms.push({id:'test-gym',name,city,cover_image:null});
    });
  },{renamed,originalGym});
  await p.reload();await p.locator('body[data-offline=ready]').waitFor();await btn(p,'历程').click();
}

export async function momentsFlow({browser,options,open,openBackup,pick,saved,exportBackup}) {
  const ctx=await testDevice(browser,options);
  try {
    const p=await open(ctx);await btn(p,'历程').click();
    await p.getByRole('region',{name:'瞬间',exact:true}).getByRole('heading',{name:'瞬间',exact:true}).waitFor();
    const initial=await snapshot(p);assert(!initial.data.moments);
    const capture=async(name,loc)=>{if(process.env.MOMENT_SCREENSHOTS) await loc.screenshot({path:process.env.MOMENT_SCREENSHOTS+'/'+name+'.png'});};
    await capture('empty',p.locator('.moment-album'));
    const images=await p.evaluate(()=>{
      return [[195,240,'#687954'],[240,160,'#ae7148'],[250,180,'#475d74'],[201,240,'#627078']].map(([w,h,col])=>{
        const c=document.createElement('canvas');c.width=w;c.height=h;
        const x=c.getContext('2d');x.fillStyle=col;x.fillRect(0,0,w,h);
        x.fillStyle='#f1dbbb';x.beginPath();x.arc(w*.66,h*.35,w*.17,0,Math.PI*2);x.fill();
        return c.toDataURL('image/png').split(',')[1];
      });
    });
    const allPhotos=images.map((b,i)=>({name:i+'.png',mimeType:'image/png',buffer:Buffer.from(b,'base64')}));
    const photos=allPhotos.slice(0,3);
    await openEditor(p);await btn(p,'保存').click();await p.getByRole('alert').filter({hasText:'请选择日期'}).waitFor();
    await p.locator('.moment-editor input[type=file]').setInputFiles(photos);
    await p.locator('.moment-edit-row').nth(2).waitFor();await capture('create',p.locator('.moment-editor'));await btn(p,'取消').click();await saved(p);
    assert.deepEqual(await snapshot(p),initial);
    await setSyntheticGym(p);
    await openEditor(p);const date=p.getByLabel('日期',{exact:true});
    await date.fill('2030-04-02');
    assert.equal(await date.inputValue(),'2030-04-02');
    await date.fill('');
    assert.equal(await date.evaluate(n=>n.validity.valueMissing),true);
    await date.fill('2030-04-02');
    await p.locator('.moment-editor').getByRole('combobox',{name:'健身房',exact:true}).selectOption('test-gym');
    await p.locator('.moment-editor h2').focus();
    await editorLayout(p);
    await p.locator('.moment-editor input[type=file]').setInputFiles(photos);
    await p.locator('.moment-edit-row').nth(2).waitFor();await btn(p,'保存').click();await saved(p);
    const committed=await snapshot(p);assert.equal(committed.data.moments.length,1);assert.equal(committed.paths.length,6);
    await p.locator('.moment-n3 img').first().scrollIntoViewIfNeeded();
    for(const width of [320,390,430]) {
      await p.setViewportSize({width,height:820});
      const geom=await p.locator('.moment-n3').evaluate(n=>{const r=n.getBoundingClientRect(),b=[...n.children].map(x=>x.getBoundingClientRect());return [r.right,r.left,b[0].height,b[1].height,b[2].top,b[1].bottom];});
      assert(geom[0]<=width && geom[1]>=0 && geom[2]>geom[3]*1.6 && geom[4]>geom[5]);
      if(process.env.MOMENT_SCREENSHOTS) await p.locator('.moment-album').screenshot({path:process.env.MOMENT_SCREENSHOTS+'/moments-'+width+'.png'});
    }
    const editTargetPlaced=await btn(p,'编辑这个瞬间').boundingBox();
    assert(editTargetPlaced.width>=44&&editTargetPlaced.height>=44,'placed edit tap target');
    await btn(p,'查看照片 1').click();await story(p,3,0);await viewerLayout(p);await capture('viewer-photo',p.locator('.moment-viewer'));
    await exerciseFooterTap(p,ctx,browser.browserType().name());
    await tapPhoto(p,'prev');await story(p,3,0);
    await tapNav(p,'next');await story(p,3,1);
    await tapPhoto(p,'prev');await story(p,3,0);
    await tapPhoto(p,'next');await story(p,3,1);
    await swipeNav(p,ctx,browser.browserType().name(),'next',-75,0,false,true);await story(p,3,2);
    await tapNav(p,'next');await story(p,3,2);
    await p.keyboard.press('ArrowLeft');await story(p,3,1);
    await swipeNav(p,ctx,browser.browserType().name(),'prev',0,75,false,true);await story(p,3,1);
    await swipeNav(p,ctx,browser.browserType().name(),'next',-75,0,true,true);await story(p,3,1);
    await tapNav(p,'prev');await story(p,3,0);
    await p.waitForTimeout(5500);await story(p,3,0); // no Stories-style timer
    await btn(p,'关闭').click();await saved(p);
    await setSyntheticGym(p,true);
    await btn(p,'编辑这个瞬间').click();await capture('edit',p.locator('.moment-editor'));await editorLayout(p);await btn(p,'后移第 1 项').click();await btn(p,'保存').click();await saved(p);
    let state=await snapshot(p);assert.equal(state.data.moments[0].gym_name,originalGym);assert.equal(state.data.moments[0].city,'Original City');assert.equal(state.data.moments[0].items[0].path,committed.data.moments[0].items[1].path);
    await openEditor(p);await p.getByLabel('日期',{exact:true}).fill('2030-04-02');await p.locator('.moment-editor').getByRole('combobox',{name:'健身房',exact:true}).selectOption('test-gym');
    const engine=browser.browserType().name(), ext=engine==='chromium'?'webm':'mp4';
    const video=await readFile(new URL('./synthetic-moment.'+ext,import.meta.url));
    await p.locator('.moment-editor input[type=file]').setInputFiles({name:'clip.'+ext,mimeType:'video/'+ext,buffer:video});
    await p.locator('.moment-edit-row').waitFor();
    const videoSize=await p.locator('.moment-media-size').innerText();
    await btn(p,'保存').click();await saved(p);assert.equal((await snapshot(p)).data.moments.length,1);
    assert.equal(await p.evaluate(async()=>{
      const {load}=await import('/storage.js'),{displayMediaSize}=await import('/capacity-overview.js'),s=await load(),v=s.data.moments[0].items.at(-1);
      return displayMediaSize(s.media.get(v.path).size+s.media.get(v.thumb).size);
    }),videoSize);
    for (const width of [320,390,430]) {
      await p.setViewportSize({width,height:820});
      const mixed=p.locator('.moment-n2').last();
      await mixed.scrollIntoViewIfNeeded();
      await p.waitForFunction(()=>[...document.querySelectorAll('.moment-n2:last-child img')].every(img=>img.complete&&img.naturalWidth));
      const m=await mixed.evaluate(grid=>[...grid.children].map(tile=>{
        const r=tile.getBoundingClientRect(),image=tile.querySelector('img');
        return {top:r.top,bottom:r.bottom,aspect:r.width/r.height,ratio:image.width/image.height,video:!!tile.querySelector('.moment-play')};
      }));
      assert(m.length===2&&m.some(x=>x.video)&&Math.abs(m[0].top-m[1].top)<1&&Math.abs(m[0].bottom-m[1].bottom)<1,'actual photo/video pairing aligns');
    }
    await btn(p,'查看视频 4').click();await story(p,4,3);await viewerLayout(p);
    await capture('viewer-video',p.locator('.moment-viewer'));await exerciseStoryVideo(p,ctx,engine);
    await btn(p,'关闭').click();await saved(p);
    await btn(p,'查看视频 4').click();await story(p,4,3);assert(await p.locator('.moment-video').evaluate(v=>v.muted));
    await btn(p,'关闭').click();await saved(p);
    await btn(p,'编辑这个瞬间').click();
    await p.locator('.moment-editor input[type=file]').setInputFiles({name:'bad.jpg',mimeType:'image/jpeg',buffer:Buffer.from('broken')});
    await p.getByRole('alert').filter({hasText:'损坏'}).waitFor();
    assert.equal(await p.locator('.moment-edit-row').count(),4);
    await btn(p,'取消').click();await saved(p);
    const backup=await exportBackup(p);assert.equal(backup.snapshot.data.moments[0].items.length,4);
    for(const photo of photos) assert([...backup.snapshot.media.values()].some(blob=>blob.size===photo.buffer.length));
    {const item=backup.snapshot.data.moments[0].items.at(-1);assert.deepEqual(Buffer.from(await backup.snapshot.media.get(item.path).arrayBuffer()),video);}
    const fresh=await testDevice(browser,options);
    try {const restored=await open(fresh);await openBackup(restored);await pick(restored,backup.bytes);
      await btn(restored,'确认导入').click();await saved(restored);await btn(restored,'历程').click();
      assert.deepEqual((await snapshot(restored)).data,backup.snapshot.data);
    } finally {await fresh.close();}
    await btn(p,'历程').click();await btn(p,'编辑这个瞬间').click();await btn(p,'删除这个瞬间').click();
    await btn(p,'取消').click();assert.equal((await snapshot(p)).paths.length,8);
    await btn(p,'删除这个瞬间').click();await btn(p,'删除瞬间').click();await saved(p);
    console.log('Moment creation/edits/gallery/complete ZIP',engine,'verified video:',ext);
    state=await snapshot(p);assert(!state.data.moments);assert.equal(state.paths.length,0);
    await openEditor(p);
    const addPhotos=async(files,count)=>{
      const selectAndWait=async()=>{
        await p.locator('.moment-editor input[type=file]').setInputFiles(files);
        await p.locator('.moment-edit-row').nth(count-1).waitFor();
      };
      if(count===24)await observeManyPhotos(p,files,selectAndWait);
      else await selectAndWait();
      await btn(p,'保存').click();await saved(p);
    };
    await addPhotos([photos[0],allPhotos[3]],2);
    const pairGeometry=async index=>{
      const pair=p.locator('.moment-n2').nth(index);
      await pair.scrollIntoViewIfNeeded();
      await p.waitForFunction(i=>[...document.querySelectorAll('.moment-n2')[i].querySelectorAll('img')].every(img=>img.complete && img.naturalWidth),index,{timeout:10000});
      return pair.locator('img').evaluateAll(imgs=>imgs.map(img=>{const box=img.getBoundingClientRect();
        return {top:box.top,bottom:box.bottom,aspect:box.width/box.height,natural:img.naturalWidth/img.naturalHeight};}));
    };
    for(const width of [320,390,430]) {
      await p.setViewportSize({width,height:820});const [a,b]=await pairGeometry(0);
      assert(Math.abs(a.top-b.top)<1 && Math.abs(a.bottom-b.bottom)<1,'similar photos meet both edges');
      assert([a,b].every(i=>Math.abs(i.aspect-i.natural)<.012),'whole images retain their proportions');
    }
    const editTarget=await btn(p,'编辑这个瞬间').boundingBox();
    assert(editTarget.width>=44&&editTarget.height>=44,'unplaced edit tap target');
    await btn(p,'编辑这个瞬间').click();await addPhotos([photos[0],photos[1]],4);
    for(const width of [320,375,390,430]) {
      await p.setViewportSize({width,height:820});
      const [a,b]=await pairGeometry(1);
      assert(Math.abs(a.top-b.top)<1,'unlike photos in the same row share a top edge');
      assert(Math.abs(a.bottom-b.bottom)<1,'ratio-proportional widths preserve their natural matching heights');
      assert([a,b].every(i=>Math.abs(i.aspect-i.natural)<.012),'unlike images retain natural proportions');
      assert(Math.abs(a.aspect-b.aspect)>.4,'unlike widths are not flattened');
    }
    // Actual portrait 1080x1920 clip must not lose 88px to permanent gutters.
    await openEditor(p);await p.getByLabel('日期',{exact:true}).fill('2036-01-12');
    const portrait=await readFile(new URL('./synthetic-story-portrait.'+ext,import.meta.url));
    await addPhotos([photos[0],{name:'portrait.'+ext,mimeType:'video/'+ext,buffer:portrait},{name:'landscape.'+ext,mimeType:'video/'+ext,buffer:video},photos[1]],4);
    const portraitEntry=p.locator('.moment-entry').first();
    await portraitEntry.getByRole('button',{name:'查看视频 2'}).click();await story(p,4,1);
    await p.waitForFunction(()=>document.querySelector('.moment-video')?.videoWidth===1080&&document.querySelector('.moment-video')?.videoHeight===1920);
    await viewerLayout(p);
    for(const width of [320,375,390,430]) {
      await p.setViewportSize({width,height:844});
      await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const actual=await p.locator('.moment-stage').evaluate(s=>({stage:s.clientWidth,video:s.querySelector('video').getBoundingClientRect().width}));
      assert(actual.video>actual.stage-88,'portrait preserves size');
      if(process.env.MOMENT_SCREENSHOTS)await capture('story-portrait-'+width,p.locator('.moment-viewer'));
    }
    await tapNav(p,'prev');await story(p,4,0);await swipeNav(p,ctx,engine,'next',-75,0,false,true);await story(p,4,1);
    await btn(p,'开启声音').click();assert.equal(await p.locator('.moment-video').evaluate(v=>v.muted),false);
    const firstVideo=await p.locator('.moment-video').elementHandle();
    await tapNav(p,'next');await story(p,4,2);assert(await p.locator('.moment-video').evaluate(v=>v.muted));
    assert(await firstVideo.evaluate(v=>v.paused&&v.muted&&!v.hasAttribute('src')));await firstVideo.dispose();
    await tapNav(p,'next');await story(p,4,3);await btn(p,'关闭').click();
    await openEditor(p);await p.getByLabel('日期',{exact:true}).fill('2036-01-13');await addPhotos([photos[0]],1);
    await p.locator('.moment-entry').first().getByRole('button',{name:'查看照片 1'}).click();
    await story(p,1,0);await viewerLayout(p);await tapPhoto(p,'prev');await tapPhoto(p,'next');await story(p,1,0);await btn(p,'关闭').click();
    await openEditor(p);await p.getByLabel('日期',{exact:true}).fill('2036-01-14');
    await addPhotos(Array.from({length:24},(_,i)=>({...photos[i%3],name:'many-'+i+'.png'})),24);
    await p.locator('.moment-entry').first().getByRole('button',{name:'查看照片 24'}).click();await story(p,24,23);
    await p.setViewportSize({width:320,height:740});await story(p,24,23);await tapNav(p,'prev');await story(p,24,22);
    await btn(p,'关闭').click();
    console.log('Manual story navigation, playback poster/policy/failure, portrait and many items',engine);
    // Real moving seven-second video, separately from the short layout fixtures.
    await openEditor(p);await p.getByLabel('日期',{exact:true}).fill('2036-01-15');
    const motion=await readFile(new URL('./synthetic-story-motion.'+ext,import.meta.url));
    await addPhotos([{name:'motion.'+ext,mimeType:'video/'+ext,buffer:motion}],1);
    const motionEntry=p.locator('.moment-entry').first();
    const openMotion=()=>motionEntry.getByRole('button',{name:'查看视频 1'}).click();
    const {exercisePlaybackClock}=await import('./story-playback-flow.js');
    await exercisePlaybackClock({p,openMotion,capture});

  } finally {await ctx.close();}
}
