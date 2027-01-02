import { animate, supportsAnimation, updatePickerNumber } from './motion.js';
import { openPlanTraining } from './plan-training.js';
import { workoutFromPlan } from './plan-training-model.js';
import { mountCardio } from './cardio.js';
import { button, primaryCreate, el, field, hint, input, sheet, submit, confirmChange, outsideTap } from './ui.js';
import { mountCatalog, catalogSearch, catalogTools } from './list.js';
import { query } from './query.js';
import { catalogRow, catalogDisplayRow } from './catalog-row.js';
import { photoURLs } from './photos.js';
import { historyDate as showDate, historyList, workoutNotePanels } from './action-history.js';
import { editCalendarPlan } from './calendar-plan.js';
import { calendarSessions, workoutCalendar, workoutMonthWeeks } from './workout-calendar.js';
import { forgetSessionPosition, saveDayOrder, deleteSessionRecord } from './day-order.js';
import { orderGesture, sortIcon } from './list-order.js';
import { catalogTypes, gymTitle } from './model.js';
import { gymDisplayOrder } from './gym-order.js';
import { normalizeCableName } from './cable-catalog.js';
import {
  calendarPalette, setCalendarColor, workoutBadgeColor,
  actionTarget, workoutActionKey, workoutAction, replaceWorkoutAction, workoutDisplayImage, workoutDisplayIllustrationKey, createWorkout, createWorkoutSet,
  localWorkoutDate, workoutHistory, elapsedWorkout, toggleWorkoutTimer, validWorkoutDate,
  validWeight, validReps, canCompleteSet, workoutSetProgress, workoutUnits, switchDraftSetUnit, isHistoricalOrphan,
} from './workout-model.js';

const icons = {
  info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM12 11v6m0-10v.1',
  settings: 'M4 8h3m5 0h8M4 16h8m5 0h3M12 8a2.5 2.5 0 1 0-5 0 2.5 2.5 0 0 0 5 0Zm5 8a2.5 2.5 0 1 0-5 0 2.5 2.5 0 0 0 5 0Z',
  back: 'm15 5-7 7 7 7',
  forward: 'm9 5 7 7-7 7',
  edit: 'm14 6 4 4M5 19l4-.9L20 7l-4-4L5 14.5Z',
  time: 'M12 22a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm0-8 3-2m-6-9h6m-3 3V3',
  play: 'M5 4.3Q5 2 7 3.2l13 7.6q2 1.2 0 2.4L7 20.8q-2 1.2-2-1.1Z',
  stop: 'M6 4h12q2 0 2 2v12q0 2-2 2H6q-2 0-2-2V6q0-2 2-2Z',
  calendar: 'M3 6h18v15H3Zm0 4h18M7 3v5m10-5v5',
  pin: 'M12 22S5 17 5 10a7 7 0 1 1 14 0c0 7-7 12-7 12Zm0-10a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  check: 'm5 12 4 4L19 7',
  chevron: 'm6 9 6 6 6-6',
  more: 'M4 12h.1m7.9 0h.1m7.9 0h.1',
  grip: 'M9 5h.1m5.9 0h.1M9 12h.1m5.9 0h.1M9 19h.1m5.9 0h.1',
  plan: 'M5 4h14v16H5zm3 4h8m-8 4h8m-8 4h5',
  wod: 'M6.8 5.7h9.7a3.7 3.7 0 0 1 0 7.4h-9a2.7 2.7 0 0 0 0 5.4H17M3 3.5h4v4H3zM17 16.5h4v4h-4z',
  strength: 'M3 8v8m4-10v12m10-12v12m4-10v8M7 12h10',
};
function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const path = document.createElementNS(ns, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', icons[name]);
  if (name === 'more' || name === 'grip') path.setAttribute('stroke-width', '2.8');
  svg.append(path);
  return svg;
}
function tool(name, label, action, cls = '') {
  const node = button(icon(name), action, 'workout-tool ' + cls);
  node.setAttribute('aria-label', label);
  return node;
}
function showElapsed(milliseconds) {
  const t = Math.floor(milliseconds / 1000);
  const m = Math.floor(t / 60);
  return (m < 60 ? String(m).padStart(2, '0') : Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0')) +
    ':' + String(t % 60).padStart(2, '0');
}
function movementLabels(entry) {
  // Use the recorded snapshots rather than today's catalog: name is the station/machine
  // for equipment-bound records, and use is the authored action at recording time.
  // Named defaults are captured exactly like variants. A blank use is not a label.
  if (isHistoricalOrphan(entry)) return { label: entry.name, secondary: '' };
  const use = entry.use.trim();
  if (entry.type === 'cable' && use) return { label: use, secondary: entry.name };
  if (entry.type === 'equipment') return { label: entry.name, secondary: use };
  if (entry.type === 'dumbbell' || entry.type === 'barbell' || entry.type === 'smith')
    return { label: entry.name, secondary: catalogTypes[entry.type] };
  return { label: entry.name, secondary: '' };
}

function movementRow(entry, { data, media }, urls, onOpen, mode = null) {
  const orphan = isHistoricalOrphan(entry);
  const { label } = movementLabels(entry);
  const item = catalogRow({
    label, equipment: entry.equipment_id ? { id: entry.equipment_id } : null,
    type: orphan ? 'other' : entry.type, snapshotImage: workoutDisplayImage(data, entry),
    snapshotIllustrationKey: workoutDisplayIllustrationKey(data, entry),
    actions: orphan ? [] : [{ id: entry.action_id ?? entry.id }],
  }, media, urls, onOpen, mode);
  updateMovementSubtitle(item, entry, mode?.expanded === false);
  return item;
}

function updateMovementSubtitle(item, entry, collapsed) {
  const { secondary } = movementLabels(entry);
  item.querySelector('.workout-movement-subtitle')?.remove();
  let count = '', mixed = false;
  if (collapsed) {
    // Keep this movement subtotal inclusive of unfinished sets.
    const warmups = entry.sets.filter(set => set.warmup).length;
    const work = entry.sets.length - warmups;
    mixed = work > 0 && warmups > 0;
    count = [work && work + ' 正式组', warmups && warmups + ' 热身组'].filter(Boolean).join(' · ');
  }
  if (secondary || count) item.querySelector('.caption').append(
    el('span', 'sub workout-movement-subtitle' + (mixed ? ' has-mixed-count' : ''),
      secondary ? el('span', 'workout-movement-reference', secondary) : '',
      secondary && count ? el('span', 'workout-movement-dot', ' · ') : '',
      count ? el('span', 'workout-movement-count', count) : ''));
}

const movementDescription = entry => {
  const { label, secondary } = movementLabels(entry);
  return secondary ? label + ' · ' + secondary : label;
};

// A type is a creation command, not a draft or a stored field. Only a chosen
// command may enter the existing write queue.
function workoutTypePicker(choose, createCardio, startPlan, startWod) {
  const trigger = primaryCreate('新建训练', null, 'workout-create');
  trigger.setAttribute('aria-expanded', 'false');
  const panel = el('div', 'workout-type-menu');
  panel.id = 'workout-type-menu';
  trigger.setAttribute('aria-controls', panel.id);
  const host = el('div', 'workout-type-anchor', trigger, panel);
  const controller = new AbortController();
  const opts = { signal: controller.signal };
  const native = typeof panel.showPopover === 'function';
  const anchored = native && CSS.supports('top', 'anchor(bottom)');
  let keyboard = false;
  function isOpen() {
    return native ? panel.matches(':popover-open') : !panel.hidden;
  }
  function close() {
    if (!isOpen()) return;
    if (native) panel.hidePopover();
    else panel.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
  }
  function position() {
    const bounds = trigger.getBoundingClientRect();
    panel.style.setProperty('--workout-menu-top', Math.ceil(bounds.bottom) + 'px');
    panel.style.setProperty('--workout-menu-end',
      Math.max(8, Math.floor(document.documentElement.clientWidth - bounds.right)) + 'px');
  }
  function opened() {
    trigger.setAttribute('aria-expanded', 'true');
    if (keyboard) panel.querySelector('button')?.focus({ preventScroll: true });
  }
  for (const type of [
    { name: '自由力量训练', glyph: 'strength', choose: () => choose(createWorkout) },
    { name: '按方案训练', glyph: 'plan', choose: startPlan },
    { name: '手动记录有氧', glyph: 'time', choose: createCardio },
    { name: '按 WOD 训练', glyph: 'wod', choose: startWod },
  ]) {
    const option = button(el('span', '', icon(type.glyph), type.name), () => {
      if (!isOpen() || trigger.disabled) return;
      close();
      type.choose();
    }, 'workout-type-option');
    panel.append(option);
  }
  trigger.addEventListener('click', (event) => {
    keyboard = event.detail === 0;
    if (native) return; // The invoker toggles on click, Enter, and Space.
    if (isOpen()) close();
    else {
      panel.hidden = false;
      opened();
    }
  }, opts);
  if (native) {
    panel.setAttribute('popover', 'manual');
    if ('commandForElement' in trigger) {
      trigger.setAttribute('commandfor', panel.id);
      trigger.setAttribute('command', 'toggle-popover');
    } else trigger.setAttribute('popovertarget', panel.id);
    panel.addEventListener('beforetoggle', (event) => {
      if (event.newState === 'open' && !anchored) position();
      trigger.setAttribute('aria-expanded', String(event.newState === 'open'));
    }, opts);
    panel.addEventListener('toggle', () => { if (isOpen()) opened(); }, opts);
    if (!anchored) window.addEventListener('resize', () => { if (isOpen()) position(); }, opts);
  } else {
    panel.hidden = true;
  }
  // Manual popover keeps native layering/positioning without firing controls
  // behind it on a dismissing tap. Fallback follows exactly the same policy.
  const outsidePending = outsideTap(document, {
    active: () => isOpen() && !document.querySelector('dialog[open]'),
    outside: event => !host.contains(event.target) &&
      ![trigger, panel].some(node => {
        const r = node.getBoundingClientRect();
        return event.clientX >= r.left && event.clientX < r.right &&
          event.clientY >= r.top && event.clientY < r.bottom;
      }),
    dismiss: close, signal: controller.signal,
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !isOpen() || document.querySelector('dialog[open]')) return;
    const restore = panel.contains(document.activeElement);
    close();
    if (restore) trigger.focus({ preventScroll: true });
    event.preventDefault();
  }, opts);
  host.addEventListener('focusout', (event) => {
    if (event.relatedTarget && !host.contains(event.relatedTarget) && !outsidePending()) close();
  }, opts);
  return { host, trigger, dispose() { close(); controller.abort(); } };
}

