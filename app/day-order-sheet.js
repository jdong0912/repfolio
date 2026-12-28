import { button, el, guardTouchClick, sheet } from './ui.js';
import { gripIcon, orderGesture } from './list-order.js';
import { sessionRef } from './day-order.js';

// After a captured touch drag Chromium can deliver a full subsequent tap
// without its click. Only consume an actual single-finger tap on a button in
// this sheet after a touch drop; leave scrolling, mouse and keyboard native.
export function postDragTap(dialog,{active=()=>dialog.open,busy=()=>dialog.ariaBusy==='true',signal,oneShot=false}={}) {
  // Both engines can omit contextmenu for a stationary hold. Non-taps never
  // activate a sheet control, even if Chromium supplies a compatibility click.
  const shortTapMs = 350;
  let afterDrop = false, armed = false, tap;
  dialog.addEventListener('touchstart', e => {
    if (!afterDrop || !e.isTrusted) return;
    const repair = armed;
    armed = false; // One new gesture consumes the fallback, even when invalid.
    if(oneShot)afterDrop=false;
    if (e.touches.length !== 1 || e.changedTouches.length !== 1) {
      if (tap) tap.invalid = true;
      return;
    }
    const target = e.target.closest?.('button');
    const {clientX:x, clientY:y, identifier:id} = e.touches[0];
    tap = target && !target.disabled ? {target,x,y,id,repair,start:performance.now()} : null;
  }, {passive:true,signal});
  const matches = t => t?.identifier === tap.id && Math.hypot(t.clientX-tap.x,t.clientY-tap.y) <= 8;
  dialog.addEventListener('touchmove', e => {
    if (tap && e.isTrusted && (e.touches.length !== 1 || !matches(e.touches[0]))) tap.invalid = true;
  }, {passive:true,signal});
  for (const type of ['touchcancel','contextmenu','scroll']) dialog.addEventListener(type, () => {
    if (tap) tap.invalid = true;
    // An inline one-shot repair must not survive a cancelled contact: it
    // may never receive a matching touchend before the next real tap.
    if(oneShot&&type==='touchcancel')tap=null;
  }, {capture:true,signal});
  dialog.addEventListener('touchend', e => {
    if (!tap || !e.isTrusted) return;
    if (e.touches.length) { tap.invalid = true; return; }
    const point = e.changedTouches[0], {target,repair} = tap;
    const eligible = !tap.invalid && performance.now() - tap.start <= shortTapMs &&
      e.changedTouches.length === 1 && matches(point) && active() && !target.disabled &&
      !busy() && target.contains(document.elementFromPoint(point.clientX,point.clientY));
    const start = {clientX:tap.x, clientY:tap.y};
    tap = null;
    if (!e.cancelable || e.defaultPrevented || (eligible && !repair)) return;
    e.preventDefault();
    guardTouchClick(start);
    if (eligible) target.click();
  }, {passive:false,signal});
  return () => { afterDrop = armed = true; };
}

