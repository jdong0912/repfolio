import { el, button, field, sheet, submit, confirmChange } from './ui.js';
import { maxBytes } from './model.js';
import { photoURLs } from './photos.js';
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
function viewer(group, start, current) {
  const p = sheet(group.gym_name || '瞬间', '关闭', 'view');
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
    else media.alt = (group.gym_name || '瞬间') + '照片';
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
      // Matched prints have flush edges. Keep the offset only for visibly different shapes.
      if (Math.min(a,b)/Math.max(a,b)<.9) grid.classList.add('moment-pair-staggered');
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
export function momentTimeline(current, commit) {
  const {data,media}=current(), urls=photoURLs();
  const section=el('section','moment-album');
  section.setAttribute('aria-label','瞬间');
  const plus=action('＋','添加瞬间',()=>editor(current,commit),'moment-add');
  section.append(el('div','moment-heading',el('h2','','瞬间'),plus));
  const groups=[...(data.moments??[])].sort((a,b)=>b.date.localeCompare(a.date)); // Stable insertion order on ties.
  const list=el('div','moment-timeline');
  for(const group of groups) {
    const time=el('time','',group.date.replaceAll('-','.'));time.dateTime=group.date;
    const meta=el('div','moment-meta',time);
    if(group.city) meta.append(el('span','moment-city',pin(),group.city));
    const edit=action('···','编辑这个瞬间',()=>editor(current,commit,group));
    const heading=el('div','moment-place',el('h3','',group.gym_name),edit);
    const grid=collage(group.items,(item,index)=>{
      const img=el('img');img.loading='lazy';img.decoding='async';img.width=item.width;img.height=item.height;img.alt='';
      img.src=urls.get(media.get(item.thumb));
      const b=action(img,'查看'+(isVideoMoment(item)?'视频':'照片')+' '+(index+1),()=>viewer(group,index,current),'moment-tile');
      if(isVideoMoment(item)) b.append(el('span','moment-play','▶'));
      return b;
    });
    if (!group.gym_name) meta.append(edit);
    list.append(el('article','moment-entry'+(group.gym_name?'':' moment-unplaced'),meta,...(group.gym_name?[heading]:[]),grid));
  }
  if(groups.length) section.append(list);
  return {section,destroy:()=>urls.release()};
}
