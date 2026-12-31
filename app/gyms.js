import { button, primaryCreate, el, hint, image, sheet, confirmChange, field, input, submit } from './ui.js';
import { check, linkEquipment, newId, remove, upsert } from './model.js';
import { linkPicker } from './link-picker.js';
import { photoField } from './photo-field.js';
import { photoURLs } from './photos.js';
import { query } from './query.js';
import { catalogDisplayRow, gymCover } from './catalog-row.js';
export { gymCover } from './catalog-row.js';
import { orderGesture, sortIcon, gripIcon } from './list-order.js';
import { gymDisplayOrder } from './gym-order.js';
import { calendarSessions, dateLabel, groupWorkoutDates, workoutRecordRow } from './workout-calendar.js';
import { mountGymFilters } from './gym-filters.js';
import { catalogFilterIcon } from './list.js';
import { venuePlansForGym, venueGroupHeading, appendVenuePlanRows } from './venue-group-list.js';
import { momentTimeline } from './moments.js';

export function moveGymBefore(data, id, beforeId) {
  const ids = gymDisplayOrder(data).map(gym => gym.id);
  const from = ids.indexOf(id);
  check(from >= 0 && (beforeId === null || ids.includes(beforeId)), '健身房列表已变化，请重新排序');
  if (id === beforeId || (ids[from + 1] ?? null) === beforeId) return false;
  ids.splice(from, 1);
  ids.splice(beforeId === null ? ids.length : ids.indexOf(beforeId), 0, id);
  data.gym_order = {version:1, ids};
  return true;
}

// A workout's stored local date, not its creation time, is the training day.
export function strengthDaysByGym(workouts = []) {
  const days = new Map();
  for (const {gym_id, date} of workouts) {
    if (!gym_id) continue;
    if (!days.has(gym_id)) days.set(gym_id, new Set());
    days.get(gym_id).add(date);
  }
  return days;
}

function setVisitCount(badge, count) {
  badge.firstElementChild.textContent = String(count);
  badge.setAttribute('aria-label', '力量训练 ' + count + ' 天');
}

function visitMetric(count) {
  const badge = el('span', 'gym-visit-count', el('span'));
  badge.setAttribute('role', 'img');
  setVisitCount(badge, count);
  return badge;
}

export function linkedEquipment(data, gymId) {
  if (!gymId || !data.gyms.some((gym) => gym.id === gymId)) return [];
  return query(data, { gym: gymId });
}

// A count is the same distinct visible catalog rows as the gym detail, not
// variant count, physical inventory or archived-only machine links.
function linkedRowCounts(data) {
  const visibleIds = new Set(query(data).filter(row => row.equipment).map(row => row.equipment.id));
  const idsByGym = new Map();
  for (const {gym_id, equipment_id} of data.gym_equipment) {
    if (!visibleIds.has(equipment_id)) continue;
    if (!idsByGym.has(gym_id)) idsByGym.set(gym_id, new Set());
    idsByGym.get(gym_id).add(equipment_id);
  }
  return idsByGym;
}

function equipmentMetric(count) {
  const metric = el('span', 'gym-equipment-count', catalogFilterIcon('type'), el('span', '', String(count)));
  metric.setAttribute('role', 'img');
  metric.setAttribute('aria-label', '已关联器械 ' + count + ' 项');
  return metric;
}

function explicitField(text, control) {
  control.id = 'gym-field-' + newId();
  const label = field(text, control);
  label.htmlFor = control.id;
  return label;
}

function gymList(cls) {
  const list = el('ul', cls);
  // Safari can drop list semantics with list-style:none; retain them for VoiceOver.
  list.setAttribute('role', 'list');
  return list;
}

