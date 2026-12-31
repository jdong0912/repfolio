import { animate, animateSurface, supportsAnimation } from './motion.js';
import { orderedSessions } from './day-order.js';
import { mountDayManagement } from './day-order-sheet.js';
import { listEditIcon } from './list-order.js';
import { cardioTypes } from './cardio-model.js';
import { cardioDisplayName, cardioGlyph } from './cardio.js';
import { hiitSessionMeta } from './hiit-timer-model.js';
import { button, el, field, hint, input, sheet, submit } from './ui.js';
import { workoutBadgeColor, localWorkoutDate, validWorkoutDate } from './workout-model.js';

const iso = (year, month, day) => [String(year).padStart(4, '0'), String(month).padStart(2, '0'),
  String(day).padStart(2, '0')].join('-');
const parts = (date) => date.split('-').map(Number);
const labels = ['一', '二', '三', '四', '五', '六', '日'];

function monthDays(year, month) {
  for (let day = 31; day > 27; day--) if (validWorkoutDate(iso(year, month, day))) return day;
  return 0;
}

export function shiftWorkoutMonth(date, delta, day = parts(date)[2]) {
  const [year, month] = parts(date);
  const index = (year - 1) * 12 + month - 1 + delta;
  if (index < 0 || index >= 9999 * 12) return null;
  const nextYear = Math.floor(index / 12) + 1, nextMonth = index % 12 + 1;
  return iso(nextYear, nextMonth, Math.min(day, monthDays(nextYear, nextMonth)));
}

export function workoutMonthWeeks(date) {
  const [year, month] = parts(date);
  // The saved date is a calendar day, not an instant. UTC is only used to
  // calculate the weekday of the numeric Gregorian components.
  const first = new Date(0);
  first.setUTCFullYear(year, month - 1, 1);
  const offset = (first.getUTCDay() + 6) % 7;
  const last = monthDays(year, month);
  const prior = shiftWorkoutMonth(date, -1);
  const ahead = shiftWorkoutMonth(date, 1);
  const priorLength = prior ? monthDays(...parts(prior)) : 0;
  return Array.from({ length: Math.ceil((offset + last) / 7) }, (_, week) =>
    Array.from({ length: 7 }, (_, slot) => {
      const day = week * 7 + slot - offset + 1;
      if (day < 1) return prior ? { day: priorLength + day, date: iso(...parts(prior).slice(0, 2), priorLength + day) } : { day: null };
      if (day > last) return ahead ? { day: day - last, date: iso(...parts(ahead).slice(0, 2), day - last) } : { day: null };
      return { day, date: iso(year, month, day) };
    }));
}

export function groupWorkoutDates(workouts, order) {
  const byDate = new Map();
  for (const w of workouts) {
    if (!byDate.has(w.date)) byDate.set(w.date, []);
    byDate.get(w.date).push(w);
  }
  for (const [date, sessions] of byDate) byDate.set(date, orderedSessions(sessions, order?.[date]));
  return byDate;
}

// This is a read-only projection of saved facts. A running clock is not a recorded duration.
function compactDuration(seconds) {
  if (!(seconds >= 1)) return '';
  const minutes = Math.floor(seconds / 60);
  return minutes ? minutes + ' 分钟' : Math.floor(seconds) + ' 秒';
}

const metricText = {
  distance_km: n => n + ' km', floors: n => n + ' 层', steps: n => n + ' 步',
  elevation_m: n => '爬升 ' + n + ' m', power_w: n => n + ' W', slope_pct: n => '坡度 ' + n + '%',
  speed_level: n => '档位 ' + n, avg_hr_bpm: n => n + ' bpm',
};

export function recordFacts(record) {
  if (record.cardio === true) {
    const fields = cardioTypes[record.type].fields;
    const metric = Object.keys(metricText).find(k => fields.includes(k) && Number.isFinite(record[k]) && record[k] !== 0);
    return [compactDuration(record.duration_s), metric && metricText[metric](record[metric])].filter(Boolean);
  }
  let work = 0, warmup = 0;
  for (const action of record.actions) {
    for (const set of action.sets) {
      if (set.done !== true) continue;
      if (set.warmup === true) warmup++;
      else work++;
    }
  }
  return [work && '正式 ' + work + ' 组', warmup && '热身 ' + warmup + ' 组',
    compactDuration(record.elapsed_ms / 1000)].filter(Boolean);
}

