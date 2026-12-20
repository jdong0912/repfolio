import { load, save, edit, erase } from './storage.js';
import { library } from './list.js';
import { mountGyms } from './gyms.js';
import { editors } from './editors.js';
import { backups } from './backup.js';
import { canImport, check, importUnavailable } from './model.js';
import { button, closeAll, sheet, hint, confirmChange } from './ui.js';

function install() {
  if (!('serviceWorker' in navigator)) return;
  const update = () => {
    if (navigator.serviceWorker.controller) document.body.dataset.offline = 'ready';
  };
  navigator.serviceWorker.addEventListener('controllerchange', update);
  navigator.serviceWorker
    .register('/sw.js', { updateViaCache: 'none' })
    .then(() => navigator.serviceWorker.ready)
    .then(update)
    .catch(() => {
      document.body.dataset.offline = 'failed';
    });
}

function fitVisualViewport() {
  const viewport = window.visualViewport;
  if (!viewport) return;
  const root = document.documentElement.style;
  const overrides = ['--visible-height', '--visible-top', '--visible-bottom'];
  const keyboardInputs = new Set(['text', 'search', 'email', 'url', 'tel', 'number', 'password']);
  function fit() {
    const field = document.activeElement;
    const editing =
      field &&
      !field.disabled &&
      !field.readOnly &&
      field.inputMode !== 'none' &&
      (field.tagName === 'TEXTAREA' || (field.tagName === 'INPUT' && keyboardInputs.has(field.type)));
    const occluded = window.innerHeight - viewport.height;
    // A small height/offset discrepancy can be system chrome or an iOS
    // post-keyboard sample. Normal layout is owned by CSS, not that sample.
    if (document.hidden || !editing || viewport.scale !== 1 || !(viewport.height > 0 && occluded >= 96)) {
      for (const name of overrides) root.removeProperty(name);
      return;
    }
    const top = Math.max(0, Math.min(occluded, viewport.offsetTop));
    root.setProperty('--visible-height', viewport.height + 'px');
    root.setProperty('--visible-top', top + 'px');
    root.setProperty('--visible-bottom', occluded - top + 'px');
  }
  let frame = 0;
  function schedule() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      fit();
    });
  }
  viewport.addEventListener('resize', schedule);
  viewport.addEventListener('scroll', schedule);
  window.addEventListener('resize', schedule);
  window.addEventListener('pageshow', schedule);
  document.addEventListener('visibilitychange', schedule);
  document.addEventListener('focusin', schedule);
  document.addEventListener('focusout', schedule);
  // Native dialog close doesn't bubble. A programmatically dismissed form
  // may stop owning focus without the expected editable focusout.
  document.addEventListener('close', schedule, true);
  fit();
}

function views() {
  const byId = (id) => document.getElementById(id);
  const content = byId('content');
  const names = ['library', 'gyms', 'more'];
  const scroll = new Map();
  let active = 'library';
  function show(next) {
    if (next === active) return;
    scroll.set(active, content.scrollTop);
    active = next;
    for (const name of names) {
      const current = name === next;
      byId(name + '-view').hidden = !current;
      byId(name + '-current').hidden = !current;
      byId('open-' + name).hidden = current;
    }
    content.scrollTop = scroll.get(next) || 0;
    byId(next + '-heading').focus({ preventScroll: true });
  }
  for (const name of names) {
    const nav = byId('open-' + name);
    nav.onclick = () => show(name);
    nav.disabled = false;
  }
  return {
    showLibrary: () => show('library'),
    resetScroll: () => {
      scroll.clear();
      content.scrollTop = 0;
    },
  };
}

async function start() {
  let state = await load();
  const current = () => state;
  let timer;
  const view = views();
  function done(next, clear, label, close = true) {
    state = next;
    if (close) closeAll();
    if (clear) {
      list.clear();
      view.resetScroll();
    } else list.refresh();
    gyms.render();
    const msg = document.querySelector('#message');
    msg.textContent = label;
    clearTimeout(timer);
    timer = setTimeout(() => {
      msg.textContent = '';
    }, 1800);
    navigator.storage?.persist?.().catch(() => {});
  }
  async function commit(mutate, clear = false) {
    done(await edit(state, mutate), clear, '已保存到本机');
  }
  async function commitLinks(mutate) {
    // Use the same CAS transaction and refresh both pages, but keep the
    // caller's detail sheet open so it can show the result in place.
    done(await edit(state, mutate), false, '已保存到本机', false);
  }
  async function importInitial(next) {
    const before = state;
    check(canImport(before), importUnavailable);
    const manifest = { ...next.manifest, kind: 'backup' };
    done(await save(before, { ...before, ...next, manifest, seeded: true }), true, '资料已导入');
    view.showLibrary();
  }
  const { detail, inspectEquipment, createForm } = editors({ current, commit, commitLinks });
  const list = library({ current, detail, add: createForm });
  const gyms = mountGyms(document.getElementById('gyms-view'), { current, commit, commitLinks, openEquipment: inspectEquipment });

  const backup = document.getElementById('backup');
  backup.onclick = () => backups({ current, importInitial });
  backup.disabled = false;
  const eraseButton = document.getElementById('erase-library');
  eraseButton.onclick = () => {
    // Keep the revision from the first step so a stale confirmation cannot erase a newer save.
    const before = current();
    const panel = sheet('抹掉全部数据');
    panel.body.append(
      hint('将抹掉此设备上的器械、动作、备注、场馆及关联、图片和其他 Repfolio 资料。此操作无法撤销。请先保存完整备份。'),
      button('继续', () => confirmChange(
        '确定抹掉本机 Repfolio 的全部资料？已保存到文件中的备份会保留。',
        '抹掉全部数据',
        async () => done(await erase(before), true, '本机资料已抹掉')
      ), 'primary')
    );
  };
  eraseButton.disabled = false;
}
fitVisualViewport();
install();
start().catch(() => {
  document.querySelector('#rows').replaceChildren(
    '无法读取资料。请检查存储权限、版本并关闭其他窗口。原资料未被重置。',
    button('重试', () => location.reload(), 'menu accent')
  );
});