function editGym(gym, snapshot, commit) {
  const p = sheet(gym ? '编辑健身房' : '添加健身房');
  p.dialog.classList.add('gym-editor');
  const city = input('城市（可选）', gym?.city);
  const name = input('健身房名称', gym?.name);
  name.required = true;
  name.pattern = '.*\\S.*';
  const photo = photoField(p, gym?.cover_image, snapshot.media.get(gym?.cover_image),
    '封面照片（可选）', '封面照片（可选）', { renderPreview: gymCover, removeLabel: '移除封面' });
  const id = gym?.id ?? newId();
  submit(p, [
    explicitField('健身房名称', name),
    explicitField('城市（可选）', city),
    photo.control,
  ], () => commit((data, media) => {
    // upsert merges into the existing stable record; legacy notes/extensions
    // and the independent gym_equipment join table are left untouched.
    const prior = data.gym_order && gymDisplayOrder(data).map(gym => gym.id);
    upsert(data.gyms, { id, name: name.value.trim(), city: city.value.trim(), cover_image: photo.save(media) });
    if (prior) data.gym_order.ids = prior.includes(id) ? prior : [...prior, id];
  }));
}

function gymNotes(panel, { id, current, commit, setEditing }) {
  const section = el('section', 'gym-notes');
  const read = () => current().data.gyms.find(gym => gym.id === id)?.notes ?? '';
  const error = panel.dialog.querySelector('.error');
  let entry, keyboardFit;

  function render() {
    const value = read();
    if (value.trim()) {
      entry = button('编辑', edit, 'accent gym-note-entry');
      entry.setAttribute('aria-label', '编辑场馆备注');
      section.replaceChildren(el('div', 'gym-note-header', el('h3', '', '备注'), entry),
        el('p', 'copy gym-note-text', value));
    } else {
      entry = button('添加备注', edit, 'accent gym-note-entry');
      section.replaceChildren(entry);
    }
  }

  function finish() {
    keyboardFit?.abort();
    error.textContent = '';
    setEditing(false);
    render();
    entry.focus({ preventScroll: true });
  }

  function edit() {
    const control = input('备注', read(), 'textarea');
    control.placeholder = '例如：进门路线、场馆设施';
    control.name = 'notes';
    control.rows = 4;
    const original = control.value; // The native textarea normalizes newline sequences.
    const cancel = button('取消', finish, 'accent');
    const save = Object.assign(el('button', 'primary', '保存'), { type: 'submit' });
    const form = el('form', 'gym-note-form', explicitField('备注', control),
      el('div', 'gym-note-footer', cancel, save));
    let composing = false;
    form.addEventListener('compositionstart', () => { composing = true; });
    form.addEventListener('compositionend', () => { composing = false; });
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (composing) return;
      const next = control.value;
      if (next === original) { finish(); return; }
      let saved = false;
      await panel.run(async () => {
        await commit((data) => {
          const gym = data.gyms.find(row => row.id === id);
          check(gym, '这家健身房已不存在');
          if (next.trim()) gym.notes = next;
          else delete gym.notes;
        }, false, true);
        saved = true;
      });
      // Keep the same draft and its controls if validation or storage rejects.
      if (saved) finish();
    };
    setEditing(true);
    section.replaceChildren(form);
    control.focus({ preventScroll: true });
    form.scrollIntoView({ block: 'nearest' });
    // A tall cover can push the inline editor below the usable viewport when
    // an iPhone keyboard overlays it. Re-reveal the field after viewport fit.
    keyboardFit = new AbortController();
    panel.dialog.addEventListener('close', () => keyboardFit?.abort(), { once:true, signal:keyboardFit.signal });
    document.addEventListener('repfolio-viewport-fit', () => {
      if (document.activeElement === control && document.documentElement.hasAttribute('data-soft-keyboard')) {
        control.scrollIntoView({ block: 'nearest' });
      }
    }, { signal:keyboardFit.signal });
  }
  render();
  return section;
}