function strengthGlyph() {
  // Four plate profiles and one shaft, optically centred in the same 24-unit frame as cardio.
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const bar = document.createElementNS(svg.namespaceURI, 'path');
  bar.setAttribute('d', 'M1.8 12h20.4M4.2 8.8v6.4m3.4-8.5v10.6m8.8-10.6v10.6m3.4-8.5v6.4');
  bar.setAttribute('transform', 'rotate(-23 12 12)');
  bar.setAttribute('fill', 'none');
  bar.setAttribute('stroke', 'currentColor');
  bar.setAttribute('stroke-width', '2.45');
  bar.setAttribute('stroke-linecap', 'round');
  svg.append(bar);
  return el('span', 'strength-glyph', svg);
}

// Calendar and gym history are two projections of the same saved sessions.
export function calendarSessions(data, gymId) {
  const inScope = r => gymId === undefined || r.gym_id === gymId;
  return [
    ...(data.workouts ?? []).filter(inScope).map(r => ({ ...r, cardio: false })),
    ...(data.cardio ?? []).filter(inScope).map(r => ({ ...r, cardio: true, name: cardioDisplayName(r) })),
  ];
}

export function workoutRecordRow(session, onOpen, { showGym = true } = {}) {
  const cardio = session.cardio === true;
  const facts = recordFacts(session);
  if (showGym && session.gym_name) facts.push(session.gym_name);
  const timed = cardio ? hiitSessionMeta(session) : null;
  const name = timed ? session.name + ' · ' + timed.wod_name : session.name;
  const label = el('span', 'workout-record-copy', el('span', 'workout-record-name', name));
  if (facts.length) {
    const line = el('span', 'workout-record-facts');
    facts.forEach((fact, i) => {
      const gym = showGym && session.gym_name && i === facts.length - 1;
      line.append(i ? ' · ' : '', el('span', gym ? 'workout-record-gym' : '', fact));
    });
    label.append(line);
  }
  const row = button(cardio ? cardioGlyph(session.type) : strengthGlyph(), () => onOpen(session), 'workout-record');
  row.dataset.kind = cardio ? 'cardio' : 'strength';
  row.setAttribute('aria-label', [name, cardio ? '有氧训练' : '力量训练', ...facts].join('，'));
  row.append(label, el('i', 'arrow'));
  return row;
}

// Native touch capture keeps the start target through pointerup. Do not cancel scroll/pinch,
// swipe from a system edge, or reinterpret an initially vertical drag as a month change.
function installMonthSwipe(grid, change) {
  let start = null, suppressUntil = 0;
  grid.addEventListener('pointerdown', e => {
    suppressUntil = 0;
    start = e.isPrimary && e.pointerType === 'touch' && e.clientX > 24 && e.clientX < innerWidth - 24
      ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
  });
  grid.addEventListener('pointermove', e => {
    if (!start || e.pointerId !== start.id) return;
    const dy = Math.abs(e.clientY - start.y);
    if (dy >= 12 && dy >= Math.abs(e.clientX - start.x)) start = null;
  });
  grid.addEventListener('pointercancel', () => { start = null; });
  grid.addEventListener('pointerup', e => {
    if (!start || e.pointerId !== start.id) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    start = null;
    if (Math.abs(dx) < 48 || Math.abs(dx) < 1.65 * Math.abs(dy)) return;
    suppressUntil = performance.now() + 500;
    change(dx < 0 ? 1 : -1);
  });
  grid.addEventListener('click', e => {
    // A fresh pointerdown resets the guard. Keyboard activation has detail 0.
    if (e.detail && performance.now() < suppressUntil) {
      e.preventDefault();
      e.stopImmediatePropagation();
      suppressUntil = 0;
    }
  }, { capture: true });
}

export function dateLabel(date) {
  const [year, month, day] = parts(date);
  return year + ' 年 ' + month + ' 月 ' + day + ' 日';
}

// Two bundles of lane markings cross at the bend. The artwork is static
// and independent of workout data, even when the month is empty.
function monthTrack() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'workout-month-track');
  svg.setAttribute('viewBox', '0 0 400 88');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  for (const curve of [
    i => `M${42 + i * 4} 100 C175 ${107 - 6 * i} 222 ${-132 + 9 * i} 430 ${34 + 3 * i}`,
    i => `M${30 + i * 7} 102 C224 ${119 - i * 2} 178 ${-31 + i * 6} ${348 + i * 7} -16`,
  ]) {
    const lanes = document.createElementNS(svg.namespaceURI, 'path');
    lanes.setAttribute('d', Array.from({ length: 19 }, (_, i) => curve(i)).join(' '));
    svg.append(lanes);
  }
  return svg;
}

