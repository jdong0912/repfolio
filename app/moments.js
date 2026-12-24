import { el, button, field, sheet, submit, confirmChange } from './ui.js';
import { photoURLs } from './photos.js';
import { gymDisplayOrder } from './gym-order.js';
import { localWorkoutDate } from './workout-model.js';
import { writeMoment, deleteMoment, isVideoMoment } from './moment-model.js';
import { prepareMoment } from './moment-media.js';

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
function viewer(group, start, current) {
  const p = sheet(group.gym_name || '回忆', '关闭', 'view');
  p.dialog.classList.add('moment-viewer');
  let at = start, media, url, down;
  const stage = el('div','moment-stage');
  const prev = action('‹','上一张',() => move(-1)), next = action('›','下一张',() => move(1));
  const stamp = el('time','', group.date.replaceAll('-','.'));
  const controls = el('div','moment-controls',prev,stamp,next);
  function release() {
    if (media?.tagName === 'VIDEO') {media.pause(); media.removeAttribute('src'); media.load();}
    if (url) URL.revokeObjectURL(url); url = null;
  }
  function paint() {
    release();
    const item = group.items[at], file = current().media.get(item.path);
    if (!file) { stage.textContent = '未找到此媒体'; return; }
    const video = isVideoMoment(item);
    media = el(video ? 'video' : 'img');
    if (video) {media.controls = true; media.playsInline = true; media.preload = 'metadata';}
    else media.alt = (group.gym_name || '回忆') + '照片';
    media.onerror = () => { if (p.dialog.open && stage.contains(media)) stage.append(el('p','moment-play-error','当前设备无法显示此媒体')); };
    url = URL.createObjectURL(file); media.src = url; stage.replaceChildren(media);
    prev.disabled = at === 0; next.disabled = at === group.items.length - 1;
  }
  function move(n) {const to=at+n; if(to >= 0 && to < group.items.length) {at=to;paint();}}
  stage.addEventListener('touchstart', e => {
    down = e.touches.length === 1 && e.target.tagName !== 'VIDEO' ? [e.touches[0].clientX,e.touches[0].clientY] : null;
  }, {passive:true});
  stage.addEventListener('touchcancel', () => {down = null;});
  stage.addEventListener('touchend', e => {
    if (!down || e.touches.length || e.changedTouches.length !== 1) {down=null; return;}
    const x=e.changedTouches[0].clientX-down[0], y=e.changedTouches[0].clientY-down[1]; down=null;
    if(Math.abs(x)>42 && Math.abs(x)>Math.abs(y)*1.6) move(x<0?1:-1);
  },{passive:true});
  p.dialog.addEventListener('keydown',e=>{if(e.target.tagName === 'VIDEO') return;
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();move(e.key==='ArrowLeft'?-1:1);}});
  p.dialog.addEventListener('close', release,{once:true}); p.body.append(stage,controls); paint();
}
function editor(current, commit, original = null) {
  const state = current(), draft = original ? structuredClone(original) :
    {id:crypto.randomUUID(),date:localWorkoutDate(),gym_id:null,gym_name:'',city:'',items:[]};
  const p = sheet(original ? '编辑回忆' : '添加回忆'); p.dialog.classList.add('moment-editor');
  const date = el('input'); date.type='date'; date.required=true; date.value=draft.date;
  const gym = el('select');
  const venues = gymDisplayOrder(state.data);
  gym.append(new Option('不标记地点',''));
  for(const g of venues) gym.append(new Option(g.name,g.id));
  if (draft.gym_id && !venues.some(g=>g.id===draft.gym_id)) gym.append(new Option(draft.gym_name,draft.gym_id));
  gym.value = draft.gym_id || '';
  const files = new Map(), urls=photoURLs(), strip = el('div','moment-edit-strip');
  const picker = el('input'); picker.type='file'; picker.multiple=true;
  picker.accept='image/jpeg,image/png,image/webp,image/heic,image/heif,image/avif,.heic,.heif,video/mp4,video/quicktime,video/webm,.mov'; picker.hidden=true;
  const choose=button('＋ 添加照片或视频',()=>picker.click(),'moment-pick');
  const help=el('p','moment-limits','单个文件最多 24 MB · 视频最长 2 分钟');
  function draw() {
    strip.replaceChildren();
    draft.items.forEach((item,index)=>{
      const thumb=el('img');thumb.alt='';thumb.src=urls.get(files.get(item.thumb) ?? state.media.get(item.thumb));
      function swap(step) {
        [draft.items[index],draft.items[index+step]]=[draft.items[index+step],draft.items[index]];
        draw(); strip.children[index+step]?.querySelector(step===1?'.moment-later':'.moment-earlier')?.focus();
      }
      const a=action('‹','前移第 '+(index+1)+' 项',()=>swap(-1),'moment-earlier');
      const b=action('›','后移第 '+(index+1)+' 项',()=>swap(1),'moment-later');
      a.disabled=index===0;b.disabled=index===draft.items.length-1;
      const remove=action('×','移除第 '+(index+1)+' 项',()=>{draft.items.splice(index,1);files.delete(item.path);files.delete(item.thumb);draw();});
      strip.append(el('div','moment-edit-row',thumb,el('span','',isVideoMoment(item)?'视频':'照片'),a,b,remove));
    });
  }
  picker.onchange=()=>{
    const selected=[...picker.files];picker.value='';
    if (!selected.length) return;
    p.run(async()=>{
      // Reject the entire selection on any failure, retaining the existing draft.
      const removed=new Set((original?.items ?? []).filter(i=>!draft.items.some(j=>j.path===i.path)).flatMap(i=>[i.path,i.thumb]));
      const used=[...state.media,...files].reduce((a,[k,f])=>a+(removed.has(k)?0:f.size),0);
      if (used+selected.reduce((a,f)=>a+f.size,0)>64*1024*1024) throw new Error('超出完整备份的 64 MB 容量，请减少媒体或缩短视频');
      const prepared=[];
      for(const file of selected) prepared.push(await prepareMoment(file));
      if (!p.dialog.open) return;
      for(const {item,files:blobs} of prepared){draft.items.push(item);for(const [k,v] of blobs) files.set(k,v);}
      draw();
    });
  };
  submit(p,[el('div','moment-edit-fields',field('日期',date),field('健身房',gym)),strip,picker,choose,help],async()=>{
    draft.date=date.value;
    const g=venues.find(v=>v.id===gym.value);
    draft.gym_id=gym.value || null;draft.gym_name=g?.name ?? (gym.value ? original?.gym_name ?? '' : '');
    draft.city=g?.city ?? (gym.value ? original?.city ?? '' : '');
    await commit((d,m)=>writeMoment(d,m,original,draft,files)); p.dialog.close();
  });
  if(original) p.body.append(button('删除这组回忆',()=>confirmChange('这组照片和视频将从回忆录移除，其他记录不受影响','删除回忆',async()=>{
    await commit(d=>deleteMoment(d,original)); document.querySelector('dialog[open]:last-of-type')?.close();p.dialog.close();
  }),'menu danger'));
  p.dialog.addEventListener('close',()=>{urls.release();files.clear();},{once:true});draw();
}
function collage(items, tile) {
  const root=el('div','moment-collage');
  for(let i=0;i<items.length;){
    const left=items.length-i;
    // Avoid a dangling singleton: four is two pairs. Never reorder media.
    const n=left===4?2:Math.min(3,left);
    const pairStack=n===2 && items.slice(i,i+2).every(x=>x.width/x.height>1.48);
    const grid=el('div','moment-grid moment-n'+n+(pairStack?' moment-pair-stack':''));
    for(let j=0;j<n;j++) grid.append(tile(items[i+j],i+j));
    root.append(grid);i+=n;
  }
  return root;
}
export function momentTimeline(current, commit) {
  const {data,media}=current(), urls=photoURLs();
  const section=el('section','moment-album');
  section.setAttribute('aria-label','回忆录');
  const plus=action('＋','添加回忆',()=>editor(current,commit),'moment-add');
  section.append(el('div','moment-heading',el('h2','','回忆录'),plus));
  const groups=[...(data.moments??[])].sort((a,b)=>b.date.localeCompare(a.date)); // Stable insertion order on ties.
  const list=el('div','moment-timeline');
  for(const group of groups) {
    const time=el('time','',group.date.replaceAll('-','.'));time.dateTime=group.date;
    const meta=el('div','moment-meta',time);
    if(group.city) meta.append(el('span','moment-city',pin(),group.city));
    const edit=action('···','编辑这组回忆',()=>editor(current,commit,group));
    const heading=el('div','moment-place',el('h3','',group.gym_name),edit);
    const grid=collage(group.items,(item,index)=>{
      const img=el('img');img.loading='lazy';img.decoding='async';img.width=item.width;img.height=item.height;img.alt='';
      img.src=urls.get(media.get(item.thumb));
      const b=action(img,'查看'+(isVideoMoment(item)?'视频':'照片')+' '+(index+1),()=>viewer(group,index,current),'moment-tile');
      if(isVideoMoment(item)) b.append(el('span','moment-play','▶'));
      return b;
    });
    list.append(el('article','moment-entry',meta,heading,grid));
  }
  if(groups.length) section.append(list);
  return {section,destroy:()=>urls.release()};
}
