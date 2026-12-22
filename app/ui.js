// Only trusted, fixed markup lives in index.html. User input always becomes a text node.
export function el(tag, cls = '', ...children) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  node.append(...children);
  return node;
}

export function button(label, click, cls = '') {
  const node = el('button', cls, label);
  node.type = 'button';
  node.onclick = click;
  return node;
}

export const input = (label, value = '', tag = 'input') => {
  const field = el(tag);
  field.setAttribute('aria-label', label);
  field.value = value ?? '';
  return field;
};
export const field = (label, control) => el('label', 'field', label, control);
export const hint = (text) => el('p', 'hint', text);
export const image = (src) => Object.assign(el('img'), { src, alt: '', decoding: 'async' });

// Dismiss only on the completed click, while its original overlay is still
// present. A pointerup close would expose whatever sits underneath to click.
export function outsideTap(node, { active, outside, dismiss, signal }) {
  let tap = null;
  const listen = (type, fn) => node.addEventListener(type, fn, { capture: true, signal });
  const block = e => { e.preventDefault(); e.stopImmediatePropagation(); };
  listen('pointerdown', e => {
    if (!active()) { tap = null; return; }
    if (!e.isPrimary) { if (tap) tap.valid = false; return; }
    tap = null;
    if (e.button !== 0 || !outside(e)) return;
    tap = { id: e.pointerId, x: e.clientX, y: e.clientY, valid: true, up: false };
    if (e.pointerType === 'mouse') e.preventDefault();
    e.stopImmediatePropagation(); // Keep the mobile compatibility click for final dismissal.
  });
  function track(e) {
    if (!tap || e.pointerId !== tap.id) return false;
    if (Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 8 || !outside(e)) tap.valid = false;
    return true;
  }
  // Touch activation synthesizes mousedown after pointerup. Stop that
  // default focus transfer without cancelling touch pointerdown (Safari
  // suppresses the eventual click if touch pointerdown was cancelled).
  listen('mousedown', e => { if (active() && tap) block(e); });
  listen('pointermove', track);
  listen('pointerup', e => { if (track(e)) { tap.up = true; e.stopImmediatePropagation(); } });
  listen('pointercancel', () => { tap = null; });
  listen('click', e => {
    const ended = tap;
    tap = null;
    if (!active() || e.detail === 0 || (!ended && !outside(e))) return;
    block(e);
    if (ended?.valid && ended.up && outside(e)) dismiss();
  });
  return () => tap !== null;
}

export function sheet(title, close = '取消', backdrop = 'protected') {
  const dialog = el('dialog');
  const h = el('h2', '', title);
  h.id = 'dialog-' + crypto.randomUUID();
  // Start at the title so opening a sheet does not select one of its actions.
  h.tabIndex = -1;
  h.autofocus = true;
  dialog.setAttribute('aria-labelledby', h.id);
  let restore = null;
  function dismiss() {
    if (restore) restore();
    else dialog.close();
  }
  const cancel = button(close, dismiss);
  const controls = el('div', 'bar-tools', cancel);
  dialog.addEventListener('cancel', (event) => {
    if (dialog.ariaBusy === 'true' || restore) event.preventDefault();
    if (dialog.ariaBusy !== 'true' && restore) restore();
  });
  const error = el('p', 'error');
  error.role = 'alert';
  const body = el('div', 'body');
  dialog.append(el('div', 'bar', h, controls), error, body);
  document.body.append(dialog);
  dialog.addEventListener('close', () => dialog.remove());
  // A sheet may swap views without replacing its native dialog. Use one
  // cancel path for a backdrop tap and its visible cancel/back button.
  // Opt-in; unclassified/new surfaces remain protected, including busy work.
  outsideTap(dialog, {
    active: () => dialog.open,
    outside: e => {
      if (e.target !== dialog) return false;
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX >= r.right || e.clientY < r.top || e.clientY >= r.bottom;
    },
    dismiss: () => {
      if (dialog.ariaBusy === 'true') return;
      if (backdrop === 'menu' || backdrop === 'picker' ||
          (backdrop === 'view' && !body.querySelector('form, [data-protect-dismiss]'))) dismiss();
    },
  });
  dialog.showModal();
  if (document.activeElement !== h) h.focus({ preventScroll: true });
  dialog.scrollTop = 0;
  async function run(fn) {
    if (dialog.ariaBusy === 'true' || !dialog.open) return;
    dialog.ariaBusy = 'true';
    body.inert = true;
    cancel.disabled = true;
    error.textContent = '';
    try {
      await fn();
    } catch (e) {
      error.textContent = e.constructor === Error ? e.message : '操作失败，请检查资料后重试';
      error.scrollIntoView({ block: 'nearest' });
    } finally {
      dialog.ariaBusy = 'false';
      body.inert = false;
      cancel.disabled = false;
    }
  }
  // Replace the sheet's content, not its top-layer node. The parent detail's
  // controls and scroll position survive both cancel and a successful save.
  function replace(nextTitle, content, action, invoker, { backLabel = '取消', backdrop: nextBackdrop = 'protected' } = {}) {
    const previousPolicy = backdrop;
    backdrop = nextBackdrop;
    const previous = [...body.childNodes];
    const scroll = dialog.scrollTop;
    const previousError = error.textContent;
    const previousTitle = h.textContent;
    const previousClose = cancel.textContent;
    function back() {
      backdrop = previousPolicy;
      restore = null;
      action?.remove();
      h.textContent = previousTitle;
      cancel.textContent = previousClose;
      body.replaceChildren(...previous);
      error.textContent = previousError;
      if (invoker?.isConnected) invoker.focus({ preventScroll: true });
      dialog.scrollTop = scroll;
    }
    restore = back;
    h.textContent = nextTitle;
    cancel.textContent = backLabel;
    error.textContent = '';
    if (action) controls.append(action);
    body.replaceChildren(content);
    h.focus({ preventScroll: true });
    dialog.scrollTop = 0;
    return back;
  }
  return { dialog, heading: h, body, run, replace };
}

export function closeAll() {
  [...document.querySelectorAll('dialog[open]')].reverse().forEach((d) => d.close());
}

export function submit(panel, fields, fn, label = '保存') {
  const form = el('form', '', ...fields, el('button', 'primary', label));
  let composing = false;
  form.addEventListener('compositionstart', () => {
    composing = true;
  });
  form.addEventListener('compositionend', () => {
    composing = false;
  });
  form.onsubmit = (e) => {
    e.preventDefault();
    if (!composing) panel.run(fn);
  };
  panel.body.append(form);
  return form;
}

export function confirmChange(message, label, fn) {
  const p = sheet('确认' + label);
  p.body.append(
    el('p', 'copy', message),
    button(label, () => p.run(fn), 'danger primary')
  );
}