export function chooseMovements({ current, add, existing, title = '添加动作', noun = '动作', existingLabel = '已在本次训练', scope = null, gymContext = '', showGymFilter = true, single = false, initialGym = '' }) {
  const panel = sheet(title, '取消', 'picker');
  panel.dialog.classList.add('workout-picker');
  const { search, erase, view } = catalogSearch();
  const panelFilters = el('div', 'catalog-filters');
  panelFilters.setAttribute('aria-label', '筛选');
  const rows = el('div', 'workout-picker-rows catalog-list');
  const summary = el('div', 'catalog-summary', el('span', '', ''), button('清空搜索和筛选'));
  const content = el('div', 'workout-picker-list', rows);
  const selected = new Map(), expanded = new Set();
  const apply = button(title, () => panel.run(async () => {
    if (selected.size && await add([...selected.values()])) panel.dialog.close();
  }), 'primary');
  const count = el('span', 'picker-number');
  function updateApply() {
    if (single || !selected.size) apply.textContent = title;
    else if (!apply.contains(count)) apply.replaceChildren('添加 ', count, ' 个' + noun);
    updatePickerNumber(count, selected.size);
    apply.disabled = !selected.size;
  }
  function select(key, row, action, checked) {
    if (checked) {
      if (single) selected.clear();
      selected.set(key, { row, action });
    } else selected.delete(key);
    updateApply();
  }
  updateApply();
  panel.body.append(
    el('div', 'workout-picker-search', ...(gymContext ? [el('p','venue-picker-context',gymContext)] : []), catalogTools(view,panelFilters), summary), content,
    el('div', 'workout-picker-footer', apply)
  );
  const catalog = mountCatalog({
    current, search, erase, filters: panelFilters, rows, summary, content, groupHeadingTag: 'h3', scope, showGymFilter, initialGym,
    selectOptions: (label, choices, selectedId, pick) => {
      const menu = el('div', 'workout-picker-options');
      const action = el('span');
      const invoker = document.activeElement;
      const back = panel.replace('选择' + label, menu, action, invoker, { backdrop: 'picker' });
      panel.dialog.classList.add('workout-picker-filtering');
      const finalize = () => panel.dialog.classList.remove('workout-picker-filtering');
      for (const [id, name] of choices) {
        const option = button(name, () => { back(); finalize(); pick(id); }, 'menu');
        option.setAttribute('aria-pressed', String(id === selectedId));
        menu.append(option);
      }
      // replace() also handles the native cancel and the visible button.
      const observer = new MutationObserver(() => {
        if (!menu.isConnected) { finalize(); observer.disconnect(); }
      });
      observer.observe(panel.body, { childList: true });
      panel.dialog.addEventListener('close', () => observer.disconnect(), { once: true });
    },
    showRow: (row, media, urls) => {
      if (row.directAction) {
        const action = row.actions[0];
        const key = workoutActionKey(actionTarget(row, action));
        const control = catalogDisplayRow(row, media, urls, () => {
          select(key, row, action, !selected.has(key));
          catalog.redraw();
          [...rows.querySelectorAll('[data-picker-action]')]
            .find((item) => item.dataset.pickerAction === key)?.focus({ preventScroll: true });
        }, { direct: true, selected: selected.has(key), existing: existing.has(key), existingLabel });
        control.dataset.pickerAction = key;
        return el('div', 'workout-choice', control);
      }
      const group = row.equipment ? 'machine:' + row.equipment.id : 'action:' + row.actions[0].id;
      const open = expanded.has(group);
      const section = el('div', 'workout-choice');
      const checked = row.actions.filter((a) => selected.has(workoutActionKey(actionTarget(row, a)))).length;
      const header = catalogDisplayRow(row, media, urls, () => {
        if (open) expanded.delete(group);
        else expanded.add(group);
        catalog.redraw();
        rows.querySelector('[data-picker-group="' + group + '"]')?.focus({ preventScroll: true });
      }, { expanded: open, checked });
      header.dataset.pickerGroup = group;
      section.append(header);
      if (open) {
        const stockCableNames = row.type === 'cable' ? new Set(
          row.actions.filter((a) => a.isPreset).map((a) => normalizeCableName(a.variant))
        ) : null;
        for (const action of row.actions) {
          const target = actionTarget(row, action);
          const key = workoutActionKey(target);
          const label = workoutAction(row, action).use || (row.equipment ? '默认用法' : row.label);
          const toggle = el('input');
          toggle.type = 'checkbox';
          toggle.checked = selected.has(key) || existing.has(key);
          toggle.disabled = existing.has(key);
          if (single) toggle.dataset.pickerAction = key;
          const description = el('span', '', label);
          if (stockCableNames && !action.isPreset && stockCableNames.has(normalizeCableName(label))) {
            description.append(el('small', 'workout-muted', ' 自建'));
          }
          if (toggle.disabled) description.append(el('small', 'workout-muted', ' ' + existingLabel));
          const option = el('label', 'workout-use-option', description, toggle);
          if (toggle.disabled && noun === '候选') option.classList.add('venue-existing-candidate');
          function update() { option.classList.toggle('is-selected', toggle.checked && !toggle.disabled); }
          toggle.onchange = () => {
            select(key, row, action, toggle.checked);
            if (single) {
              catalog.redraw();
              [...rows.querySelectorAll('[data-picker-action]')]
                .find(item => item.dataset.pickerAction === key)?.focus({ preventScroll: true });
              return;
            }
            update();
            const visibleCount = row.actions.filter((a) => selected.has(workoutActionKey(actionTarget(row, a)))).length;
            header.querySelector('.workout-picked')?.remove();
            if (visibleCount) header.querySelector('.caption').append(el('span', 'workout-picked', '已选 ' + visibleCount + ' 个'));
          };
          update();
          section.append(option);
        }
      }
      return section;
    },
  });
  panel.dialog.addEventListener('close', catalog.release, { once: true });
}

