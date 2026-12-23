import { button, el, guardTouchClick, sheet } from './ui.js';
import { gripIcon, orderGesture } from './list-order.js';
import { recordFacts } from './workout-calendar.js';
import { sessionRef } from './day-order.js';

// After a captured touch drag Chromium can deliver a full subsequent tap
// without its click. Only consume an actual single-finger tap on a button in
// this sheet after a touch drop; leave scrolling, mouse and keyboard native.
function postDragTap(dialog) {
  let armed = false, tap;
  dialog.addEventListener('touchstart', e => {
    tap = null;
    if (!armed || !e.isTrusted || e.touches.length !== 1) return;
    const target = e.target.closest?.('button');
    if (!target || target.disabled) return;
    const {clientX:x, clientY:y, identifier:id} = e.touches[0];
    tap = {target,x,y,id};
  }, {passive:true});
  function valid(touch) {
    return tap && touch?.identifier === tap.id && Math.hypot(touch.clientX-tap.x,touch.clientY-tap.y) <= 8;
  }
  dialog.addEventListener('touchmove', e => {
    if (e.touches.length !== 1 || !valid(e.touches[0])) tap = null;
  }, {passive:true});
  for (const type of ['touchcancel','contextmenu','scroll']) dialog.addEventListener(type, () => { tap = null; });
  dialog.addEventListener('touchend', e => {
    const point = e.changedTouches[0];
    const target = tap?.target;
    const complete = valid(point) && !e.touches.length && e.changedTouches.length === 1;
    tap = null;
    if (!complete || !e.isTrusted || !dialog.open || target.disabled || !e.cancelable || e.defaultPrevented || dialog.ariaBusy === 'true' ||
        !target.contains(document.elementFromPoint(point.clientX,point.clientY))) return;
    armed = false;
    e.preventDefault();
    guardTouchClick(point);
    target.click();
  }, {passive:false});
  return () => { armed = true; };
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