// The same dedicated grip/gesture as the plan and gym managers, but state
// belongs to the selected day's inline list. Each drop persists immediately;
// retaining live DOM nodes preserves focus and avoids a new scroll surface.
export function circleMinus(){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
  const path=document.createElementNS(svg.namespaceURI,'path');
  path.setAttribute('d','M12 21a9 9 0 1 0 0-18 9 9 0 1 0 0 18ZM7 12h10');svg.append(path);
  return svg;
}
export function mountDayManagement({cal,rows,header,sessions,caption,onOrder,onDelete,onChange,setBusy}) {
  const list=el('ol','day-inline-list gym-locations');
  const problem=el('p','day-inline-problem');problem.hidden=true;problem.setAttribute('role','alert');
  const live=el('span','gym-order-live');live.setAttribute('role','status');
  rows.append(list,problem,live);
  let working=false,current=[...sessions],touchGrip=false;
  const scope=new AbortController(),signal=scope.signal;
  const announce=text=>{live.textContent=text;};
  const active=()=>list.isConnected&&!cal.closest('[hidden]');
  const busy=value=>{
    working=value;setBusy(value);
    list.setAttribute('aria-busy',String(value));
    for(const control of list.querySelectorAll('button'))control.disabled=value;
  };
  const move=(row,next)=>typeof list.moveBefore==='function'?list.moveBefore(row,next):list.insertBefore(row,next);
  const refs=()=>[...list.children].map(row=>row.dataset.ref);
  async function place(row,next,handle,focus){
    if(working||!active()||row.nextElementSibling===next)return;
    const previous=row.nextElementSibling,expected=current.map(sessionRef);
    busy(true);problem.hidden=true;move(row,next);
    try{
      const order=refs();
      await onOrder(expected,order);
      const byRef=new Map(current.map(s=>[sessionRef(s),s]));
      current=order.map(ref=>byRef.get(ref));
      if(active()){
        onChange(current,false);
        announce('第 '+(order.indexOf(row.dataset.ref)+1)+' 项');
      }
    }catch(error){
      if(active()){move(row,previous);problem.textContent='排序未保存，原顺序已保留。'+error.message;problem.hidden=false;}
    }finally{
      busy(false);
      if(active()&&focus){handle.focus({preventScroll:true});row.scrollIntoView({block:'nearest'});}
    }
  }
  list.addEventListener('pointerdown',e=>{if(e.isPrimary)touchGrip=e.pointerType==='touch';},{signal});
  const armTap=postDragTap(cal.closest('#app')??cal,{active,busy:()=>working,signal,oneShot:true});
  const gesture=orderGesture({list,header,scroller:cal.closest('main')??cal,announce,
    place:(...args)=>{if(touchGrip)armTap();place(...args);},grip:'.gym-sort-grip',singleTouch:true,headerScrolls:true,enabled:()=>active()&&!working});
  for(const session of sessions){
    const erase=button(circleMinus(),()=>{
      if(working||!active())return;
      const cardio=session.cardio===true;
      const panel=sheet(cardio?'确认删除有氧':'确认删除训练');
      panel.body.append(el('p','copy',cardio?'将从本机删除「'+session.name+'」这次有氧记录。':'将删除「'+session.name+'」这次训练的所有动作和组。此操作无法撤销。'),
        button(cardio?'删除有氧':'删除训练',()=>panel.run(async()=>{
          if(working||!active())return;
          busy(true);
          try{
            await onDelete(session);
            current=current.filter(s=>sessionRef(s)!==sessionRef(session));
            panel.dialog.close();
            if(active())onChange(current,true);
          }finally{busy(false);}
        }),'danger primary'));
    },'day-inline-delete');
    erase.setAttribute('aria-label','删除「'+session.name+'」');
    const row=el('li','gym-sort-item day-inline-row',erase,caption(session));
    row.dataset.ref=sessionRef(session);
    if(sessions.length>1){
      const nudge=delta=>{
        const adjacent=delta<0?row.previousElementSibling:row.nextElementSibling;
        if(adjacent)place(row,delta<0?adjacent:adjacent.nextElementSibling,grip,true);
      };
      const grip=button(gripIcon(),()=>{
        if(working||gesture.takeClick())return;
        const menu=sheet('移动训练记录','取消','menu');
        for(const [delta,text,neighbor] of [[-1,'向上移',row.previousElementSibling],[1,'向下移',row.nextElementSibling]]){
          const control=button(text,()=>{menu.dialog.close();nudge(delta);},'menu');
          control.disabled=!neighbor;menu.body.append(control);
        }
      },'gym-sort-grip');
      grip.setAttribute('aria-label','调整 '+session.name+' 的顺序');
      grip.onkeydown=e=>{if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();nudge(e.key==='ArrowUp'?-1:1);}};
      row.append(grip);
    }else row.classList.add('day-inline-single');
    list.append(row);
  }
  return ()=>{gesture.dispose();scope.abort();};
}