export function mountWorkouts(root, { current, commit, showRecords, showSettings, refreshCatalog, openWodPicker }) {
  const urls = photoURLs();
  let opened = null, tick = null, reordering = false;
  let returnToGym = null, gymBack = null;
  let selectedDate = null, displayedMonth, calendarAnchor, landingScroll = 0;
  const expanded = new Set();
  const resumeViews = new Map();
  let recentRunning = null;
  const jobs = [];
  let writing = false, failure = '';
  const saveMark = el('span', 'workout-save-mark');
  saveMark.role = 'status';
  let disposeOrder = null, disposeCalendar = null, pendingCalendarWrite=false;
  let menuButton = null, cardioHistoryButton = null, disposeTypeMenu = null;
  let editorScroll = 0;
  let revealedSwipe = null;
  // The native horizontal snap scroller owns touch direction, inertia and
  // click cancellation. Only its transient revealed state is coordinated here.
  function closeRevealedSwipe() {
    const row = revealedSwipe;
    revealedSwipe = null;
    if (!row) return;
    row.querySelector('.workout-swipe-delete').inert = true;
    row.scrollTo({left: 0, behavior: 'instant'});
  }
  document.addEventListener('pointerdown', event => {
    if (revealedSwipe && !revealedSwipe.contains(event.target)) closeRevealedSwipe();
  }, {capture: true, passive: true});
  document.addEventListener('focusin', event => {
    if (revealedSwipe && (!revealedSwipe.contains(event.target) ||
        event.target.matches('.workout-number input'))) closeRevealedSwipe();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && revealedSwipe) closeRevealedSwipe();
  });
  let revealedField = null, revealedHeight = 0;
  // The shell owns the keyboard geometry. Only reveal the active field on
  // focus or a height change; ordinary list scrolling must remain free.
  document.addEventListener('repfolio-viewport-fit', () => {
    const field = document.activeElement;
    if (!document.documentElement.hasAttribute('data-soft-keyboard') ||
        !field?.matches('.workout-number input') || !root.contains(field) ||
        root.hidden || document.querySelector('dialog[open]')) {
      revealedField = null;
      return;
    }
    const content = document.getElementById('content');
    const { height, top, bottom } = content.getBoundingClientRect();
    if (field === revealedField && height === revealedHeight) return;
    revealedField = field;
    revealedHeight = height;
    const footer = root.querySelector('.workout-footer');
    const bottomLimit = (failure && footer ? Math.min(bottom, footer.getBoundingClientRect().top) : bottom) - 8;
    const topLimit = top + 8;
    const row = field.closest('.workout-set').getBoundingClientRect();
    const addSet = field.closest('.workout-movement').querySelector('.workout-add-set')?.getBoundingClientRect();
    const end = addSet && addSet.top <= row.bottom + 8 &&
      addSet.bottom - row.top <= bottomLimit - topLimit ? addSet.bottom : row.bottom;
    if (end > bottomLimit) content.scrollTop += end - bottomLimit;
    else if (row.top < topLimit) content.scrollTop += row.top - topLimit;
  });
  const problem = el('div', 'workout-problem');
  const status = el('p', 'hint');
  status.role = 'alert';
  const retry = button('重试保存', () => { failure = ''; drain(); }, 'accent');
  // Keep the recovery control under the finger between down and click:
  // letting it blur the numeric input would dismiss the viewport override
  // and move the sticky footer during the gesture on WebKit.
  retry.addEventListener('pointerdown', (event) => {
    const active = document.activeElement;
    if (document.documentElement.hasAttribute('data-soft-keyboard') &&
        root.contains(active) && active.matches('.workout-number input')) event.preventDefault();
  });
  problem.append(status, retry);
  const here = () => (current().data.workouts ?? []).find((w) => w.id === opened);

  // A saved session can target a different date. Keep the visible month if
  // that exact date is already a cell in its week grid.
  function selectSavedDate(date) {
    if (selectedDate !== date) calendarAnchor = Number(date.slice(-2));
    const visible = displayedMonth ?? selectedDate ?? localWorkoutDate();
    displayedMonth = workoutMonthWeeks(visible).some(week=>week.some(cell=>cell.date === date)) ? visible : date;
    selectedDate = date;
  }
  const cardio = mountCardio(root, {
    current,
    write: (mutate) => enqueue(mutate, { sheetError: true }),
    returnCalendar: saved => {
      if (saved && !returnToGym) selectSavedDate(saved.date);
      finishRecord(saved?.id);
    },
  });
  const miniTitle = el('span', 'workout-mini-title');
  const miniTime = el('span', 'workout-mini-time');
  miniTime.setAttribute('aria-hidden', 'true');
  const miniDot = el('span', 'workout-mini-dot');
  miniDot.setAttribute('aria-hidden', 'true');
  const miniFace = el('span', 'workout-mini-face', miniDot, miniTitle, miniTime, icon('forward'));
  const mini = button(miniFace, resumeWorkout, 'workout-mini');
  mini.hidden = true;
  document.querySelector('.dock').prepend(mini);
  let miniTick = null, miniWorkout = null;

  function runningTarget(running) {
    // A backup can contain parallel timers. Keep all of them walking, follow
    // the last visited one in this app instance, or the latest-started on boot.
    return running.get(recentRunning) ?? [...running.values()].reduce((latest, w) =>
      !latest || w.running_since > latest.running_since ||
      (w.running_since === latest.running_since && (w.created_at > latest.created_at ||
        (w.created_at === latest.created_at && w.id < latest.id))) ? w : latest, null);
  }

  function paintMiniTime() {
    if (miniWorkout) {
      const time = showElapsed(elapsedWorkout(miniWorkout));
      if (time !== miniTime.textContent) miniTime.textContent = time;
    }
  }

  function syncMini() {
    const running = new Map((current().data.workouts ?? []).filter(w => w.running_since !== null).map(w => [w.id,w]));
    if (!running.has(recentRunning)) recentRunning = null;
    if (!writing) for (const id of resumeViews.keys()) if (!running.has(id)) resumeViews.delete(id);
    // The cardio stack may hold a draft; only its own navigation can leave it.
    const target = (cardio.active() || (!root.hidden && here())) ? null : runningTarget(running);
    miniWorkout = target;
    mini.hidden = !target;
    if (target) {
      if (miniTitle.textContent !== target.name) {
        miniTitle.textContent = target.name;
        mini.setAttribute('aria-label', '返回计时中的训练：' + target.name);
      }
      paintMiniTime();
    }
    if ((!target || document.hidden) && miniTick !== null) {
      clearInterval(miniTick);
      miniTick = null;
    } else if (target && !document.hidden && miniTick === null) {
      miniTick = setInterval(paintMiniTime, 500);
    }
  }

  function resumeWorkout() {
    const target = miniWorkout && (current().data.workouts ?? []).find(w => w.id === miniWorkout.id);
    if (mini.hidden || !target || target.running_since === null || cardio.active() ||
        document.querySelector('dialog[open], .workout-create[aria-expanded="true"]') ||
        document.documentElement.hasAttribute('data-soft-keyboard')) return;
    // Do not replace another editor owning pending operations, especially a retry.
    if (opened !== target.id && opened && (failure || writing || jobs.length)) return;
    showRecords();
    if (opened !== target.id) enter(target, { resume: true });
  }

  document.addEventListener('visibilitychange', syncMini);
  window.addEventListener('pageshow', syncMini);

  function enterCardio(open) {
    if (failure || writing || jobs.length) return;
    landingScroll = document.getElementById('content').scrollTop;
    disposeTypeMenu?.();
    disposeTypeMenu = null;
    menuButton = null;
    open();
    syncMini();
  }

  function syncSetProgress() {
    const panel = root.querySelector('.workout-set-progress');
    const workout = here();
    if (!panel || !workout) return;
    for (const [kind, counts] of Object.entries(workoutSetProgress(workout))) {
      const column = panel.querySelector('[data-progress="' + kind + '"]');
      const done = column.querySelector('.workout-progress-done');
      const total = column.querySelector('.workout-progress-total');
      if (done.textContent !== String(counts.done)) done.textContent = counts.done;
      if (total.textContent !== '/' + counts.total) total.textContent = '/' + counts.total;
    }
  }

  function updateSaveState() {
    const state = failure ? 'failed' : writing || jobs.length ? 'saving' : 'idle';
    if (saveMark.dataset.state !== state) {
      saveMark.dataset.state = state;
      saveMark.textContent = state === 'failed' ? '未保存' : state === 'saving' ? '正在保存…' : '';
    }
    if (gymBack) gymBack.disabled = state !== 'idle';
    if (cardioHistoryButton) cardioHistoryButton.disabled = state !== 'idle';
    if (menuButton) menuButton.disabled = state !== 'idle';
    problem.hidden = !failure;
    if (failure) status.textContent = failure;
    syncMini();
  }

  // Keep operations in user order; retry only the uncommitted head. A failure
  // never discards pending edits or applies following operations out of order.
  function enqueue(mutate, { after, key, sheetError = false } = {}) {
    if (sheetError) {
      if (failure) return Promise.reject(new Error('请先处理未保存的编辑'));
      return new Promise((resolve, reject) => {
        jobs.push({ mutate, after, resolve, reject });
        drain();
      });
    }
    const start = writing ? 1 : 0;
    const tail = jobs.at(-1);
    if (key && jobs.length > start && tail.key === key) tail.mutate = mutate;
    else jobs.push({ mutate, after, key });
    drain();
  }

  async function drain() {
    if (writing || failure || !jobs.length) { updateSaveState(); return; }
    writing = true;
    updateSaveState();
    while (jobs.length) {
      const job = jobs[0];
      try {
        await commit(job.mutate);
      } catch (err) {
        if (job.reject) {
          jobs.shift();
          job.reject(err);
          writing = false;
          drain();
          return;
        }
        failure = err?.message || '保存失败';
        // A queued save button may be waiting inside a busy native sheet.
        // Reject it rather than trapping the user above the retry control.
        for (let i = jobs.length - 1; i > 0; i--) {
          if (!jobs[i].reject) continue;
          const [blocked] = jobs.splice(i, 1);
          blocked.reject(new Error('有编辑未保存，请关闭窗口并重试保存'));
        }
        writing = false;
        updateSaveState();
        return;
      }
      jobs.shift();
      // A render failure after a successful transaction is never a retryable write.
      try { job.after?.(); syncSetProgress(); }
      catch (error) { console.error('Workout render failed after saving', error); }
      finally { job.resolve?.(true); }
    }
    writing = false;
    updateSaveState();
  }

  function edit(mutate, { after = render, key, sheetError = false } = {}) {
    const id = opened;
    return enqueue((data) => {
      const w = (data.workouts ?? []).find((row) => row.id === id);
      if (!w) throw new Error('这次训练已不存在');
      const date = w.date;
      mutate(w, data);
      if (date !== w.date) {
        forgetSessionPosition(data, date, 'strength:' + w.id);
        forgetSessionPosition(data, w.date, 'strength:' + w.id);
      }
    }, { after, key, sheetError });
  }

  // The dock is hidden while a record or cardio form is open. Never replace
  // an active editor or pending save, even on a stale/programmatic activation.
  function openFromGym(record, closeSheet, onReturn) {
    if (opened || cardio.active() || failure || writing || jobs.length) {
      sheet('请先返回训练', '关闭', 'view').body.append(hint('请先完成当前训练记录的编辑或保存，再打开另一条记录。'));
      return;
    }
    closeSheet();
    showRecords();
    returnToGym = onReturn;
    if (record.cardio) enterCardio(() => cardio.detail(record, '训练历史'));
    else enter(record, { resume: true });
  }

  function finishRecord(savedCardioId) {
    const back = returnToGym;
    returnToGym = null;
    render({ focus: true, restoreLanding: true, savedCardioId: back ? undefined : savedCardioId });
    back?.();
  }

  function enter(w, { resume = false } = {}) {
    // Pin the actually viewed date, even when the initial implicit 'today'
    // changes at midnight while the editor is open.
    selectedDate ??= root.querySelector('.workout-day[aria-pressed="true"]')?.dataset.date ?? localWorkoutDate();
    landingScroll = document.getElementById('content').scrollTop;
    opened = w.id;
    if (w.running_since !== null) recentRunning = w.id;
    const remembered = resume ? resumeViews.get(w.id) : null;
    resumeViews.delete(w.id);
    expanded.clear();
    if (remembered) {
      for (const { id } of w.actions) if (remembered.expanded.has(id)) expanded.add(id);
    }
    reordering = false;
    render({ top: true, focus: true });
    if (remembered) document.getElementById('content').scrollTop = remembered.scroll;
  }
  function leave() {
    const w = here();
    const from = w && w.running_since !== null && !returnToGym && supportsAnimation()
      ? root.querySelector('.workout-session-tools')?.getBoundingClientRect() : null;
    // Retain the view even if the user leaves before a timer start commits.
    if (w && (w.running_since !== null || writing)) {
      const scroll = reordering ? editorScroll : document.getElementById('content').scrollTop;
      resumeViews.set(w.id, { scroll, expanded: new Set(expanded) });
      if (w.running_since !== null) recentRunning = w.id;
    }
    opened = null;
    expanded.clear();
    reordering = false;
    finishRecord();
    if (from?.width && from.bottom > 0 && from.top < innerHeight && miniWorkout?.id === w.id) {
      const to = miniFace.getBoundingClientRect();
      if (!to.width) return;
      const x = from.left + from.width / 2 - to.left - to.width / 2;
      const y = from.top + from.height / 2 - to.top - to.height / 2;
      animate(miniFace, {
        transform: ['translate(' + x + 'px,' + y + 'px) scale(' + from.width / to.width + ')', 'none'],
        opacity: [.65, 1],
      }, 395);
      animate(miniDot, { transform: ['none', 'scale(1.6)', 'none'] }, 200, 250);
    }
  }

  function create(make) {
    if (root.hidden || opened || jobs.length || failure) return;
    const w = make();
    enqueue((data) => (data.workouts ??= []).push(w), { after: () => enter(w) });
  }

  // Both launch surfaces use this exact controller and the existing workout
  // queue, then open an ordinary stopped-session editor after commit.
  let planLaunch=null;
  const canLaunchPlan=()=>!opened&&!cardio.active()&&!failure&&!writing&&!jobs.length;
  function openPlanWorkout(plan=null) {
    if(planLaunch?.open||document.querySelector('dialog[open]'))return;
    if(!canLaunchPlan()) {
      sheet('请先返回训练','关闭','view').body.append(hint('请先完成当前训练记录的编辑或保存，再创建训练'));
      return;
    }
    const dialog=openPlanTraining({
      current,plan,
      create:async(expected,selections,acceptedMissingGym)=>{
        if(!canLaunchPlan())throw new Error('请先完成当前训练记录的编辑或保存');
        let session;
        await enqueue(data=>{
          session=workoutFromPlan(data,expected,selections,acceptedMissingGym);
          (data.workouts??=[]).push(session);
        },{sheetError:true});
        return session;
      },
      enter:session=>{showRecords();enter(session);},
    });
    planLaunch=dialog;
    dialog.addEventListener('close',()=>{if(planLaunch===dialog)planLaunch=null;},{once:true});
  }

  function metadata(w, group) {
    const panel = sheet(group === 'name' ? '训练名称' : '日期与健身房');
    let controls, fields;
    if (group === 'name') {
      const name = input('训练名称', w.name);
      name.name = 'workout-name';
      name.maxLength = Math.max(120, w.name.length);
      name.required = true;
      controls = [field('训练名称', name)];
      fields = () => ({ name: name.value.trim() || '训练' });
    } else {
      const date = input('日期', w.date);
      date.type = 'date';
      date.name = 'workout-date';
      date.value = w.date;
      date.required = true;
      const gym = input('健身房', '', 'select');
      gym.name = 'workout-gym';
      gym.append(el('option', '', '不选择健身房'));
      gym.firstElementChild.value = '';
      const gyms = gymDisplayOrder(current().data);
      if (w.gym_id && !gyms.some((row) => row.id === w.gym_id)) {
        const former = el('option', '', w.gym_name + '（已删除）');
        former.value = w.gym_id;
        gym.append(former);
      }
      for (const row of gyms) {
        const option = el('option', '', gymTitle(row));
        option.value = row.id;
        gym.append(option);
      }
      gym.value = w.gym_id ?? '';
      controls = [field('日期', date), field('健身房（可选）', gym)];
      fields = () => {
        if (!validWorkoutDate(date.value)) throw new Error('请选择有效日期');
        const selected = gyms.find((row) => row.id === gym.value);
        return {
          date: date.value, gym_id: gym.value || null,
          gym_name: selected ? selected.name : gym.value ? w.gym_name : '',
        };
      };
    }
    submit(panel, controls, async () => {
      const patch = fields();
      await edit((next) => Object.assign(next, patch), { sheetError: true });
      panel.dialog.close();
    });
  }

  function details(entry) {
    const panel = sheet('历史与备注', '关闭', 'view');
    panel.dialog.classList.add('workout-details');
    const detailURLs = photoURLs();
    panel.dialog.addEventListener('close', () => detailURLs.release(), { once: true });
    panel.body.append(movementRow(entry, current(), detailURLs, () => {}));
    const box = panel.body.lastElementChild;
    const label = el('div', box.className);
    label.append(...box.childNodes);
    box.replaceWith(label);
    const section = (title, child) => el('section', 'workout-detail-section', el('h3', '', title), child);
    const data = current().data;
    panel.body.append(...workoutNotePanels(panel, current, entry,
      mutate => enqueue(mutate, {sheetError:true, after:refreshCatalog})));
    const history = historyList(workoutHistory(data, opened, entry));
    panel.body.append(section('动作历史', history));
    // Reveal the sheet without moving its native backdrop hit boundary.
    animate(panel.dialog, { clipPath: [
      'inset(100% 0 -24px round 28px)', 'inset(-24px -24px -24px round 28px)',
    ] }, 285);
    const latest = history.querySelector('.workout-history-item');
    animate(latest, { transform: ['translateY(14px)', 'none'], opacity: [.35, 1] }, 205, 85);
    for (const tile of latest?.querySelectorAll('.workout-history-set:not(:has(.warmup))') ?? []) {
      animate(tile, { backgroundColor: ['var(--well)', '#c8dbff', 'var(--well)'] }, 240, 160);
    }
  }

  function openPicker(w) {
    if (failure) return;
    chooseMovements({
      current,
      existing: new Set(w.actions.map(workoutActionKey)),
      add: async (selection) => {
        const additions = selection.map(({ row, action }) => workoutAction(row, action));
        for (const entry of additions) entry.sets.push(createWorkoutSet(entry));
        return edit((next) => {
          const used = new Set(next.actions.map(workoutActionKey));
          next.actions.push(...additions.filter((entry) => !used.has(workoutActionKey(entry))));
        }, {
          sheetError: true, after: () => {
            if (additions.length) expanded.add(additions[0].id);
            render();
          },
        });
      },
    });
  }

  function replaceMovement(entry) {
    const w = here();
    if (!w || failure || isHistoricalOrphan(entry)) return;
    chooseMovements({
      current, title: '替换动作', single: true, initialGym: w.gym_id ?? '',
      existing: new Set(w.actions.map(workoutActionKey)),
      add: async ([{ row, action }]) => {
        const key = workoutActionKey(actionTarget(row, action));
        return edit((next, data) => {
          const [live] = query(data, { scope: (equipment, candidate) =>
            workoutActionKey(actionTarget({ equipment }, candidate)) === key });
          if (!live) throw new Error('动作已更新，请重新选择');
          replaceWorkoutAction(next, entry.id, workoutAction(live, live.actions[0]));
        }, { sheetError: true });
      },
    });
  }

  // A palette change only repaints the mark. Keep the live set inputs mounted.
  function syncTitleColor() {
    const title = root.querySelector('.workout-title h1'), workout = here();
    if (title && workout) title.dataset.workoutColor = workoutBadgeColor(workout, current().data.calendar_color_rules);
  }

  function chooseCalendarColor(w) {
    const panel = sheet('日历颜色', '取消', 'picker');
    const palette = el('div', 'workout-color-palette');
    const follows = !Object.hasOwn(w, 'calendar_color');
    const selected = !follows && typeof w.calendar_color === 'string' && Object.hasOwn(calendarPalette, w.calendar_color) ? w.calendar_color : null;
    const follow = button('跟随规则', () => panel.run(async () => {
      if (!follows) await edit(next => { delete next.calendar_color; }, {sheetError: true, after: syncTitleColor});
      panel.dialog.close();
    }), 'menu');
    follow.setAttribute('aria-pressed', String(follows));
    for (const [key, label] of Object.entries(calendarPalette)) {
      const sample = el('span', 'workout-color-sample', key === selected ? icon('check') : '');
      sample.dataset.workoutColor = key;
      const choice = button(sample, () => panel.run(async () => {
        if (key !== selected) {
          await edit(next => setCalendarColor(next, key), {sheetError: true, after: syncTitleColor});
        }
        panel.dialog.close();
      }), 'workout-color-choice');
      choice.setAttribute('aria-pressed', String(key === selected));
      choice.append(el('span', '', label));
      palette.append(choice);
    }
    panel.body.append(palette, follow);
  }

  function workoutMenu(w) {
    const panel = sheet('训练选项', '取消', 'menu');
    panel.body.append(
      button('编辑日期与健身房', () => { panel.dialog.close(); metadata(w, 'meta'); }, 'menu'),
      button('日历颜色', () => { panel.dialog.close(); chooseCalendarColor(here()); }, 'menu'),
      button('删除这次训练', () => {
        panel.dialog.close();
        confirmChange('将删除这次训练的所有动作和组。此操作无法撤销。', '删除训练', async () => {
          const confirm = document.querySelector('dialog[open]');
          await enqueue(data=>deleteSessionRecord(data,w,false),{sheetError:true,after:leave});
          confirm?.close();
        });
      }, 'menu danger')
    );
  }

  function enterOrder() {
    editorScroll = document.getElementById('content').scrollTop;
    reordering = true;
    render({ top: true, focus: true });
  }

  function removeMovement(entry) {
    closeRevealedSwipe();
    const label = movementDescription(entry);
    confirmChange('将从本次训练移除「' + label + '」及其所有组，不影响动作库或其他训练。', '移除动作', async () => {
      await edit((w) => { w.actions = w.actions.filter((item) => item.id !== entry.id); }, { sheetError: true });
      expanded.delete(entry.id);
      document.querySelector('dialog[open]')?.close();
    });
  }

  function mutateAction(w, id, mutate) {
    const entry = w.actions.find((item) => item.id === id);
    if (!entry) throw new Error('训练动作已不存在');
    mutate(entry);
  }

  function saveOrder(id, beforeId) {
    edit((w) => {
      const old = w.actions.findIndex((entry) => entry.id === id);
      if (old < 0 || (beforeId && !w.actions.some((entry) => entry.id === beforeId))) {
        throw new Error('动作顺序已变化，请重试');
      }
      const [entry] = w.actions.splice(old, 1);
      const position = beforeId ? w.actions.findIndex((other) => other.id === beforeId) : w.actions.length;
      w.actions.splice(position, 0, entry);
    }, { after: () => {} });
  }

  function sortableView(w, scroller) {
    const done = button('完成', () => {
      reordering = false;
      render();
      scroller.scrollTop = editorScroll;
      root.querySelector('.workout-order-trigger')?.focus({ preventScroll: true });
    }, 'accent workout-order-done');
    done.setAttribute('aria-label', '完成排序');
    const heading = el('h1', '', '动作排序');
    const header = el('div', 'workout-order-header',
      el('div', 'workout-order-top', saveMark, done), heading, hint('拖动右侧手柄调整顺序'));
    const live = el('span', 'workout-sr');
    live.role = 'status';
    const list = el('div', 'workout-sort-list');
    list.role = 'list';
    function announce(message) { live.textContent = message; }
    function place(row, next, handle, keepFocus, dragTop) {
      if (row.nextElementSibling === next) return;
      const before = new Map();
      if (supportsAnimation()) {
        for (const item of list.children) before.set(item, item.getBoundingClientRect().top);
        if (dragTop !== undefined) before.set(row, dragTop);
      }
      // DOM reordering can scroll-anchor to a neighboring row. Keep the
      // user's actual drop viewport before ensuring the moved row is visible.
      const dropTop = scroller.scrollTop;
      if (typeof list.moveBefore === 'function') list.moveBefore(row, next);
      else list.insertBefore(row, next);
      saveOrder(row.dataset.sortAction, next?.dataset.sortAction ?? null);
      const position = [...list.children].indexOf(row) + 1;
      scroller.scrollTop = dropTop;
      row.scrollIntoView({ block: 'nearest' });
      if (keepFocus) handle.focus({ preventScroll: true });
      announce(row.querySelector('.title').textContent + '，第 ' + position + ' 项');
      if (scroller.scrollTop !== dropTop) return;
      // Read all final positions before applying any transforms.
      for (const [item, top] of before) before.set(item, top - item.getBoundingClientRect().top);
      for (const [item, dy] of before) {
        if (!dy && item !== row) continue;
        const frames = { transform: ['translateY(' + dy + 'px)', 'none'] };
        if (item === row) Object.assign(frames, {
          position: ['relative', 'relative'], zIndex: [1, 1], backgroundColor: ['white', 'white'],
          boxShadow: ['0 4px 14px #1d345530', 'none'],
        });
        animate(item, frames, 315);
      }
    }
    function nudge(row, handle, step) {
      const neighbor = step < 0 ? row.previousElementSibling : row.nextElementSibling;
      if (neighbor) place(row, step < 0 ? neighbor : neighbor.nextElementSibling, handle, true);
    }
    function choices(row, handle) {
      const panel = sheet('调整动作位置', '取消', 'menu');
      const up = button('上移动作', () => { panel.dialog.close(); nudge(row, handle, -1); }, 'menu');
      const down = button('下移动作', () => { panel.dialog.close(); nudge(row, handle, 1); }, 'menu');
      up.disabled = !row.previousElementSibling;
      down.disabled = !row.nextElementSibling;
      panel.body.append(up, down);
    }
    for (const entry of w.actions) {
      const source = movementRow(entry, current(), urls, () => {});
      source.querySelector('.arrow').remove();
      const caption = el('div', 'row workout-sort-caption', ...source.childNodes);
      const row = el('div', 'workout-sort-row', caption);
      row.role = 'listitem';
      row.dataset.sortAction = entry.id;
      const handle = tool('grip', '调整' + movementDescription(entry) + '的顺序',
        () => { if (!gesture.takeClick()) choices(row, handle); }, 'workout-sort-grip');
      handle.draggable = false;
      handle.addEventListener('keydown', (event) => {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
        event.preventDefault();
        nudge(row, handle, event.key === 'ArrowUp' ? -1 : 1);
      });
      row.append(handle);
      list.append(row);
    }
    const gesture = orderGesture({ list, header, scroller, place, announce, grip:'.workout-sort-grip' });
    disposeOrder = gesture.dispose;
    root.replaceChildren(header, list, el('div', 'workout-footer workout-sort-footer', problem), live);
    return heading;
  }

  function setLine(set) {
    const line = el('div', 'workout-set');
    line.dataset.setId = set.id;
    line.classList.toggle('is-done', set.done);
    return line;
  }

  function rankChip(set, normalRank, interactive = false) {
    return el('span', 'workout-rank-chip' + (set.warmup ? ' warmup' : ''),
      set.warmup ? '热身' : String(normalRank).padStart(2, '0'),
      interactive ? icon('chevron') : '');
  }

  // Only a successful commit reaches this render. A queued edit may finish
  // after the user has collapsed the movement or left the editor.
  function renderSet(workoutId, actionId, id, added = false) {
    render();
    if (!id || opened !== workoutId || !supportsAnimation()) return;
    // Set IDs need only be unique within one movement.
    const movement = root.querySelector('[data-workout-action="' + CSS.escape(actionId) + '"]');
    const line = movement?.querySelector('[data-set-id="' + CSS.escape(id) + '"]');
    if (!line) return;
    if (added) {
      revealRows(line, 0, 300);
      animate(line, { opacity: [.15, 1, 1], backgroundColor: ['#c8dbff', '#dfebff', 'transparent'] }, 300, 48);
    } else {
      const check = line.querySelector('.workout-set-check[aria-pressed=true] svg');
      if (!check) return;
      animate(check, { transform: ['scale(.8)', 'scale(1.16)', 'none'] }, 250);
      animate(check.querySelector('path'), { strokeDasharray: ['20', '20'], strokeDashoffset: [20, 0] }, 205);
      const sweep = 'linear-gradient(90deg, transparent, #c8dbff, transparent)';
      animate(line, {
        backgroundImage: [sweep, sweep], backgroundRepeat: ['no-repeat', 'no-repeat'],
        backgroundSize: ['65% 100%', '65% 100%'], backgroundPosition: ['180% 0', '-190% 0'],
      }, 340);
    }
  }

  function revealRows(node, start, duration) {
    animate(node, {
      height: [start + 'px', node.offsetHeight + 'px'], minHeight: ['0px', '0px'], overflow: ['clip', 'clip'],
    }, duration);
  }

  function buildSet(entry, set, index, normalRank) {
    const line = setLine(set);
    const deleteSet = () => {
      closeRevealedSwipe();
      edit((w) => mutateAction(w, entry.id, (item) => {
        item.sets = item.sets.filter((row) => row.id !== set.id);
      }));
    };
    const rank = button(rankChip(set, normalRank, true), () => {
      closeRevealedSwipe();
      const menu = sheet('第 ' + (index + 1) + ' 组选项', '取消', 'menu');
      if (!set.done && set.unit !== entry.unit) {
        menu.body.append(button('改用 ' + entry.unit + '（清空重量）', () => {
          menu.dialog.close();
          changeLine((line) => switchDraftSetUnit(line, entry.unit));
        }, 'menu'));
      }
      menu.body.append(button(set.warmup ? '改为正式组' : '标为热身组', () => {
        menu.dialog.close();
        changeLine((line) => { line.warmup = !line.warmup; });
      }, 'menu'), button('删除这组', () => {
        menu.dialog.close();
        deleteSet();
      }, 'menu danger'));
    }, 'workout-set-rank');
    rank.setAttribute('aria-label', '第 ' + (index + 1) + ' 组选项');
    const update = (fn, options) => edit((w) => mutateAction(w, entry.id, (item) => {
      const row = item.sets.find((item) => item.id === set.id);
      if (!row) throw new Error('此组已不存在');
      fn(row, item);
    }), options);
    const changeLine = (fn) => update(fn);
    const mark = tool('check', '第 ' + (index + 1) + ' 组完成', () => {
      closeRevealedSwipe();
      const weight = parse(load.value), times = parse(reps.value);
      if (!set.done && (!validWeight(weight) || !validReps(times) || !canCompleteSet(entry, { weight, reps: times }))) {
        const first = !validWeight(weight) || (entry.equipment_id !== null && weight === null) ? load : reps;
        first.setCustomValidity(first === load ? '请输入有效重量' : '请输入有效次数');
        first.reportValidity();
        return;
      }
      const workoutId = opened;
      let completed;
      update((row, movement) => {
        row.done = !row.done && canCompleteSet(movement, row);
        completed = row.done;
      }, { after: () => renderSet(workoutId, entry.id, completed && set.id) });
    }, 'workout-set-check');
    function syncCheck(done) {
      set.done = done;
      mark.setAttribute('aria-pressed', String(done));
      line.classList.toggle('is-done', done);
    }
    syncCheck(set.done);
    const recordedUnit = el('small', 'workout-recorded-unit');
    function syncRecordedUnit(row) {
      recordedUnit.textContent = row.weight !== null && row.unit !== entry.unit ? row.unit : '';
    }
    syncRecordedUnit(set);
    function parse(raw) {
      const value = raw.normalize('NFKC').trim().replace(',', '.');
      return !value ? null : /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value) ? Number(value) : NaN;
    }
    function numeric(kind, fieldLabel, accepted) {
      const control = input('第 ' + (index + 1) + ' 组' + fieldLabel, set[kind]);
      control.name = kind + '-' + set.id;
      control.inputMode = kind === 'weight' ? 'decimal' : 'numeric';
      control.enterKeyHint = 'done';
      control.maxLength = 12;
      control.autocomplete = 'off';
      control.placeholder = kind === 'weight' ? '填重量' : '填次数';
      control.oninput = () => {
        control.setCustomValidity('');
        const value = parse(control.value);
        if (!accepted(value)) return;
        const patch = (row, movement) => {
          // A first weight uses the selected unit, even on a checked
          // bodyweight set. Editing a recorded weight retains its unit.
          if (kind === 'weight' && row.weight === null && value !== null)
            row.unit = movement.unit;
          row[kind] = value;
          if (!canCompleteSet(movement, row)) row.done = false;
        };
        const key = set.id + ':' + kind;
        update(patch, { key, after: () => {
          const latest = here()?.actions.find((a) => a.id === entry.id)?.sets.find((s) => s.id === set.id);
          if (latest) {
            syncCheck(latest.done);
            syncRecordedUnit(latest);
          }
        } });
      };
      control.onblur = () => {
        const value = parse(control.value);
        if (!accepted(value)) {
          control.setAttribute('aria-invalid', 'true');
          control.setCustomValidity(kind === 'weight' ? '重量须为 0–99999' : '次数须为 1–9999 的整数');
        } else control.removeAttribute('aria-invalid');
      };
      control.onkeydown = (event) => { if (event.key === 'Enter' && !event.isComposing) control.blur(); };
      return control;
    }
    const load = numeric('weight', '重量', validWeight);
    const reps = numeric('reps', '次数', validReps);
    line.append(rank, el('div', 'workout-number', load, recordedUnit),
      el('div', 'workout-number', reps), mark);
    return deletionSwipe(line, 'workout-set-swipe', '删除第 ' + (index + 1) + ' 组', deleteSet);
  }

  function deletionSwipe(content, className, label, onDelete) {
    const remove = button('删除', onDelete, 'workout-swipe-delete');
    remove.setAttribute('aria-label', label);
    // Keep the action unavailable to focus/activation while offscreen or
    // only partially revealed. Each row also has a visible non-swipe route.
    remove.inert = true;
    const swipe = el('div', className, content, remove);
    swipe.addEventListener('scroll', () => {
      if (!swipe.isConnected || root.hidden) return;
      const offset = Math.max(0, swipe.scrollLeft);
      if (offset > 1) {
        if (revealedSwipe && revealedSwipe !== swipe) closeRevealedSwipe();
        revealedSwipe = swipe;
      } else if (revealedSwipe === swipe) revealedSwipe = null;
      remove.inert = offset < swipe.scrollWidth - swipe.clientWidth - 1;
    }, {passive: true});
    return swipe;
  }

  function setLabels(unit) {
    return el('div', 'workout-set workout-set-labels',
      el('span', '', '组'), el('span', 'workout-unit-label', unit),
      el('span', 'workout-reps-label', '次数'), el('span', '', '完成'));
  }

  function historicalSets(entry) {
    const region = el('section', 'workout-archive-sets');
    region.setAttribute('aria-label', '组记录（只读）');
    if (!entry.sets.length) {
      region.append(hint('没有组记录。'));
      return region;
    }
    // Null weights carry no measurement; explicit zero does. Only a
    // single recorded unit may be promoted to the read-only header.
    const units = new Set(entry.sets.filter(set => set.weight !== null).map(set => set.unit));
    const commonUnit = units.size === 1 ? [...units][0] : null;
    const list = el('div', 'workout-sets', setLabels(commonUnit ? '重量（' + commonUnit + '）' : '重量'));
    const number = (value, label, unit) => el('div', 'workout-number',
      el('span', 'workout-sr', label + (value === null ? '未记录' : '：')),
      el('span', 'workout-number-value' + (value === null ? ' is-missing' : ''), value === null ? '—' : String(value)),
      ...(unit === undefined ? [] : [el('small', 'workout-recorded-unit', unit)]));
    let rank = 0;
    for (const set of entry.sets) {
      if (!set.warmup) rank++;
      const line = setLine(set);
      line.append(
        el('span', 'workout-archive-rank', rankChip(set, rank)),
        number(set.weight, '重量', commonUnit || set.weight === null ? '' : set.unit),
        number(set.reps, '次数'),
        el('span', 'workout-set-check workout-archive-status',
          set.done ? icon('check') : el('span','workout-archive-incomplete','未完成'),
          set.done ? el('span', 'workout-sr', '已完成') : ''));
      list.append(line);
    }
    region.append(list);
    return region;
  }

  function movement(entry) {
    const frame = el('article', 'workout-movement');
    frame.dataset.workoutAction = entry.id;
    let open = expanded.has(entry.id);
    let pendingBody = [];
    const row = movementRow(entry, current(), urls, () => {
      const latest = here()?.actions.find(item => item.id === entry.id);
      if (!latest) return;
      closeRevealedSwipe();
      const scroller = document.getElementById('content');
      const scroll = scroller.scrollTop;
      const height = !open && supportsAnimation() ? frame.offsetHeight : 0;
      // Expansion changes view state only. Keep the existing header, photo
      // node and object URL (and all other rows) mounted across this change.
      open = !open;
      row.setAttribute('aria-expanded', String(open));
      updateMovementSubtitle(row, latest, !open);
      const arrow = row.querySelector('.arrow');
      arrow.classList.toggle('row-expanded', open);
      arrow.classList.toggle('row-collapsed', !open);
      arrow.replaceChildren(...(open ? [el('span')] : []));
      const saving = writing || jobs.length || failure;
      if (open) {
        expanded.add(entry.id);
        // A rapid close/reopen during a numeric write must keep the same
        // controls that own its pending completion callback. Otherwise
        // reconstruct from the latest committed values, as before.
        if (saving && pendingBody.length) frame.append(...pendingBody);
        else appendMovementBody(frame, latest);
        pendingBody = [];
      } else {
        expanded.delete(entry.id);
        const body = [...frame.children].slice(1);
        pendingBody = saving ? body : [];
        for (const node of body) node.remove();
      }
      row.focus({ preventScroll: true });
      scroller.scrollTop = scroll;
      if (height) {
        revealRows(frame, height, 310);
        animate(arrow.firstElementChild, { transform: ['rotate(-180deg)', 'none'] }, 250);
      }
    }, { expanded: open });
    // Rotate only the ink. The arrow column stays aligned at fractional widths.
    if (open) row.querySelector('.row-expanded').append(el('span'));
    const orphan = isHistoricalOrphan(entry);
    const label = movementDescription(entry);
    const head = el('div', 'workout-action-header', row);
    // Keep the same info column for archived entries without implying they
    // have shared history or notes. The delete action no longer occupies it.
    if (orphan) head.append(Object.assign(el('span'), { ariaHidden: 'true' }));
    else head.append(tool('info', '查看' + label + '的详情', () => {
      closeRevealedSwipe();
      details(entry);
    }, 'accent'));
    frame.append(deletionSwipe(head, 'workout-action-swipe', '删除动作：' + label, () => removeMovement(entry)));
    if (open) appendMovementBody(frame, entry);
    return frame;
  }

  function appendMovementBody(frame, entry) {
    const deleteButton = button('删除动作', () => removeMovement(entry), 'workout-delete-action danger');
    if (isHistoricalOrphan(entry)) {
      frame.append(historicalSets(entry), el('div', 'workout-movement-footer',
        el('div', 'workout-movement-footer-right', deleteButton)));
      return;
    }
    const units = el('span', 'workout-unit-picker');
    units.setAttribute('role', 'radiogroup');
    units.setAttribute('aria-label', '重量单位');
    for (const unit of workoutUnits) {
      const choice = el('input');
      choice.type = 'radio';
      choice.name = 'unit-' + entry.id;
      choice.value = unit;
      choice.checked = unit === entry.unit;
      choice.onchange = () => {
        if (!choice.checked) return;
        edit((w) => mutateAction(w, entry.id, (item) => {
          item.unit = unit;
          for (const s of item.sets)
            if (!s.done && s.weight === null) s.unit = unit;
        }), { after: () => {
          const restore = document.activeElement === choice;
          render();
          if (restore) {
            const picker = root.querySelector('[data-workout-action="' + entry.id + '"] .workout-unit-picker');
            picker?.querySelector('input:checked')?.focus({ preventScroll: true });
          }
        } });
      };
      units.append(el('label', '', choice, el('span', '', unit)));
    }
    const labels = setLabels(units);
    const setList = el('div', 'workout-sets', labels);
    let rank = 0;
    entry.sets.forEach((s, i) => { if (!s.warmup) rank++; setList.append(buildSet(entry, { ...s }, i, rank)); });
    frame.append(setList, el('div', 'workout-movement-footer', button('＋ 新增一组', () => {
      const workoutId = opened;
      let id;
      edit((w) => mutateAction(w, entry.id, (item) => {
        const set = createWorkoutSet(item);
        item.sets.push(set);
        id = set.id;
      }), { after: () => renderSet(workoutId, entry.id, id, true) });
    }, 'workout-add-set accent'), el('div', 'workout-movement-footer-right',
      button('替换动作', () => replaceMovement(entry), 'workout-replace-action accent'), deleteButton)));
  }

  function render({ top = false, focus = false, restoreLanding = false, savedCardioId } = {}) {
    closeRevealedSwipe();
    disposeTypeMenu?.();
    gymBack = menuButton = cardioHistoryButton = disposeTypeMenu = null;
    if (tick !== null) clearInterval(tick);
    tick = null;
    disposeOrder?.();
    disposeOrder = null;
    disposeCalendar?.();disposeCalendar=null;
    urls.release();
    if (cardio.active()) { cardio.render(); syncMini(); return; }
    const w = here();
    let title;
    const scroller = document.getElementById('content');
    const previousScroll = scroller.scrollTop;
    if (!w) {
      opened = null;
      root.classList.remove('workout-open');
      title = el('h1', '', '训练');
      const typePicker = workoutTypePicker(create, () => enterCardio(cardio.create), () => openPlanWorkout(), () => { if (canLaunchPlan() && !root.hidden) openWodPicker(); });
      menuButton = typePicker.trigger;
      disposeTypeMenu = typePicker.dispose;
      const today = localWorkoutDate();
      const data = current().data;
      // A tab switch can remount the calendar before an already accepted
      // storage transaction resolves. Keep the remounted controls inert
      // until it settles, then rebuild only that newer calendar instance.
      const persistCalendar=async mutate=>{
        pendingCalendarWrite=true;
        let rejected=null;
        try{return await enqueue(mutate,{sheetError:true});}
        catch(error){rejected=error;throw error;}
        finally{
          pendingCalendarWrite=false;
          const mounted=root.querySelector('.workout-calendar');
          if(!root.hidden&&mounted&&mounted!==calendar){
            render();
            if(rejected){
              const warning=el('p','day-inline-problem','训练记录未保存，已保留原有资料。'+rejected.message);
              warning.setAttribute('role','alert');
              root.querySelector('.workout-records')?.append(warning);
            }
          }
        }
      };
      const calendar = workoutCalendar({
        initialSaving:pendingCalendarWrite,
        savedCardioId: root.hidden ? undefined : savedCardioId,
        today, selected: selectedDate ?? today, displayed: displayedMonth, anchorDay: calendarAnchor, workouts: calendarSessions(data), rules: data.calendar_color_rules,
        dayOrder: data.session_day_order, plans: data.calendar_plans,
        onPlan:(date, previous)=>editCalendarPlan({date, previous, data:current().data,
          persist:mutate=>enqueue(mutate,{sheetError:true,after:()=>{ if (!root.hidden && !here() && !cardio.active()) render(); }}),
        }),
        onOrder:(date,expected,order)=>persistCalendar(draft=>saveDayOrder(draft,date,expected,order)),
        onDelete:session=>persistCalendar(draft=>deleteSessionRecord(draft,session,session.cardio===true)),
        onSelect: (date, displayed, anchor) => { selectedDate = date; displayedMonth = displayed; calendarAnchor = anchor; },
        onOpen: (session) => session.cardio === true ? enterCardio(() => cardio.detail(session)) : enter(session),
      });
      disposeCalendar=calendar.disposeManagement;
      const history = cardioHistoryButton = button('有氧历史', () => enterCardio(cardio.history), 'cardio-history-link');
      const settings = button(el('span', 'tool-face', icon('settings')), showSettings, 'secondary-tool');
      settings.id = 'open-settings';
      settings.setAttribute('aria-label', '设置');
      root.replaceChildren(el('header', '', el('div', 'heading', title,
        el('div', 'cardio-landing-tools heading-tools', history, settings, typePicker.host))), calendar,
        el('div', 'workout-footer workout-sort-footer', problem));
    } else if (reordering) {
      title = sortableView(w, scroller);
    } else {
      root.classList.add('workout-open');
      title = el('h1', '', w.name);
      const back = button(el('span', '', icon('back'), returnToGym ? '训练历史' : '训练'), leave, 'workout-back accent');
      if (returnToGym) gymBack = back;
      back.setAttribute('aria-label', returnToGym ? '返回场馆训练历史' : '返回训练记录');
      const menu = tool('more', '训练选项', () => workoutMenu(w));
      const editName = tool('edit', '编辑训练名称', () => metadata(w, 'name'), 'workout-muted');
      const meta = button(el('span', '', icon('calendar'), showDate(w.date)), () => metadata(w, 'meta'), 'workout-meta');
      meta.setAttribute('aria-label', '编辑日期与健身房');
      if (w.gym_name) meta.append(el('span', '', icon('pin'), w.gym_name));
      const time = el('span', 'workout-time', showElapsed(elapsedWorkout(w)));
      const running = w.running_since !== null;
      if (running && !root.hidden) {
        tick = setInterval(() => { time.textContent = showElapsed(elapsedWorkout(w)); }, 500);
      }
      const timer = button(el('span', '', icon(running ? 'stop' : 'play'), running ? '停止' : '开始'), () => {
        const now = Date.now();
        edit((next) => toggleWorkoutTimer(next, now), { after: () => {
          if ((current().data.workouts ?? []).some(record => record.id === w.id && record.running_since !== null))
            recentRunning = w.id;
          render();
        } });
      }, 'workout-timer-toggle');
      timer.setAttribute('aria-label', running ? '停止训练计时' : '开始训练计时');
      const sessionEnd = el('span', 'workout-session-end', saveMark);
      if (w.actions.length > 1) {
        const sort = button(el('span', '', sortIcon(), '排序'), enterOrder, 'workout-order-trigger');
        sort.setAttribute('aria-label', '调整动作顺序');
        sessionEnd.append(sort);
      }
      const controls = el('div', 'workout-top', back, menu);
      const toolbar = running ? el('div', 'workout-running-toolbar', controls) : null;
      const progress = el('div', 'workout-set-progress');
      for (const [kind, label] of [['warmup', '热身组'], ['formal', '正式组']]) {
        const column = el('div', 'workout-progress-column',
          el('span', 'workout-progress-label', label),
          el('span', 'workout-progress-number',
            el('span', 'workout-progress-done'), el('span', 'workout-progress-total')));
        column.dataset.progress = kind;
        progress.append(column);
      }
      const overview = el('div', 'workout-overview',
        el('div', 'workout-title', title, editName, progress),
        meta,
        el('div', 'workout-session-tools', el('span', 'workout-timer', icon('time'), time, timer), sessionEnd));
      const head = el('div', 'workout-page-head', running ? '' : controls, overview);
      const items = el('div', 'workout-movements');
      if (!w.actions.length) {
        items.append(el('section', 'empty', el('h2', '', '还没有动作'), hint('从动作库选择这次训练的动作。')));
      }
      w.actions.forEach((entry) => items.append(movement(entry)));
      const add = button('＋ 添加动作', () => openPicker(w), 'workout-add-action');
      add.setAttribute('aria-label', '添加动作');
      root.replaceChildren(...(toolbar ? [toolbar] : []), head, items, el('div', 'workout-footer', add, problem));
      syncTitleColor();
      syncSetProgress();
    }
    title.id = 'records-heading';
    title.tabIndex = -1;
    if (focus && !root.hidden) title.focus({ preventScroll: true });
    if (!root.hidden) scroller.scrollTop = restoreLanding ? landingScroll : top ? 0 : previousScroll;
    updateSaveState();
  }

  render();
  return {
    openFromGym,
    openPlanWorkout,
    acceptSavedHiit(date, savedCardioId) {
      if (root.hidden || opened || cardio.active()) return;
      const changed = selectedDate !== date;
      selectSavedDate(date);
      render({top:changed,focus:true,savedCardioId});
    },
    refresh: () => { if (!root.hidden) render(); },
    transition: () => {
      if (!root.hidden) render();
      else {
        closeRevealedSwipe();
        if (tick !== null) { clearInterval(tick); tick = null; }
        disposeTypeMenu?.();
        disposeOrder?.();
        disposeCalendar?.();disposeCalendar=null;
        syncMini();
      }
    },
    ready: () => jobs.length === 0 && !failure,
    reset: () => {
      closeRevealedSwipe();
      returnToGym = null;
      cardio.reset();
      opened = selectedDate = null;
      displayedMonth = calendarAnchor = undefined;
      landingScroll = 0;
      expanded.clear();
      recentRunning = null;
      resumeViews.clear();
      reordering = false;
      if (!root.hidden) render();
      else syncMini();
    },
  };
}
