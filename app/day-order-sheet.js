import { button, el, guardTouchClick, sheet } from './ui.js';
import { gripIcon, orderGesture } from './list-order.js';
import { recordFacts } from './workout-calendar.js';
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

// All moves are local to this protected sheet until the user taps Done.
export function openDayOrder(sessions, label, save) {
  const panel = sheet('当天训练顺序');
  const list = el('ol', 'day-order-list gym-locations');
  const live = el('span', 'gym-order-live');
  live.setAttribute('aria-live', 'polite');
  const announce = text => { live.textContent = text; };
  const expected = sessions.map(sessionRef);
  const refs = () => [...list.children].map(row => row.dataset.ref);
  const done = button('完成', () => panel.run(async () => {
    const order = refs();
    if (order.some((ref, i) => ref !== expected[i])) await save(expected, order);
    panel.dialog.close();
  }), 'accent');
  const bar = panel.heading.closest('.bar');
  bar.querySelector('.bar-tools').append(done);
  panel.body.append(el('p', 'hint', label), list, live);
  function place(row, next, handle, focus) {
    if (row.nextElementSibling === next) return;
    list.insertBefore(row, next);
    if (focus) {
      handle.focus({preventScroll:true});
      row.scrollIntoView({block:'nearest'});
    }
    announce(row.firstElementChild.textContent + '，第 ' + (refs().indexOf(row.dataset.ref) + 1) + ' 项');
  }
  let touchGrip = false;
  list.addEventListener('pointerdown', e => { if (e.isPrimary) touchGrip = e.pointerType === 'touch'; });
  const armTap = postDragTap(panel.dialog);
  const gesture = orderGesture({list, header:bar, scroller:panel.dialog, announce,
    place:(...args) => { if (touchGrip) armTap(); place(...args); },
    grip:'.gym-sort-grip', enabled:() => panel.dialog.ariaBusy !== 'true'});
  panel.dialog.addEventListener('close', () => gesture.dispose(), {once:true});
  for (const session of sessions) {
    const caption = el('span', 'day-order-caption', el('span', '', session.name),
      el('small', '', [session.cardio === true ? '有氧训练' : '力量训练', ...recordFacts(session), session.gym_name]
        .filter(Boolean).join(' · ')));
    const row = el('li', 'gym-sort-item', caption);
    row.dataset.ref = sessionRef(session);
    const nudge = delta => {
      const adjacent = delta < 0 ? row.previousElementSibling : row.nextElementSibling;
      if (adjacent) place(row, delta < 0 ? adjacent : adjacent.nextElementSibling, grip, true);
    };
    const grip = button(gripIcon(), () => {
      if (gesture.takeClick()) return;
      const menu = sheet('移动训练记录', '取消', 'menu');
      for (const [delta, text, neighbor] of [[-1,'向上移',row.previousElementSibling],[1,'向下移',row.nextElementSibling]]) {
        const control = button(text, () => { menu.dialog.close(); nudge(delta); }, 'menu');
        control.disabled = !neighbor;
        menu.body.append(control);
      }
    }, 'gym-sort-grip');
    grip.setAttribute('aria-label', '调整 ' + session.name + ' 的顺序');
    grip.onkeydown = event => {
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
      event.preventDefault();
      nudge(event.key === 'ArrowUp' ? -1 : 1);
    };
    row.append(grip);
    list.append(row);
  }
}