function gymDetail(id, options, resume) {
  const { current, commit, commitLinks, openEquipment, openWorkout } = options;
  const snapshot = current();
  const { data, media } = snapshot;
  const gym = data.gyms.find((row) => row.id === id);
  if (!gym) return;
  const p = sheet(gym.name, '关闭', 'view');
  p.dialog.classList.add('gym-detail');
  const urls = photoURLs();
  p.dialog.addEventListener('close', () => urls.release(), { once: true });
  const src = urls.get(media.get(gym.cover_image));
  p.body.append(el('div', 'gym-cover', gymCover(src)));
  const edit = button('编辑健身房', () => editGym(gym, snapshot, commit), 'accent gym-identity-entry');
  const identity = el('div', 'gym-identity', ...(gym.city?.trim() ? [hint(gym.city)] : []), edit);
  const equipmentHeading = el('h3');
  const equipmentBody = el('div');
  const manage = button('管理', () => {
    const catalog = current().data;
    const byGym = new Set(catalog.gym_equipment.filter((link) => link.gym_id === id)
      .map((link) => link.equipment_id));
    linkPicker(p, {
      title: '选择器械', searchLabel: '搜索品牌、器械、型号或动作',
      selected: byGym, equipmentCatalog: current,
      save: (selected) => commitLinks((draft) => linkEquipment(draft, id, selected)),
      refresh: renderEquipment, invoker: manage,
    });
  }, 'accent');
  manage.setAttribute('aria-label', '管理器械');
  function renderEquipment() {
    const next = current();
    const equipment = linkedEquipment(next.data, id);
    equipmentHeading.textContent = '场馆器械 · ' + equipment.length;
    if (equipment.length) {
      const list = gymList('gym-list gym-equipment catalog-list');
      for (const row of equipment) list.append(el('li', '', catalogDisplayRow(row, next.media, urls, openEquipment)));
      equipmentBody.replaceChildren(list);
    } else {
      equipmentBody.replaceChildren(hint('还没有关联器械。'));
    }
  }
  renderEquipment();
  const deleteGym = button('删除健身房', () => confirmChange(
    '将删除「' + gym.name + '」的资料和场馆关联，关联的器械和动作会保留。此操作无法撤销。',
    '删除健身房',
    () => commit((draft) => remove(draft, 'gyms', id))
  ), 'menu danger');
  const historyLabel = el('span');
  const history = button(historyLabel, () => showHistory(), 'menu gym-detail-entry gym-history-entry');
  // One projection for both the number and its rows. Refresh on entry if a
  // new snapshot arrived while the sheet was open.
  let historyData, sessions;
  function historySessions() {
    const latest = current().data;
    if (latest !== historyData) {
      historyData = latest;
      sessions = calendarSessions(latest, id);
      historyLabel.textContent = '训练历史 · ' + sessions.length;
    }
    return sessions;
  }
  historySessions();
  history.append(el('i', 'arrow'));
  function showHistory(position) {
    const detailScroll = p.dialog.scrollTop;
    const groups = groupWorkoutDates(historySessions(), current().data.session_day_order);
    const body = el('div', 'gym-history', hint(gym.name));
    // Share the calendar’s within-day session order, but keep gym-history
    // DATE headings newest first, including cardio-only days.
    for (const date of [...groups.keys()].sort().reverse()) {
      const time = el('time', '', dateLabel(date));
      time.dateTime = date;
      const section = el('section', '', el('h3', 'workout-day-heading', time));
      for (const session of groups.get(date)) {
        const row = workoutRecordRow(session, () => {
          const state = { historyScroll: p.dialog.scrollTop, detailScroll, focus: session.id, cardio: session.cardio };
          openWorkout(session, () => p.dialog.close(), () => gymDetail(id, options, state));
        }, { showGym: false });
        section.append(row);
        if (position?.focus === session.id && position.cardio === session.cardio) row.dataset.returnFocus = '';
      }
      body.append(section);
    }
    if (!groups.size) body.append(hint('还没有关联到这家健身房的训练记录。'));
    p.replace('训练历史', body, null, history, { backLabel: '返回', backdrop: 'view' });
    if (position) {
      body.querySelector('[data-return-focus]')?.focus({preventScroll:true});
      p.dialog.scrollTop = position.historyScroll;
    }
  }
  const plansLabel = el('span');
  const plansEntry = button(plansLabel, () => showPlans(), 'menu gym-detail-entry gym-plans-entry');
  plansEntry.append(el('i', 'arrow'));
  function boundPlans() {
    const plans = venuePlansForGym(current().data, id);
    plansLabel.textContent = '训练方案 · ' + plans.length;
    return plans;
  }
  boundPlans();
  function showPlans(position) {
    const detailScroll = p.dialog.scrollTop;
    const plans = boundPlans();
    const body = el('section', 'venue-gym-group', venueGroupHeading(gym.name, src));
    if (plans.length) {
      appendVenuePlanRows(body, plans, current().data.calendar_color_rules ?? [], planId => {
        const state = { view: 'plans', detailScroll, listScroll: p.dialog.scrollTop, focus: planId };
        p.dialog.close();
        options.openPlan(planId, () => gymDetail(id, options, state));
      });
    } else body.append(hint('还没有绑定到这家健身房的训练方案'));
    p.replace('训练方案', body, null, plansEntry, { backLabel: '返回', backdrop: 'view' });
    if (position) {
      [...body.querySelectorAll('.venue-plan-row')].find(row => row.dataset.id === position.focus)?.focus({preventScroll:true});
      p.dialog.scrollTop = position.listScroll;
    }
  }
  const momentsLabel = el('span');
  const momentsEntry = button(momentsLabel, showMoments, 'menu gym-detail-entry gym-moments-entry');
  momentsEntry.append(el('i', 'arrow'));
  function gymMoments() {
    const latest = current().data;
    const groups = latest.gyms.some(row => row.id === id) ?
      (latest.moments ?? []).filter(group => group.gym_id === id) : [];
    momentsLabel.textContent = '瞬间 · ' + groups.length;
    return groups;
  }
  gymMoments();
  function showMoments() {
    const groups = gymMoments();
    const body = el('div', 'gym-moments', hint(gym.name));
    const timeline = groups.length ? momentTimeline(current, null, { groups, readOnly: true }) : null;
    body.append(timeline ? timeline.section : hint('还没有关联到这家健身房的瞬间'));
    p.replace('瞬间', body, null, momentsEntry, {
      backLabel: '返回', backdrop: 'view', onLeave: timeline?.destroy,
    });
  }
  const management = el('div', '', history, plansEntry, momentsEntry,
    el('div', 'gym-detail-heading', equipmentHeading, manage), equipmentBody,
    el('div', 'gym-detail-danger', deleteGym));
  const close = p.dialog.querySelector('.bar-tools button');
  let editingNote = false;
  function setEditing(active) {
    editingNote = active;
    close.hidden = active;
    edit.inert = active;
    management.inert = active;
    if (active) p.dialog.setAttribute('closedby', 'none');
    else p.dialog.removeAttribute('closedby');
  }
  // The shared view policy protects the inline form from backdrop taps. Guard
  // the native cancel path as well, including Safari without closedby support.
  p.dialog.addEventListener('cancel', (event) => {
    if (editingNote) event.preventDefault();
  });
  p.body.append(identity, gymNotes(p, { id, current, commit, setEditing }), management);
  if (resume) {
    p.dialog.scrollTop = resume.detailScroll;
    if (resume.view === 'plans') showPlans(resume);
    else showHistory(resume);
  }
}

