import { loadInitialSnapshot, loadBackupSnapshot, loadAnalysisSnapshot, save, edit, erase, eraseIncompatible, IncompatibleLocalData } from './storage.js';
import { library } from './list.js';
import { UnsupportedWodFormat } from './wod-model.js';
import { mountJourney } from './journey.js';
import { mountHiit } from './hiit.js';
import { mountPlans } from './plans.js';
import { mountGyms } from './gyms.js';
import { mountWorkouts } from './workouts.js';
import { openColorRules } from './color-rules.js';
import { mountInbox } from './inbox.js';
import { editors } from './editors.js';
import { capacityMonitor } from './capacity-overview.js';
import { backups } from './backup.js';
import { canImport, check, importUnavailable } from './model.js';
import { button, closeAll, sheet, hint, el, field } from './ui.js';
import { mountUpdateCheck } from './manual-update.js';

// Only the two full-device erases use typed confirmation. The first warning,
// revision guard and atomic storage transaction remain separate safeguards.
function confirmErase(message, phrase, eraseConfirmed) {
  const panel = sheet('确认' + phrase);
  const entry = el('input');
  entry.type = 'text';
  entry.autocomplete = 'off';
  entry.spellcheck = false;
  let composing = false;
  const exact = () => !composing && entry.value === phrase;
  const reset = () => { composing = false; entry.value = ''; action.disabled = true; };
  const action = button(phrase, () => {
    if (!panel.dialog.open || !exact() || action.disabled) return;
    reset(); // Consume before queueing; a failed operation needs a fresh entry.
    panel.run(eraseConfirmed);
  }, 'primary danger erase-submit');
  reset();
  const sync = () => { action.disabled = !exact(); };
  entry.addEventListener('input', sync);
  entry.addEventListener('compositionstart', () => { composing = true; sync(); });
  entry.addEventListener('compositionend', () => { composing = false; sync(); });
  // No form/default submit: the IME Return key never performs an erase.
  // Clear also on history navigation when the browser keeps this document alive.
  const clearHidden = () => { if (document.hidden) reset(); };
  window.addEventListener('pagehide', reset);
  document.addEventListener('visibilitychange', clearHidden);
  panel.dialog.addEventListener('close', () => {
    reset();
    window.removeEventListener('pagehide', reset);
    document.removeEventListener('visibilitychange', clearHidden);
  }, {once: true});
  panel.body.append(el('p', 'copy', message), field('输入「' + phrase + '」以继续', entry), action);
}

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
  const documentRoot = document.documentElement;
  const root = documentRoot.style;
  const overrides = ['--visible-height', '--visible-top', '--visible-bottom'];
  const keyboardInputs = new Set(['text', 'search', 'email', 'url', 'tel', 'number', 'password']);
  const keyboardDepth = 96;
  let restingWidth = window.innerWidth, restingHeight = window.innerHeight;
  let nativeReduced = false, rotation = null;
  const restingHeights = new Map([[restingWidth, restingHeight]]);
  const settledSize = (width, height) => {
    restingWidth = width;
    restingHeight = height;
    restingHeights.set(width, height);
  };
  const measure = () => {
    const { innerWidth: width, innerHeight: height } = window;
    const visibleHeight = viewport?.height ?? height;
    return {
      width, height, visibleHeight,
      usable: !document.hidden && (viewport?.scale ?? 1) === 1 && visibleHeight > 0,
      covered: height - visibleHeight,
    };
  };
  function fit() {
    const field = document.activeElement;
    const editing =
      field &&
      !field.disabled &&
      !field.readOnly &&
      field.inputMode !== 'none' &&
      (field.tagName === 'TEXTAREA' || (field.tagName === 'INPUT' && keyboardInputs.has(field.type)));
    const { width, height, usable, visibleHeight, covered } = measure();
    const overlay = usable && covered >= keyboardDepth;
    if (usable && Math.abs(width - restingWidth) >= 8) {
      const remembered = restingHeights.get(width);
      if (editing && (nativeReduced || documentRoot.hasAttribute('data-soft-keyboard'))) {
        // A rotation may deliver only the already keyboard-reduced size on
        // both viewports. Never treat that first measurement as the baseline.
        // Prefer a measured size from this orientation. Otherwise the old
        // width estimates the rotated full height within normal chrome inset.
        rotation = { lowest: height, estimated: remembered == null };
        restingHeight = remembered ?? restingWidth;
        restingWidth = width;
      } else {
        rotation = null;
        if (overlay && remembered != null) {
          restingWidth = width;
          restingHeight = remembered;
        } else settledSize(width, height);
      }
    }
    if (usable && rotation) {
      rotation.lowest = Math.min(rotation.lowest, height);
      const recoveryMargin = rotation.estimated ? keyboardDepth / 2 : keyboardDepth - 1;
      if (!overlay && (height >= restingHeight - recoveryMargin || height - rotation.lowest >= keyboardDepth)) {
        settledSize(width, height);
        rotation = null;
        nativeReduced = false;
      }
    }
    if (usable && !editing && !overlay && !rotation &&
        (!nativeReduced || restingHeight - height < keyboardDepth)) settledSize(width, height);
    if (usable) nativeReduced = Boolean(rotation) || restingHeight - height >= keyboardDepth;
    // A native resize is already reflected by normal layout; only an
    // overlay needs CSS offsets. Focus release also clears the app controls
    // even while the system animates the keyboard out.
    if (editing && overlay) {
      const top = Math.max(0, Math.min(covered, viewport.offsetTop));
      root.setProperty('--visible-height', visibleHeight + 'px');
      root.setProperty('--visible-top', top + 'px');
      root.setProperty('--visible-bottom', covered - top + 'px');
    } else {
      for (const name of overrides) root.removeProperty(name);
    }
    documentRoot.toggleAttribute('data-soft-keyboard', Boolean(usable && editing && (overlay || nativeReduced)));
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
  viewport?.addEventListener('resize', schedule);
  viewport?.addEventListener('scroll', schedule);
  window.addEventListener('resize', schedule);
  window.addEventListener('pageshow', schedule);
  document.addEventListener('visibilitychange', schedule);
  document.addEventListener('focusin', () => {
    // Capture the unoccluded layout before the native resize starts, without
    // rebaselining while focus moves between fields and the keyboard is up.
    const { width, height, usable, covered } = measure();
    if (usable && covered < keyboardDepth && !nativeReduced && !rotation &&
        !documentRoot.hasAttribute('data-soft-keyboard') &&
        (Math.abs(width - restingWidth) >= 8 || height > restingHeight)) settledSize(width, height);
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
  const names = ['library', 'gyms', 'records', 'plans', 'hiit', 'journey'];
  const scroll = new Map();
  let active = names.find((name) => !byId(name + '-view').hidden);
  function show(next) {
    if (next === active) return;
    scroll.set(active, content.scrollTop);
    active = next;
    const settings = next === 'settings';
    byId('settings-view').hidden = !settings;
    // Settings is a child of Training; its highlighted tab is also a way home.
    const home = byId('open-records');
    if (settings) home.setAttribute('aria-current', 'page');
    else home.removeAttribute('aria-current');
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
  const back = byId('settings-back');
  back.onclick = () => show('records');
  back.disabled = false;
  return {
    showSettings: () => show('settings'),
    showLibrary: () => show('library'),
    showRecords: () => show('records'),
    showPlans: () => show('plans'),
    showGyms: () => show('gyms'),
    showHiit: () => show('hiit'),
    resetScroll: () => {
      scroll.clear();
      content.scrollTop = 0;
    },
  };
}

async function start() {
  let state = await loadInitialSnapshot();
  const current = () => state;
  const capacity=capacityMonitor(current);
  let timer;
  let writes = Promise.resolve();
  let inbox;
  const refreshJourney = mountJourney(document.getElementById('journey-view'), current, mutate => commit(mutate, false, true));
  const view = views(() => { workouts.transition(); gyms.transition(); refreshJourney(); plans.refresh(); hiit.render(); inbox?.onView(); });
  function serialized(run) {
    const result = writes.then(run);
    writes = result.catch(() => {});
    return result;
  }
  function done(next, clear, label, keepOpen = false) {
    state = next;
    capacity.changed();
    if (!keepOpen) closeAll();
    if (clear) {
      list.clear();
      view.resetScroll();
      workouts.reset();
      plans.reset();
    } else list.refresh();
    gyms.render();
    hiit.render(clear);
    refreshJourney();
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
      capacity.changed();
      gyms.refreshVisits();
      refreshJourney();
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
  const gyms = mountGyms(document.getElementById('gyms-view'), {
    current, commit, commitLinks, openEquipment: inspectEquipment,
    openPlan: (id, restore) => {
      view.showPlans();
      plans.openFromGym(id, () => { view.showGyms(); restore(); });
    },
    openWorkout: (session, close, restore) => workouts.openFromGym(session, close, () => {
      view.showGyms();
      restore();
    }),
  });

  const workouts = mountWorkouts(document.getElementById('records-view'), {
    current, commit: commitWorkout, showRecords: view.showRecords, showSettings: view.showSettings, refreshCatalog: () => list.refresh(),
    openWodPicker: () => hiit.openWodPicker(() => { view.showHiit(); hiit.showWods(); }),
  });

  const hiit = mountHiit(document.getElementById('hiit-view'), current, commit, {onSaved: workouts.acceptSavedHiit});
  const plans = mountPlans(document.getElementById('plans-view'), current, commitLinks, plan=>workouts.openPlanWorkout(plan));

  inbox = mountInbox({ current, commit: (mutate) => commit(mutate, false, true) });

  function workoutReady() {
    if (workouts.ready()) return true;
    sheet('训练还未保存', '关闭', 'view').body.append(hint('请返回训练记录，等当前编辑保存成功后再试。'));
    return false;
  }
  // Wait behind this tab's writes, then capture only the committed database
  // snapshot. ZIP creation/verification happens outside the write queue.
  const captureBackup = () => serialized(async () => {
    check(workouts.ready(), '训练还未保存，请返回训练记录后重试。');
    return loadBackupSnapshot(current().revision);
  });
  const captureAnalysis = () => serialized(async () => {
    check(workouts.ready(), '训练还未保存，请返回训练记录后重试。');
    return loadAnalysisSnapshot(current().revision);
  });
  const rules = document.getElementById('calendar-rules');
  rules.disabled = false;
  rules.onclick = () => { if (workoutReady()) openColorRules(current, commitLinks); };
  const backup = document.getElementById('backup');
  backup.onclick = () => { if (workoutReady()) backups({ current, captureBackup, captureAnalysis, importInitial, capacity }); };
  backup.disabled = false;
  const eraseButton = document.getElementById('erase-library');
  eraseButton.onclick = () => {
    if (!workoutReady()) return;
    // Keep the revision from the first step so a stale confirmation cannot erase a newer save.
    const before = current();
    const panel = sheet('抹掉全部数据');
    panel.body.append(
      hint('将抹掉此设备上的器械、动作、备注、场馆及关联、训练记录、图片和其他 Repfolio 资料。此操作无法撤销，请先保存完整备份'),
      button('继续', () => confirmErase(
        '本机资料抹掉后无法恢复，已保存到文件中的备份不受影响',
        '抹掉全部数据',
        () => serialized(async () => {
          check(workouts.ready(), '训练还未保存，请重试');
          done(await erase(before), true, '本机资料已抹掉');
          inbox.forget();
        })
      ), 'primary')
    );
  };
  eraseButton.disabled = false;
  mountUpdateCheck(document.getElementById('check-update'));
}
fitVisualViewport();
install();
start().catch((error) => {
  // If the database cannot load, navigation is still disabled. Keep recovery
  // controls on the visible launch screen; never initialize an empty catalog.
  const status = document.getElementById('startup-status') ?? document.getElementById('records-view');
  if (error instanceof UnsupportedWodFormat) {
    status.replaceChildren(hint(error.message), button('重试', () => location.reload(), 'menu accent'));
    return;
  }
  if (error instanceof IncompatibleLocalData) {
    const reset = () => {
      const panel = sheet('抹掉旧版资料');
      panel.body.append(
        hint('新版不能使用旧格式。此操作会清除本机全部旧版 Repfolio 资料，并且无法撤销。文件中的旧备份不会被删除，但不能导入新版。'),
        button('继续', () => confirmErase(
          '旧版本机资料抹掉后无法恢复，已保存到文件中的备份不受影响',
          '抹掉旧版资料',
          async () => {
            await eraseIncompatible(error);
            location.reload();
          }
        ), 'primary')
      );
    };
    status.replaceChildren(
      hint('新版 Repfolio 不能读取旧版资料。旧资料没有被更改。'),
      button('抹掉旧版资料', reset, 'menu accent'),
      button('重试', () => location.reload(), 'menu accent')
    );
    return;
  }
  status.replaceChildren(
    '无法读取资料。请检查存储权限、版本并关闭其他窗口。原资料未被重置。',
    button('重试', () => location.reload(), 'menu accent')
  );
});