function planGlyph(type) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', type === 'edit' ? 'm5 16-1 5 5-1L20 9l-4-4ZM14 7l4 4' :
    'M7 5h10q3 0 3 3v9q0 3-3 3H7q-3 0-3-3V8q0-3 3-3ZM4 10h16M8 3v4m8-4v4m-6 7h4');
  svg.append(path);
  return svg;
}

export function workoutCalendar({ selected, displayed = selected, anchorDay = parts(selected)[2], today, workouts, rules, dayOrder, plans = [], onPlan, onOrder, onDelete, initialSaving=false, onSelect, onOpen, savedCardioId }) {
  const entries = groupWorkoutDates(workouts, dayOrder);
  const planned = new Map(plans.map(plan => [plan.date, plan]));
  const monthTitle = el('h2', 'workout-month-title');
  monthTitle.id = 'workout-month-title';
  const monthLabel = el('span');
  monthLabel.setAttribute('aria-live', 'polite');
  const monthButton = button(monthLabel, chooseMonth, 'workout-month-jump');
  monthButton.setAttribute('aria-haspopup', 'dialog');
  monthTitle.append(monthButton);
  const changeMonth = delta => {
    const next = shiftWorkoutMonth(displayed, delta, anchorDay);
    if (next) select(next, true);
  };
  const step = (delta, name) => {
    // Symmetric paths keep the painted chevrons centered without relying on font metrics.
    const caret = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    caret.setAttribute('class', 'workout-month-caret');
    caret.setAttribute('viewBox', '0 0 8 12');
    caret.setAttribute('aria-hidden', 'true');
    caret.setAttribute('focusable', 'false');
    const path = document.createElementNS(caret.namespaceURI, 'path');
    path.setAttribute('d', delta < 0 ? 'M6 1.5 2 6l4 4.5' : 'M2 1.5 6 6l-4 4.5');
    caret.append(path);
    const control = button(caret, () => changeMonth(delta), 'workout-month-step');
    control.setAttribute('aria-label', name);
    return control;
  };
  const prev = step(-1, '上个月');
  const next = step(1, '下个月');
  const track = monthTrack();
  const heading = el('div', 'workout-month-heading', track, monthTitle,
    el('div', 'workout-month-nav', prev, next));
  const weekdays = el('tr');
  for (const label of labels) {
    const th = el('th', '', label);
    th.scope = 'col';
    weekdays.append(th);
  }
  const grid = el('table', 'workout-month-grid', el('thead', '', weekdays));
  grid.setAttribute('aria-labelledby', monthTitle.id);
  const days = el('tbody');
  grid.append(days);
  installMonthSwipe(grid, changeMonth);
  const listHeading = el('h2', 'workout-day-heading');
  listHeading.id = 'workout-day-heading';
  listHeading.setAttribute('aria-live', 'polite');
  const rows = el('div', 'workout-records');
  let managing=false,saving=initialSaving,disposeInline=null;
  const manage = button(listEditIcon(),()=>{if(!saving){managing=!managing;renderRows();}},'day-order-trigger accent');
  const addPlan = button('＋ 计划', () => onPlan(selected), 'calendar-plan-add accent');
  const resultHeader = el('div', 'day-results-header', listHeading, addPlan, manage);
  let planDetail;
  const results = el('section', 'workout-day-results', resultHeader, rows);
  results.setAttribute('aria-labelledby', listHeading.id);
  const cal = el('div', 'workout-calendar', heading, grid, results);
  let selectedControl;
  cal.disposeManagement=()=>{managing=false;disposeInline?.();disposeInline=null;};

  function select(date, monthChange = false, control = null) {
    if(saving)return;
    const previous = !monthChange && date !== selected ? selectedControl : null;
    if(date!==selected)managing=false;
    selectedControl?.setAttribute('aria-pressed', 'false');
    selected = date;
    if (!monthChange) anchorDay = parts(date)[2];
    if (monthChange) displayed = date;
    onSelect(date, displayed, anchorDay);
    if (monthChange) renderMonth();
    else {
      selectedControl = control;
      selectedControl.setAttribute('aria-pressed', 'true');
    }
    renderRows();
    if (previous && control.offsetWidth && supportsAnimation()) {
      const from = previous.getBoundingClientRect(), to = control.getBoundingClientRect();
      const outline = el('span', 'workout-day-outline');
      outline.setAttribute('aria-hidden', 'true');
      control.append(outline);
      // Leave the selected day's own outline visible even mid-transition.
      animate(outline, { opacity: [1, .9, 0], transform: [
        'translate(' + (from.left - to.left) + 'px,' + (from.top - to.top) + 'px) scaleY(' + from.height / to.height + ')',
        'none',
      ] }, 230, 0, () => outline.remove());
      animate(control.querySelector('.workout-day-number'), { opacity: [.5, 1] }, 180);
      const offset = date > previous.dataset.date ? 18 : -18;
      animate(listHeading, { transform: ['translateX(' + offset + 'px)', 'none'], opacity: [.35, 1] }, 210);
      // Stagger opacity only so every record and its hit area stay aligned.
      for (let i = 0; i < Math.min(3, rows.children.length); i++) {
        animate(rows.children[i], { opacity: [.25, 1] }, 210, (i + 1) * 30);
      }
    }
  }

  function chooseMonth() {
    if(saving)return;
    const [currentYear, currentMonth] = parts(displayed);
    const [todayYear] = parts(today);
    const yearSelect = input('年份', '', 'select');
    const monthSelect = input('月份', '', 'select');
    // Keep the native list short for everyday use, but include older/future
    // archive dates and the year currently reached by the arrow controls.
    let low = Math.max(1, Math.min(currentYear, todayYear - 10));
    let high = Math.min(9999, Math.max(currentYear, todayYear + 10));
    for (const date of new Set([...entries.keys(), ...planned.keys()])) {
      const [year] = parts(date);
      low = Math.min(low, year);
      high = Math.max(high, year);
    }
    const addOption = (control, value, suffix) => {
      const option = el('option', '', value + ' ' + suffix);
      option.value = value;
      control.append(option);
    };
    for (let year = low; year <= high; year++) addOption(yearSelect, year, '年');
    for (let month = 1; month <= 12; month++) addOption(monthSelect, month, '月');
    yearSelect.value = currentYear;
    monthSelect.value = currentMonth;
    const panel = sheet('选择年月', '取消', 'picker');
    const thisMonth = button('回到本月', () => {
      // Read the local date at the tap, not when the view or sheet opened.
      today = localWorkoutDate();
      anchorDay = parts(today)[2];
      panel.dialog.close();
      select(today, true);
    }, 'workout-month-home');
    const form = submit(panel, [
      el('div', 'workout-month-fields', field('年份', yearSelect), field('月份', monthSelect)),
      thisMonth,
    ], () => {
      const delta = (Number(yearSelect.value) - currentYear) * 12 +
        Number(monthSelect.value) - currentMonth;
      const date = shiftWorkoutMonth(displayed, delta, anchorDay);
      panel.dialog.close();
      if (date && delta) select(date, true);
    }, '跳转');
    form.classList.add('workout-month-form');
  }

  function renderRows(savedId) {
    disposeInline?.();disposeInline=null;
    const sessions=entries.get(selected)??[];
    const shownDay=el('time','',dateLabel(selected));
    shownDay.dateTime=selected;listHeading.replaceChildren(shownDay);
    const plan = planned.get(selected);
    planDetail?.remove();
    if (!sessions.length) managing = false;
    addPlan.hidden = !onPlan || !!plan || selected < today || managing;
    addPlan.disabled = saving;
    if (plan && !managing) {
      const title = el('span', 'calendar-plan-theme', el('span', '', plan.theme), el('small', '', '计划'));
      const copy = el('span', 'calendar-plan-copy', title);
      if (plan.gym_name) copy.append(el('span', 'calendar-plan-gym', plan.gym_name));
      const edit = button(planGlyph('edit'), () => onPlan(selected, plan), 'calendar-plan-edit');
      edit.setAttribute('aria-label', '编辑计划'); edit.disabled = saving;
      planDetail = el('article', 'calendar-plan-row', el('span', 'calendar-plan-icon', planGlyph('calendar')), copy, edit);
      resultHeader.after(planDetail);
    }
    manage.hidden=!sessions.length||!onDelete||!onOrder;
    manage.disabled=saving;
    manage.setAttribute('aria-label',managing?'完成':'管理当天训练');
    manage.setAttribute('aria-pressed',String(managing));
    manage.classList.toggle('day-manage-done',managing);
    manage.replaceChildren(managing?'完成':listEditIcon());
    rows.replaceChildren();
    if (!sessions.length) {
      const artwork = track.cloneNode(true);
      if (plan) rows.append(artwork);
      else {
        const empty = hint('这天没有训练记录。');
        empty.append(artwork);
        rows.append(empty);
      }
      return;
    }
    if(!managing){
      for(const session of sessions){
        const row=workoutRecordRow(session,onOpen);
        row.disabled=saving;
        rows.append(row);
        if (savedId && session.cardio && session.id === savedId) {
          animateSurface(row, { opacity: [1, 0] }, 400, 120);
        }
      }
      return;
    }
    const scope=selected;
    disposeInline=mountDayManagement({cal,rows,header:resultHeader,sessions,
      caption:session=>{
        // Retain the same name, icon and factual summary without nesting a
        // button or opening the record while the user manages the list.
        const source=workoutRecordRow(session,()=>{});
        source.querySelector('.arrow')?.remove();
        const copy=el('div','workout-record day-inline-caption',...source.childNodes);
        copy.dataset.kind=source.dataset.kind;return copy;
      },
      onOrder:(expected,order)=>onOrder(scope,expected,order),
      onDelete,
      onChange:(next,deleted)=>{
        entries.set(scope,next);
        if(scope!==selected)return;
        renderMonth();
        if(deleted)renderRows();
      },
      setBusy:value=>{saving=value;manage.disabled=value;}
    });
  }

  function renderMonth() {
    const [year, month] = parts(displayed);
    monthLabel.replaceChildren(el('span', 'workout-year', year + ' 年 '),
      el('span', 'workout-month-value', month), ' 月');
    monthButton.setAttribute('aria-label', monthLabel.textContent + '，选择年月');
    cal.dataset.month = displayed.slice(0, 7);
    prev.disabled = shiftWorkoutMonth(displayed, -1) === null;
    next.disabled = shiftWorkoutMonth(displayed, 1) === null;
    days.replaceChildren();
    selectedControl = null;
    for (const week of workoutMonthWeeks(displayed)) {
      const weekRow = el('tr');
      for (const { day, date } of week) {
        if (!date) {
          const muted = el('span', 'workout-day-muted', day ?? '');
          muted.setAttribute('aria-hidden', 'true');
          weekRow.append(el('td', '', muted));
          continue;
        }
        const sessions = entries.get(date) ?? [];
        const number = el('time', 'workout-day-number', day);
        number.dateTime = date;
        const summary = el('span', 'workout-day-summaries');
        summary.setAttribute('aria-hidden', 'true');
        const shown = sessions.slice(0, 3);
        for (const session of shown) {
          const badge = el('span', 'workout-day-session', session.name);
          // A narrow long-name treatment preserves the full title where possible;
          // HTML still contains the original, unmodified name on every width.
          if (Array.from(session.name).reduce((n, ch) => n + (ch.codePointAt(0) > 255 ? 2 : 1), 0) > 7)
            badge.dataset.long = '';
          if (session.cardio === true) badge.dataset.cardio = '';
          else badge.dataset.workoutColor = workoutBadgeColor(session, rules);
          summary.append(badge);
        }
        if (sessions.length > shown.length) summary.append(el('span', 'workout-day-more', '+' + (sessions.length - shown.length)));
        const plan = planned.get(date);
        if (plan) summary.append(el('span', 'calendar-plan-badge', plan.theme));
        const control = button(number, () => select(date, false, control), 'workout-day');
        control.append(summary);
        control.dataset.date = date;
        control.setAttribute('aria-label', [dateLabel(date), ...(sessions.length ? [sessions.length + ' 次训练', ...shown.map(session => session.name)] : []), ...(plan ? ['计划 ' + plan.theme, ...(plan.gym_name ? [plan.gym_name] : [])] : [])].join('，'));
        control.setAttribute('aria-pressed', String(date === selected));
        if (date === today) control.setAttribute('aria-current', 'date');
        if (date === selected) selectedControl = control;
        weekRow.append(el('td', '', control));
      }
      days.append(weekRow);
    }
  }

  renderMonth();
  renderRows(savedCardioId);
  return cal;
}
