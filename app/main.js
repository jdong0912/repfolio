import { load, save, edit, erase } from './storage.js';
import { library } from './list.js';
import { mountGyms } from './gyms.js';
import { mountWorkouts } from './workouts.js';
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
  const documentRoot = document.documentElement;
  const root = documentRoot.style;
  // Remember the layout's resting height for browsers that resize both
  // viewports instead of reporting an overlay in VisualViewport.
  let restingWidth = window.innerWidth, restingHeight = window.innerHeight;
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
    const { innerHeight, innerWidth } = window;
    const normalScale = viewport.scale === 1;
    const visible = !document.hidden && normalScale && viewport.height > 0;
    const occluded = innerHeight - viewport.height;
    const overlay = visible && editing && occluded >= 96;
    if (visible && (!editing || Math.abs(innerWidth - restingWidth) >= 8)) {
      restingWidth = innerWidth;
      restingHeight = innerHeight;
    }
    const resized = visible && editing && restingHeight - innerHeight >= 96;
    // Normal layout owns native resizes. Only an overlay needs offsets.
    if (overlay) {
      const top = Math.max(0, Math.min(occluded, viewport.offsetTop));
      root.setProperty('--visible-height', viewport.height + 'px');
      root.setProperty('--visible-top', top + 'px');
      root.setProperty('--visible-bottom', occluded - top + 'px');
    } else {
      for (const name of overrides) root.removeProperty(name);
    }
    documentRoot.toggleAttribute('data-soft-keyboard', overlay || resized);
    document.dispatchEvent(new Event('repfolio-viewport-fit'));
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
  document.addEventListener('focusin', () => {
    // Focus can follow rotation/restoration before the next animation frame.
    // Sample the still-unoccluded layout before the native keyboard shrinks it.
    // Do not rebaseline when moving between fields with the keyboard open.
    if (!documentRoot.hasAttribute('data-soft-keyboard') && !document.hidden &&
        viewport.scale === 1 && viewport.height > 0 && window.innerHeight - viewport.height < 96 &&
        (Math.abs(window.innerWidth - restingWidth) >= 8 || window.innerHeight > restingHeight)) {
      restingWidth = window.innerWidth;
      restingHeight = window.innerHeight;
    }
    schedule();
  });
  document.addEventListener('focusout', schedule);
  // Native dialog close doesn't bubble. A programmatically dismissed form
  // may stop owning focus without the expected editable focusout.
  document.addEventListener('close', schedule, true);
  fit();
}

function views(onChange) {
  const byId = (id) => document.getElementById(id);
  const content = byId('content');
  const names = ['library', 'gyms', 'records', 'more'];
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
    onChange();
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
  let writes = Promise.resolve();
  const view = views(() => workouts.transition());
  function serialized(run) {
    const result = writes.then(run);
    writes = result.catch(() => {});
    return result;
  }
  function done(next, clear, label, keepOpen = false) {
    state = next;
    if (!keepOpen) closeAll();
    if (clear) {
      list.clear();
      view.resetScroll();
      workouts.reset();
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
  function commit(mutate, clear = false, keepOpen = false) {
    return serialized(async () => done(await edit(state, mutate), clear, '已保存到本机', keepOpen));
  }
  // Workout updates have an in-page persistent status, so don't disturb the
  // editor, numeric keyboard or modal while a native transaction is writing.
  function commitWorkout(mutate) {
    return serialized(async () => {
      state = await edit(state, mutate);
      navigator.storage?.persist?.().catch(() => {});
    });
  }
  const commitLinks = (mutate) => commit(mutate, false, true);
  function importInitial(next) {
    return serialized(async () => {
      const before = state;
      check(workouts.ready() && canImport(before), importUnavailable);
      const manifest = { ...next.manifest, kind: 'backup' };
      done(await save(before, { ...before, ...next, manifest, seeded: true }), true, '资料已导入');
      view.showLibrary();
    });
  }
  const { detail, inspectEquipment, createForm } = editors({ current, commit, commitLinks });
  const list = library({ current, detail, add: createForm });
  const gyms = mountGyms(document.getElementById('gyms-view'), { current, commit, commitLinks, openEquipment: inspectEquipment });

  const workouts = mountWorkouts(document.getElementById('records-view'), { current, commit: commitWorkout });

  function workoutReady() {
    if (workouts.ready()) return true;
    sheet('训练还未保存', '关闭').body.append(hint('请返回训练记录，等当前编辑保存成功后再试。'));
    return false;
  }
  const backup = document.getElementById('backup');
  backup.onclick = () => { if (workoutReady()) backups({ current, importInitial }); };
  backup.disabled = false;
  const eraseButton = document.getElementById('erase-library');
  eraseButton.onclick = () => {
    if (!workoutReady()) return;
    // Keep the revision from the first step so a stale confirmation cannot erase a newer save.
    const before = current();
    const panel = sheet('抹掉全部数据');
    panel.body.append(
      hint('将抹掉此设备上的器械、动作、备注、场馆及关联、训练记录、图片和其他 Repfolio 资料。此操作无法撤销。请先保存完整备份。'),
      button('继续', () => confirmChange(
        '确定抹掉本机 Repfolio 的全部资料？已保存到文件中的备份会保留。',
        '抹掉全部数据',
        () => serialized(async () => {
          check(workouts.ready(), '训练还未保存，请重试');
          done(await erase(before), true, '本机资料已抹掉');
        })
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