// The shell owns navigation, visibility and scroll. Mount once and pass the
// normal app snapshot/update callbacks so all edits use the same transaction.
export function mountGyms(container, options) {
  const { current, commit } = options;
  const heading = el('h1', '', '健身房');
  heading.id = 'gyms-heading';
  heading.tabIndex = -1;
  const add = primaryCreate('添加健身房', () => editGym(null, current(), commit));
  const sort = button(sortIcon(), () => setSorting(true), 'accent gym-order-toggle gym-order-trigger');
  sort.setAttribute('aria-label', '排序');
  const done = button('完成', () => setSorting(false), 'accent gym-order-toggle');
  done.setAttribute('aria-label', '完成健身房排序');
  const instructions = hint('拖动右侧手柄，或点一下手柄上下移动。');
  instructions.classList.add('gym-order-hint');
  const problem = el('p', 'gym-order-problem');
  problem.hidden = true;
  problem.setAttribute('role', 'alert');
  const live = el('span', 'gym-order-live');
  live.setAttribute('role', 'status');
  const controls = el('div', 'gym-order-controls', sort, add, done);
  const top = el('div', 'gym-view-top', el('div', 'heading', heading, controls), instructions, problem, live);
  const list = gymList('gym-list gym-locations');
  const empty = el('div', 'gym-empty', el('h2', '', '还没有健身房'), hint('添加一家健身房开始。'));
  const suggestion = hint('');
  const noMatches = el('div', 'gym-empty', el('h2', '', '没有匹配的健身房'), suggestion);
  const filters = mountGymFilters(() => {
    display();
    scroller.scrollTop = 0;
  });
  const panel = el('section', 'gym-view', top, filters.element, list, empty, noMatches);
  container.append(panel);
  const urls = photoURLs();
  const scroller = document.getElementById('content');
  const rows = new Map();
  let renderedWorkouts;
  function refreshVisits() {
    // Include rows temporarily filtered out, without disturbing focus or order.
    const {workouts} = current().data;
    if (container.hidden || workouts === renderedWorkouts) return;
    renderedWorkouts = workouts;
    const days = strengthDaysByGym(workouts);
    for (const [id, item] of rows) {
      setVisitCount(item.querySelector('.gym-visit-count'), days.get(id)?.size ?? 0);
    }
  }
  let sorting = false, saving = false, gesture = null, announcement = 0;

  function setSorting(active, returnFocus = true) {
    if (sorting === active || (active && filters.active) || (saving && returnFocus)) return;
    sorting = active;
    if (!active) {
      clearTimeout(announcement);
      live.textContent = '';
      problem.hidden = true;
    }
    render();
    if (returnFocus) (active ? done : sort).focus({preventScroll:true});
  }

  function announce(message) {
    live.textContent = '';
    clearTimeout(announcement);
    announcement = setTimeout(() => { live.textContent = message; }, 180);
  }

  async function place(row, next, _handle, keepFocus) {
    if (!sorting || saving || row.nextElementSibling === next) return;
    const id = row.dataset.gymId;
    const beforeId = next?.dataset.gymId ?? null;
    saving = true;
    list.setAttribute('aria-busy', 'true');
    done.disabled = true;
    problem.hidden = true;
    let saved = false;
    try {
      await commit(draft => moveGymBefore(draft, id, beforeId), false, true);
      saved = true;
    } catch (error) {
      // Keep the durable order and every gym visible; never present a failed
      // transaction as if it were applied. The same move can be retried.
      problem.textContent = '排序未保存，原顺序已保留。' + error.message;
      problem.hidden = false;
    } finally {
      saving = false;
      done.disabled = false;
      list.removeAttribute('aria-busy');
    }
    if (!sorting || container.hidden) return;
    const item = [...list.children].find(node => node.dataset.gymId === id);
    if (!item) return;
    const moved = item.querySelector('.gym-sort-grip');
    item.scrollIntoView({block:'nearest', inline:'nearest'});
    if (keepFocus) moved?.focus({preventScroll:true});
    if (saved) announce(item.querySelector('.title').textContent + '，第 ' + ([...list.children].indexOf(item) + 1) + ' 项');
  }

  function nudge(row, handle, step) {
    const neighbor = step < 0 ? row.previousElementSibling : row.nextElementSibling;
    if (neighbor) place(row, step < 0 ? neighbor : neighbor.nextElementSibling, handle, true);
  }

  function showMoveOptions(row, handle) {
    if (saving || gesture.takeClick()) return;
    const sheetView = sheet('调整健身房顺序', '取消', 'menu');
    const move = (step, text) => button(text, () => {
      sheetView.dialog.close();
      nudge(row, handle, step);
    }, 'menu');
    const up = move(-1, '向上移');
    const down = move(1, '向下移');
    up.disabled = !row.previousElementSibling;
    down.disabled = !row.nextElementSibling;
    sheetView.body.append(up, down);
  }

  // Keep the existing rows and cover URLs while typing or changing filters.
  function display() {
    const visible = filters.select();
    filters.show(visible.length, sorting || !rows.size);
    sort.hidden = sorting || filters.active || rows.size < 2;
    list.hidden = visible.length === 0;
    noMatches.hidden = !rows.size || visible.length > 0;
    if (!noMatches.hidden) suggestion.textContent = filters.emptyHint;
    list.replaceChildren(...visible.map(gym => rows.get(gym.id)));
  }

  function render() {
    const { data, media } = current();
    urls.release();
    gesture?.dispose();
    gesture = null;
    const gyms = gymDisplayOrder(data);
    renderedWorkouts = data.workouts;
    const days = strengthDaysByGym(renderedWorkouts);
    if (gyms.length < 2) sorting = false;
    const equipmentByGym = sorting ? null : linkedRowCounts(data);
    panel.classList.toggle('is-sorting', sorting);
    filters.refresh(data, gyms, media);
    add.hidden = sorting;
    done.hidden = !sorting;
    done.disabled = saving;
    instructions.hidden = !sorting;
    empty.hidden = gyms.length > 0;

    rows.clear();
    for (const gym of gyms) {
      const src = urls.get(media.get(gym.cover_image));
      const thumb = el('span', 'thumb', gymCover(src));
      const caption = el('span', 'caption', el('span', 'title', gym.name));
      const count = equipmentByGym?.get(gym.id)?.size ?? 0;
      if (sorting) {
        if (gym.city?.trim()) caption.append(el('span', 'sub', gym.city));
      } else if (gym.city?.trim() || count) {
        const subtitle = el('span', 'sub gym-row-subtitle');
        if (gym.city?.trim()) subtitle.append(el('span', 'clip', gym.city));
        if (count) subtitle.append(equipmentMetric(count));
        caption.append(subtitle);
      }
      const metric = visitMetric(days.get(gym.id)?.size ?? 0);
      if (sorting) {
        const grip = button(gripIcon(), () => showMoveOptions(item, grip), 'gym-sort-grip');
        grip.setAttribute('aria-label', '调整' + gym.name + '的顺序');
        grip.setAttribute('aria-keyshortcuts', 'ArrowUp ArrowDown');
        grip.draggable = false;
        const item = el('li', 'gym-sort-item', el('div', 'row gym-sort-caption', thumb, caption, metric), grip);
        item.dataset.gymId = gym.id;
        grip.addEventListener('keydown', event => {
          if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
          event.preventDefault();
          nudge(item, grip, event.key === 'ArrowUp' ? -1 : 1);
        });
        rows.set(gym.id, item);
        continue;
      }
      const row = button('', () => gymDetail(gym.id, options), 'row gym-row');
      row.dataset.gymId = gym.id;
      const arrow = el('span', 'arrow');
      arrow.setAttribute('aria-hidden', 'true');
      row.append(thumb, caption, el('span', 'gym-row-accessories', metric, arrow));
      rows.set(gym.id, el('li', '', row));
    }
    display();
    if (sorting) gesture = orderGesture({
      list, header:top, scroller, place, announce, grip:'.gym-sort-grip', enabled:() => !saving,
    });
  }

  render();
  return { render, refreshVisits, transition: () => {
    if (container.hidden) setSorting(false, false);
    else refreshVisits();
  } };
}
