import { el, button, field, sheet, submit, confirmChange } from './ui.js';
import { maxBytes } from './model.js';
import { photoURLs, mediaBlob } from './photos.js';
import { gymDisplayOrder } from './gym-order.js';
import { localWorkoutDate } from './workout-model.js';
import { writeMoment, deleteMoment, isVideoMoment, momentVenue } from './moment-model.js';
import { displayMediaSize } from './capacity-overview.js';
import { prepareMomentBatch } from './moment-media.js';

function action(symbol, label, fn, cls = 'moment-tool') {
  const b = button(symbol, fn, cls);
  b.setAttribute('aria-label', label); return b;
}
function pin() {
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns,'svg'), p = document.createElementNS(ns,'path');
  svg.setAttribute('viewBox','0 0 16 18'); svg.setAttribute('aria-hidden','true');
  p.setAttribute('d','M8 16s5-5.9 5-9A5 5 0 0 0 3 7c0 3.1 5 9 5 9Zm0-6.9a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z');
  svg.append(p); return svg;
}
function soundGlyph() {
  const ns='http://www.w3.org/2000/svg', svg=document.createElementNS(ns,'svg');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
  for(const [cls,d] of [['','M11 5 6 9H3v6h3l5 4V5Z'],['moment-sound-on','M15 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12'],['moment-sound-off','m15 10 5 5m0-5-5 5']]){
    const path=document.createElementNS(ns,'path');if(cls)path.setAttribute('class',cls);
    path.setAttribute('d',d);svg.append(path);
  }
  return svg;
}
function viewer(group, start, current) {
  const p = sheet(group.gym_name || '瞬间', '关闭', 'view');
  p.dialog.classList.add('moment-viewer');
  const total=group.items.length, listeners=new AbortController(), options={signal:listeners.signal};
  let at=start, active=null, press=null, navClickGuard=null, suppressPhotoClickUntil=0, pageInactive=false;
  const inactive=()=>document.hidden||pageInactive;
  // Segments describe the selected item, not elapsed playback or visited items.
  const segments=group.items.map(()=>el('span','moment-story-segment'));
  const progress=el('div','moment-story-progress',...segments);
  progress.style.setProperty('--segments',total);progress.setAttribute('aria-hidden','true');
  const status=el('span','moment-story-status');status.setAttribute('role','status');
  const stage=el('div','moment-stage'), surface=el('div','moment-surface');
  function navigation(symbol,label,step,cls) {
    const icon=el('span','',symbol);icon.setAttribute('aria-hidden','true');
    return action(icon,label,()=>move(step),'moment-nav '+cls);
  }
  const prev=navigation('‹','上一张',-1,'moment-prev'), next=navigation('›','下一张',1,'moment-next');
  const sound=action(soundGlyph(),'开启声音',()=>{
    const session=active;
    if(!session?.video || session.failed || inactive()) return;
    session.node.muted=!session.node.muted;syncSound(session);
  },'moment-sound');
  sound.hidden=true;
  const stamp=el('time','',group.date.replaceAll('-','.'));stamp.dateTime=group.date;
  const controls=el('div','moment-controls',prev,stamp,next);
  controls.toggleAttribute('data-single',total===1);
  p.dialog.prepend(progress);p.dialog.querySelector('.bar-tools').prepend(sound);
  stage.append(surface);
  p.body.append(stage,controls,status);

  // Keep the largest naturally contained video. Navigation stays in the
  // fixed date row for every item and never overlays native media controls.
  function layout() {
    const item=group.items[at];
    if(!isVideoMoment(item))return;
    const w=stage.clientWidth,h=stage.clientHeight;
    if(!w||!h)return;
    const ratio=item.width/item.height, width=Math.min(w,h*ratio),height=width/ratio;
    stage.style.setProperty('--story-video-width',width+'px');
    stage.style.setProperty('--story-video-height',height+'px');
  }
  const resize=new ResizeObserver(layout);resize.observe(stage);
  function live(session) {return active===session && p.dialog.open;}
  function localURL(session,blob) {
    const url=URL.createObjectURL(blob);session.urls.push(url);return url;
  }
  function release() {
    const session=active;active=null;
    if(!session)return;
    session.events.abort();stopClock(session);
    if(session.video) {
      const node=session.node;
      node.muted=true;node.pause();node.removeAttribute('src');node.removeAttribute('poster');node.load();
    }
    for(const url of session.urls)URL.revokeObjectURL(url);
    surface.replaceChildren();
  }
  function syncSound(session) {
    if(!live(session) || !session.video)return;
    sound.dataset.muted=String(session.node.muted);
    sound.setAttribute('aria-label',session.node.muted?'开启声音':'关闭声音');
    sound.hidden=session.failed;
  }
  function stopClock(session) {
    if(session.timer!==null){clearInterval(session.timer);session.timer=null;}
    session.awaiting=false;
  }
  function resetClock(session) {
    session.clockTime=session.node.currentTime;
    session.clockAt=performance.now();session.seekAt=null;
  }
  function nativeFace(session) {
    if(session.poster)session.poster.hidden=true;
    session.manual.hidden=true;session.error.hidden=true;
  }
  function manualFace(session) {
    if(session.poster)session.poster.hidden=false;
    session.manual.hidden=false;
  }
  function fail(session,message,retry=false) {
    if(!live(session)||session.failed)return;
    session.failed=true;session.attempt++;session.ownPause=false;session.recovering=false;stopClock(session);
    if(session.video) {
      // The media engine may still report playing even after a decoder stall.
      // Stop and detach that exact source before exposing a fresh-source retry.
      session.node.muted=true;session.node.pause();session.node.hidden=true;
      session.node.removeAttribute('src');session.node.load();
      if(session.poster)session.poster.hidden=false;
      session.retryFresh=retry;session.manual.hidden=!retry;
      if(retry) {
        session.manual.textContent='↻ 重试播放';
        session.manual.setAttribute('aria-label','重试播放视频');
      }
      syncSound(session);
    } else if(session.node)session.node.hidden=true;
    session.error.textContent=message;session.error.hidden=false;
  }
  function sampleClock(session) {
    if(!live(session)||session.failed||inactive()||session.suspended){stopClock(session);return;}
    const node=session.node, now=performance.now(), time=node.currentTime;
    // No story timer: an ended video stays on the current item.
    if(node.ended||(Number.isFinite(node.duration)&&node.duration>0&&time>=node.duration-.05)){
      stopClock(session);return;
    }
    if(node.paused&&!session.awaiting&&!session.recovering){stopClock(session);return;}
    if(node.seeking) {
      if(session.seekAt===null)session.seekAt=now;
      // Give native seeking time, never restart underneath an active scrub.
      if(now-session.seekAt>=7000)fail(session,'视频跳转未完成',true);
      return;
    }
    if(session.seekAt!==null){resetClock(session);return;}
    if(Number.isFinite(time)&&Math.abs(time-session.clockTime)>.04) {
      // A real clock change, not play()/playing, proves the pipeline moved.
      session.clockTime=time;session.clockAt=now;session.awaiting=false;
      return;
    }
    const stalled=node.readyState>=2, maxWait=stalled?3000:6000;
    if(now-session.clockAt<maxWait)return;
    // WebKit can report unpaused/playing with no clock movement and no events.
    // Retry once only, while still visible and intended to play. Never restart
    // slow initial buffering, a paused user, an ended clip, or a native seek.
    if(stalled&&!node.paused&&!session.retried) {
      session.retried=true;session.recovering=true;session.ownPause=true;node.pause();play(session,true);
    } else fail(session,stalled?'视频播放停滞':'视频加载未完成',true);
  }
  function watchClock(session,awaiting=false) {
    session.awaiting=awaiting;resetClock(session);
    if(session.timer===null)session.timer=setInterval(()=>sampleClock(session),250);
  }
  function play(session,recovering=false) {
    if(!live(session)||session.failed||inactive())return;
    const node=session.node, attempt=++session.attempt;
    session.suspended=false;session.recovering=recovering;
    if(!recovering)session.retried=false;
    // Let the native poster and first frame render without a separate overlay
    // obscuring the video. A missing frame callback is NOT playback failure.
    nativeFace(session);watchClock(session,true);
    let result;
    try {result=node.play();}catch(error){result=Promise.reject(error);}
    Promise.resolve(result).then(()=>{
      if(!live(session)||session.failed||inactive()||session.suspended){node.pause();return;}
      // A resolved play promise is not proof of clock advancement.
    },()=>{
      if(!live(session)||session.failed||session.attempt!==attempt||session.suspended)return;
      if(node.error||recovering)fail(session,node.error?'当前设备无法播放此视频':'视频播放停滞',true);
      else {stopClock(session);session.recovering=false;manualFace(session);}
    });
  }
  function paint(fresh=false) {
    const moveFocus=surface.contains(document.activeElement)||document.activeElement===sound;
    release();sound.hidden=true;
    const item=group.items[at], media=current().media, video=isVideoMoment(item);
    let file, readFailed=false;
    try { file=mediaBlob(media.get(item.path)); } catch { readFailed=true; }
    const session={video:false,node:null,poster:null,manual:null,error:el('p','moment-play-error'),
      events:new AbortController(),urls:[],attempt:0,suspended:false,failed:false,
      timer:null,awaiting:false,retried:false,recovering:false,ownPause:false,retryFresh:false,clockTime:0,clockAt:0,seekAt:null};
    active=session;session.error.hidden=true;session.error.setAttribute('role','status');
    const eventOptions={signal:session.events.signal};
    const listen=(node,type,fn)=>node.addEventListener(type,fn,eventOptions);
    stage.dataset.kind=video?'video':'photo';
    segments.forEach((segment,index)=>segment.toggleAttribute('data-current',index===at));
    status.textContent='第 '+(at+1)+' 项，共 '+total+' 项';
    prev.setAttribute('aria-disabled',String(at===0));next.setAttribute('aria-disabled',String(at===total-1));
    prev.tabIndex=at===0?-1:0;next.tabIndex=at===total-1?-1:0;
    layout();
    if(video) {
      const poster=media.get(item.thumb);
      const node=el('video','moment-video');
      session.node=node;session.video=true;
      node.controls=true;node.playsInline=true;node.muted=true;node.defaultMuted=true;node.preload='auto';
      node.width=item.width;node.height=item.height;node.setAttribute('aria-label',(group.gym_name||'瞬间')+'视频');
      if(poster) {
        const url=localURL(session,poster);
        node.poster=url;
        session.poster=el('img','moment-poster');session.poster.alt='';session.poster.hidden=true;
        session.poster.width=item.width;session.poster.height=item.height;session.poster.src=url;
      }
      // A fresh-node retry stays within this item and executes synchronously
      // inside the user's activation (no await between the tap and play()).
      session.manual=button('▶ 播放',()=>{
        if(!live(session)||inactive())return;
        if(session.retryFresh)paint(true);else play(session);
      },'moment-manual-play');
      session.manual.hidden=true;session.manual.setAttribute('aria-label','播放视频');
      const fallback=el('div','moment-video-fallback',session.error,session.manual);
      surface.append(node,...(session.poster?[session.poster]:[]),fallback);
      listen(node,'volumechange',()=>syncSound(session));
      listen(node,'error',()=>fail(session,'当前设备无法播放此视频',Boolean(file)));
      listen(node,'timeupdate',()=>{if(session.timer!==null)sampleClock(session);});
      listen(node,'seeking',()=>{if(session.timer!==null)session.seekAt=performance.now();});
      listen(node,'seeked',()=>{if(session.timer!==null)resetClock(session);});
      listen(node,'ended',()=>stopClock(session));
      listen(node,'pause',()=>{
        if(session.ownPause){session.ownPause=false;return;}
        if(!node.paused)return;
        session.recovering=false;session.attempt++;stopClock(session);
      });
      // A native user action is permitted after backgrounding, but a queued
      // engine play event with no input may never restart a hidden/suspended clip.
      for(const event of ['pointerdown','click','keydown'])listen(node,event,()=>{
        if(!inactive()){session.suspended=false;session.ownPause=false;session.recovering=false;}
      });
      listen(node,'play',()=>{
        if(!live(session)||session.failed||inactive()||session.suspended){node.pause();return;}
        session.recovering=false;session.ownPause=false;session.awaiting=false;nativeFace(session);
        if(session.timer===null){session.retried=false;watchClock(session);}
      });
      listen(node,'playing',()=>{
        if(!live(session)||session.failed||inactive()||session.suspended){node.pause();return;}
        if(!node.paused&&session.timer===null)watchClock(session);
      });
      syncSound(session);
      if(file) {
        node.src=localURL(session,file);
        if(fresh)node.load();
        if(inactive())manualFace(session);else play(session);
      } else fail(session,readFailed?'暂无法读取此媒体，请重新打开后再试':'未找到此媒体');
    } else {
      const node=el('img','moment-photo');session.node=node;
      node.alt=(group.gym_name||'瞬间')+'照片';node.width=item.width;node.height=item.height;
      surface.append(node,session.error);
      listen(node,'error',()=>fail(session,'当前设备无法显示此媒体'));
      if(file)node.src=localURL(session,file);
      else fail(session,readFailed?'暂无法读取此媒体，请重新打开后再试':'未找到此媒体');
    }
    if(moveFocus||[prev,next].some(b=>document.activeElement===b&&b.tabIndex===-1))p.heading.focus({preventScroll:true});
  }
  function move(step) {
    const to=at+step;
    if(p.dialog.open && to>=0 && to<total){at=to;paint();}
  }
  // The footer buttons are always in the same place. Photo half-screen
  // taps and horizontal swipes also work directly on the photo stage.
  // Video-stage events remain entirely native.
  const navTarget=e=>e.target?.closest?.('.moment-nav');
  const onStage=e=>stage.contains(e.target);
  const photoTarget=e=>stage.dataset.kind==='photo'&&onStage(e);
  // Some mobile engines dispatch a complete tap but withhold its compatibility
  // click. Activate a valid footer touch on release, then consume only that
  // same button's duplicate click; mouse/keyboard keep native activation.
  function guardNav(button,e) {
    navClickGuard={button,id:e.pointerId,x:e.clientX,y:e.clientY,until:performance.now()+600};
  }
  function cancelPress(e) {
    if(press?.nav)guardNav(press.nav,{pointerId:press.id,clientX:press.x,clientY:press.y});
    if(press?.photo||photoTarget(e)||performance.now()<suppressPhotoClickUntil)suppressPhotoClickUntil=performance.now()+600;
    press=null;
  }
  p.dialog.addEventListener('pointerdown',e=>{
    if(!e.isPrimary){cancelPress(e);return;}
    navClickGuard=null;suppressPhotoClickUntil=0;press=null;
    const nav=navTarget(e), photo=photoTarget(e);
    if(e.button===0 && (nav||photo))press={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false,started:performance.now(),photo,nav};
  },{...options,capture:true,passive:true});
  p.dialog.addEventListener('pointermove',e=>{
    if(press?.id===e.pointerId && Math.hypot(e.clientX-press.x,e.clientY-press.y)>8)press.moved=true;
  },{...options,passive:true});
  p.dialog.addEventListener('pointerup',e=>{
    if(press?.id!==e.pointerId)return;
    const {x,y,moved,started,photo,nav}=press;press=null;
    const dx=e.clientX-x,dy=e.clientY-y,dragged=moved||Math.hypot(dx,dy)>8;
    if(nav) {
      const inside=nav.contains(document.elementFromPoint(e.clientX,e.clientY));
      if(e.pointerType==='touch'||dragged||!inside)guardNav(nav,e);
      if(e.pointerType==='touch'&&!dragged&&inside&&nav.getAttribute('aria-disabled')!=='true')move(nav===prev?-1:1);
      return;
    }
    if(photo&&(dragged||performance.now()-started>700))suppressPhotoClickUntil=performance.now()+600;
    if(photo&&Math.abs(dx)>42&&Math.abs(dx)>Math.abs(dy)*1.6)move(dx<0?1:-1);
  },{...options,capture:true,passive:true});
  p.dialog.addEventListener('pointercancel',cancelPress,{...options,passive:true});
  p.dialog.addEventListener('click',e=>{
    if(e.detail===0)return;
    const guard=navClickGuard;
    const duplicate=guard&&navTarget(e)===guard.button&&performance.now()<guard.until&&
      (e.pointerId===guard.id||Math.hypot(e.clientX-guard.x,e.clientY-guard.y)<=24);
    if(duplicate||(onStage(e)&&performance.now()<suppressPhotoClickUntil)){
      e.preventDefault();e.stopImmediatePropagation();navClickGuard=null;suppressPhotoClickUntil=0;return;
    }
    if(photoTarget(e)) {
      const r=stage.getBoundingClientRect();
      move(e.clientX<r.left+r.width/2?-1:1);
    }
  },{...options,capture:true});
  p.dialog.addEventListener('keydown',e=>{
    if(e.defaultPrevented||e.target?.closest?.('video')||e.altKey||e.ctrlKey||e.metaKey)return;
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();move(e.key==='ArrowLeft'?-1:1);}
  },options);
  function pauseForBackground() {
    press=null;navClickGuard=null;suppressPhotoClickUntil=0;
    const session=active;
    if(!session?.video||session.failed)return;
    session.suspended=true;session.attempt++;session.recovering=false;session.ownPause=false;stopClock(session);
    session.node.muted=true;session.node.pause();session.manual.hidden=false;
    syncSound(session);
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pauseForBackground();},options);
  window.addEventListener('pagehide',()=>{pageInactive=true;pauseForBackground();},options);
  window.addEventListener('pageshow',()=>{pageInactive=false;},options);
  p.dialog.addEventListener('close',()=>{listeners.abort();resize.disconnect();release();},{once:true});
  paint();
}
function editor(current, commit, original = null) {
  const state = current(), draft = original ? structuredClone(original) :
    {id:crypto.randomUUID(),date:localWorkoutDate(),gym_id:null,gym_name:'',city:'',items:[]};
  const p = sheet(original ? '编辑瞬间' : '添加瞬间'); p.dialog.classList.add('moment-editor');
  const date = el('input'); date.type='date'; date.required=true; date.value=draft.date;
  const gym = el('select'); gym.setAttribute('aria-label','健身房');
  const venues = gymDisplayOrder(state.data);
  gym.append(new Option('不标记地点',''));
  for(const g of venues) gym.append(new Option(g.name,g.id));
  if (draft.gym_id && !venues.some(g=>g.id===draft.gym_id)) gym.append(new Option(draft.gym_name,draft.gym_id));
  gym.value = draft.gym_id || '';
  const files = new Map(), urls=photoURLs(), strip = el('div','moment-edit-strip');
  const picker = el('input'); picker.type='file'; picker.multiple=true;
  picker.accept='image/jpeg,image/png,image/webp,image/heic,image/heif,image/avif,.heic,.heif,video/mp4,video/quicktime,video/webm,.mov'; picker.hidden=true;
  const choose=button('＋ 添加照片或视频',()=>picker.click(),'moment-pick');
  const help=el('p','moment-limits','单个文件最多 24 MB · 大图按需缩至 2560 px · 视频最长 2 分钟');
  function draw() {
    strip.replaceChildren();
    draft.items.forEach((item,index)=>{
      const preview=files.get(item.thumb) ?? state.media.get(item.thumb);
      const media=files.get(item.path) ?? state.media.get(item.path);
      const thumb=el('img');thumb.alt='';thumb.src=urls.get(preview);
      const figure=el('figure','moment-edit-media',thumb);
      if (media && preview) {
        const value=displayMediaSize(media.size+preview.size);
        const caption=el('figcaption','moment-media-size',value);
        caption.setAttribute('aria-label','占用 '+value+'，含预览');
        figure.append(caption);
      }
      function swap(step) {
        [draft.items[index],draft.items[index+step]]=[draft.items[index+step],draft.items[index]];
        draw(); strip.children[index+step]?.querySelector(step===1?'.moment-later':'.moment-earlier')?.focus();
      }
      const a=action('‹','前移第 '+(index+1)+' 项',()=>swap(-1),'moment-earlier');
      const b=action('›','后移第 '+(index+1)+' 项',()=>swap(1),'moment-later');
      a.disabled=index===0;b.disabled=index===draft.items.length-1;
      const remove=action('×','移除第 '+(index+1)+' 项',()=>{draft.items.splice(index,1);files.delete(item.path);files.delete(item.thumb);draw();});
      strip.append(el('div','moment-edit-row',figure,el('span','',isVideoMoment(item)?'视频':'照片'),a,b,remove));
    });
  }
  picker.onchange=()=>{
    const selected=[...picker.files];picker.value='';
    if (!selected.length) return;
    p.run(async()=>{
      // Reject the entire selection on any failure, retaining the existing draft.
      const removed=new Set((original?.items ?? []).filter(i=>!draft.items.some(j=>j.path===i.path)).flatMap(i=>[i.path,i.thumb]));
      const used=[...state.media,...files].reduce((a,[k,f])=>a+(removed.has(k)?0:f.size),0);
      const prepared=await prepareMomentBatch(selected,maxBytes-used,()=>p.dialog.open);
      if (!prepared) return;
      for(const {item,files:blobs} of prepared){draft.items.push(item);for(const [k,v] of blobs) files.set(k,v);}
      draw();
    });
  };
  submit(p,[el('div','moment-edit-fields',field('日期',date),field('健身房',gym)),strip,picker,choose,help],async()=>{
    draft.date=date.value;
    Object.assign(draft,momentVenue(original,gym.value,venues));
    await commit((d,m)=>writeMoment(d,m,original,draft,files)); p.dialog.close();
  });
  if(original) p.body.append(button('删除这个瞬间',()=>confirmChange('这组照片和视频将从瞬间移除，其他记录不受影响','删除瞬间',async()=>{
    await commit(d=>deleteMoment(d,original)); document.querySelector('dialog[open]:last-of-type')?.close();p.dialog.close();
  }),'menu danger'));
  p.dialog.addEventListener('close',()=>{urls.release();files.clear();},{once:true});draw();
}
function collage(items, tile) {
  const root=el('div','moment-collage');
  const ratio = i => items[i].width / items[i].height;
  function band(n, i, kind = 'n' + n) {
    const grid = el('div','moment-grid moment-' + kind);
    if (n === 2) {
      const a=ratio(i), b=ratio(i+1);
      grid.style.gridTemplateColumns=a+'fr '+b+'fr';
      // The natural widths differ with aspect ratio; a same-row pair starts
      // on one baseline instead of adding a decorative top margin.
    }
    if (n === 3) {
      const a=ratio(i), b=ratio(i+1), c=ratio(i+2), side=b*c/(b+c);
      grid.style.aspectRatio=String(a+side);
      grid.style.gridTemplateColumns=a+'fr '+side+'fr';
      grid.style.gridTemplateRows=c+'fr '+b+'fr';
    }
    for(let j=0;j<n;j++) grid.append(tile(items[i+j],i+j));
    root.append(grid);
  }
  // Fit the editorial template to the photographs, not the reverse.
  // The stacked column's natural aspect is the harmonic sum b*c/(b+c).
  for (let i=0;i<items.length;) {
    const left=items.length-i, a=ratio(i), b=left>1?ratio(i+1):0, c=left>2?ratio(i+2):0;
    if (left>=3 && left!==4) {
      const side=b*c/(b+c), split=a/(a+side), heightSplit=c/(b+c);
      if(split>=.38 && split<=.73 && heightSplit>=.28 && heightSplit<=.72 &&
        a+side>=.78 && a+side<=2.6) {band(3,i);i+=3;continue;}
    }
    // A panorama next to a narrow portrait otherwise leaves a tall empty hole.
    // Keep extreme formats full, and let shorts/portraits breathe at a smaller width.
    if(left>=2 && Math.min(a,b)/Math.max(a,b)>=.53 && a+b>=.9 && a+b<=3.7) {
      band(2,i);i+=2;
    } else {band(1,i,a<.5?'slim':a<.72?'portrait':'n1');i++;}
  }
  return root;
}
export function momentTimeline(current, commit, { groups: selection = null, readOnly = false } = {}) {
  const {data,media}=current(), urls=photoURLs();
  // The gym detail supplies an exact group selection and explicitly read-only mode.
  // Both entry points use this same timeline, collage and viewer.
  const editable=!readOnly;
  const section=el('section','moment-album');
  section.setAttribute('aria-label','瞬间');
  if(editable) {
    const plus=action('＋','添加瞬间',()=>editor(current,commit),'moment-add');
    section.append(el('div','moment-heading',el('h2','','瞬间'),plus));
  }
  const groups=[...(selection??(readOnly?[]:data.moments??[]))].sort((a,b)=>b.date.localeCompare(a.date)); // Stable insertion order on ties.
  const list=el('div','moment-timeline');
  for(const group of groups) {
    // Keep the full date in reading order. Journey lifts the day above
    // the month only when there is a venue to set alongside it.
    const date=group.date.replaceAll('-','.');
    const time=editable && group.gym_name
      ? el('time','',date.slice(0,7),el('span','','.'),el('strong','',date.slice(8)))
      : el('time','',date);
    time.dateTime=group.date;
    const meta=el('div','moment-meta',time);
    if(group.city) meta.append(el('span','moment-city',pin(),group.city));
    const edit=editable ? [action('···','编辑这个瞬间',()=>editor(current,commit,group))] : [];
    const heading=el('div','moment-place',el('h3','',group.gym_name),...edit);
    const grid=collage(group.items,(item,index)=>{
      const img=el('img');img.loading='lazy';img.decoding='async';img.width=item.width;img.height=item.height;img.alt='';
      img.src=urls.get(media.get(item.thumb));
      const b=action(img,'查看'+(isVideoMoment(item)?'视频':'照片')+' '+(index+1),()=>viewer(group,index,current),'moment-tile');
      if(editable) b.style.setProperty('--media-ratio', item.width / item.height);
      if(isVideoMoment(item)) b.append(el('span','moment-play','▶'));
      return b;
    });
    if (!group.gym_name) meta.append(...edit);
    list.append(el('article','moment-entry'+(group.gym_name?'':' moment-unplaced'),meta,...(group.gym_name?[heading]:[]),grid));
  }
  if(groups.length) section.append(list);
  return {section,destroy:()=>urls.release()};
}
