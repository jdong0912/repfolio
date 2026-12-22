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

export function sheet(title, close = '取消') {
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
  function replace(nextTitle, content, action, invoker, options = {}) {
    const previous = [...body.childNodes];
    const scroll = dialog.scrollTop;
    const previousError = error.textContent;
    const previousTitle = h.textContent;
    const previousClose = cancel.textContent;
    function back() {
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
    cancel.textContent = options.backLabel || '取消';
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
