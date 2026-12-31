export function gripIcon() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const lines = document.createElementNS(ns, 'path');
  lines.setAttribute('d', 'M6 7h12M6 12h12M6 17h12');
  svg.append(lines);
  return svg;
}

export function sortIcon() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const path = document.createElementNS(ns, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', 'M4 6h10M4 12h7M4 18h5m8-9v10m-3-3 3 3 3-3');
  svg.append(path);
  return svg;
}

// Both inline list managers use this descriptive edit-list glyph, unlike
// sort-only controls or general overflow menus.
export function listEditIcon() {
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('class','list-edit-icon');
  svg.setAttribute('aria-hidden','true');
  svg.setAttribute('focusable','false');
  const path=document.createElementNS(svg.namespaceURI,'path');
  path.setAttribute('d','M4 5h11M4 10h8M4 15h5m7-5 4 4M12 20l1-5 6-6 4 4-6 6z');
  svg.append(path);
  return svg;
}

// Drag by the grip only. The host's content track remains normally scrollable
// from every other part of the row. A preview never changes DOM/storage order.
export function orderGesture({ list, header, scroller, place, announce, grip, enabled = () => true, singleTouch = false, headerScrolls = false, gripDropTargets = false }) {
  let drag = null, raf = 0, suppressClick = false;
  const listens = new AbortController();
  const options = { signal: listens.signal };
  let touchOwner = false, multiple = false, blockClicks = false;
  // Immediate-save lists opt in: a second contact anywhere in the document
  // cancels the first grip drag and suppresses this entire contact sequence.
  // A new genuine primary press after all contacts lift restores interaction.
  if (singleTouch) {
    const capture = {...options,capture:true};
    function rejectMultiple() {
      multiple = blockClicks = true;
      finish(false);
    }
    document.addEventListener('pointerdown', event => {
      if (!event.isTrusted) return;
      if (event.pointerType === 'touch' && touchOwner) {
        rejectMultiple();
      } else if (event.isPrimary && !multiple) {
        blockClicks = touchOwner = false;
      }
    }, capture);
    const checkContacts = event => {
      if (event.isTrusted && touchOwner && event.touches.length > 1) rejectMultiple();
    };
    document.addEventListener('touchstart',checkContacts,{...capture,passive:true});
    document.addEventListener('touchmove',checkContacts,{...capture,passive:true});
    function endContacts(event) {
      if (!event.isTrusted) return;
      if (touchOwner && (event.type === 'touchcancel' || event.touches.length || event.changedTouches.length !== 1)) rejectMultiple();
      if (multiple && event.cancelable) event.preventDefault();
      if (!event.touches.length) touchOwner = multiple = false;
    }
    document.addEventListener('touchend',endContacts,{...capture,passive:false});
    document.addEventListener('touchcancel',endContacts,{...capture,passive:false});
    document.addEventListener('keydown',event=>{if(event.isTrusted&&!multiple)blockClicks=false;},capture);
    document.addEventListener('click',event=>{
      if (blockClicks && event.isTrusted) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },capture);
  }
  const rect = () => scroller.getBoundingClientRect();
  function verticalEdges() {
    const box = rect();
    return [Math.max(box.top, header.getBoundingClientRect().bottom), box.bottom];
  }
  function preview() {
    const { row, y, y0, scroll0 } = drag;
    const [top, bottom] = verticalEdges();
    const position = Math.max(top, Math.min(bottom, y));
    const rows = [...list.children];
    const remaining = rows.filter((item) => item !== row);
    const sourceIndex = rows.indexOf(row);
    const next = remaining.find((item, index) => {
      const box = (gripDropTargets ? item.querySelector(grip) : item).getBoundingClientRect();
      const middle = box.top + box.height / 2;
      if (!gripDropTargets) return position < middle;
      // Candidate rows include a leading OR separator except the first.
      // Target their actual grip centers with a small symmetric tolerance so
      // a normal finger release at the destination grip works both ways.
      return index < sourceIndex ? position <= middle + 8 : position < middle - 8;
    }) ?? null;
    drag.next = next;
    const offset = y - y0 + scroller.scrollTop - scroll0;
    // An out-of-bounds translated box increases a Chromium scroll track's
    // scrollHeight. Clamp the lifted row so autoscroll can actually reach an end.
    const sourceTop = row.offsetTop;
    const max = list.clientHeight - sourceTop - row.offsetHeight;
    row.style.setProperty('--list-drag-y', Math.max(-sourceTop, Math.min(max, offset)) + 'px');
    const marker = next ? next.getBoundingClientRect().top : remaining.at(-1)?.getBoundingClientRect().bottom;
    const show = row.nextElementSibling !== next && marker >= top && marker <= bottom;
    list.classList.toggle('has-drop-marker', show);
    if (show) list.style.setProperty('--list-marker-y', marker - list.getBoundingClientRect().top + 'px');
  }
  function frame(time) {
    if (!drag?.started) return;
    const [top, bottom] = verticalEdges();
    const zone = Math.min(68, Math.max(0, (bottom - top) / 3));
    const { y } = drag;
    if (zone) {
      // Inline calendar header moves with the content. Once it is visible,
      // don't scroll farther upward into the preceding calendar: that
      // makes the first legal drop target move below a stationary finger.
      const upward = !headerScrolls || header.getBoundingClientRect().bottom <= rect().top;
      const speed = y < top + zone ? upward ? -Math.min(1, (top + zone - y) / zone) : 0
        : y > bottom - zone ? Math.min(1, (y - bottom + zone) / zone) : 0;
      if (speed) {
        const delta = Math.min(32, time - (drag.lastFrame ?? time));
        const distance=speed*delta*.84;
        const beforeHeader=headerScrolls&&distance<0
          ? Math.max(distance,-Math.max(0,rect().top-header.getBoundingClientRect().bottom))
          : distance;
        scroller.scrollTop += beforeHeader;
      }
    }
    drag.lastFrame = time;
    preview();
    raf = requestAnimationFrame(frame);
  }
  function finish(drop) {
    if (!drag) return;
    const { row, handle, id, next, started } = drag;
    const dragTop = started && drop ? row.getBoundingClientRect().top : undefined;
    drag = null;
    cancelAnimationFrame(raf);
    row.classList.remove('is-dragged');
    list.classList.remove('is-dragging', 'has-drop-marker');
    row.style.removeProperty('--list-drag-y');
    list.style.removeProperty('--list-marker-y');
    try { if (handle.hasPointerCapture(id)) handle.releasePointerCapture(id); } catch {}
    if (started) {
      suppressClick = true;
      if (drop) place(row, next, handle, document.activeElement === handle, dragTop);
      else announce('已取消排序');
    }
  }
  // WPE WebKit can promote even a button grip to native drag/drop after
  // the first mouse move. That default steals the rest of the pointer stream.
  list.addEventListener('dragstart', (event) => {
    if (drag || event.target.closest(grip)) event.preventDefault();
  }, options);
  list.addEventListener('pointerdown', (event) => {
    if (drag || multiple || !enabled() || !event.isPrimary || event.button !== 0) return;
    const handle = event.target.closest(grip);
    if (!handle) return;
    suppressClick = false;
    try { handle.setPointerCapture(event.pointerId); } catch { return; }
    if (singleTouch && event.pointerType === 'touch') touchOwner = true;
    drag = { id: event.pointerId, handle, row: handle.parentElement, y0: event.clientY,
      y: event.clientY, scroll0: scroller.scrollTop, next: handle.parentElement.nextElementSibling };
  }, options);
  document.addEventListener('pointermove', (event) => {
    if (drag?.id !== event.pointerId) return;
    drag.y = event.clientY;
    if (!drag.started && Math.abs(drag.y - drag.y0) >= 5) {
      drag.started = true;
      drag.row.classList.add('is-dragged');
      list.classList.add('is-dragging');
      raf = requestAnimationFrame(frame);
    }
    if (drag.started) preview();
  }, options);
  document.addEventListener('pointerup', (event) => {
    if (drag?.id !== event.pointerId) return;
    const { left, right } = list.getBoundingClientRect();
    const [top, bottom] = verticalEdges();
    if (drag.started) {
      drag.y = event.clientY;
      preview();
    }
    finish(event.clientX >= left && event.clientX <= right && event.clientY >= top && event.clientY <= bottom);
  }, options);
  const cancelPointer = (event) => { if (drag?.id === event.pointerId) finish(false); };
  for (const name of ['pointercancel', 'lostpointercapture']) document.addEventListener(name, cancelPointer, options);
  document.addEventListener('keydown', (event) => {
    if (!drag || event.key !== 'Escape') return;
    event.preventDefault();
    finish(false);
  }, options);
  document.addEventListener('visibilitychange', () => { if (document.hidden) finish(false); }, options);
  window.addEventListener('blur', () => finish(false), options);
  return {
    takeClick: () => {
      const suppress = suppressClick;
      suppressClick = false;
      return suppress;
    },
    dispose: () => {
      finish(false);
      listens.abort();
    },
  };
}

