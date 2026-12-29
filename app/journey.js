import { animate, slideSegment } from './motion.js';
import { localWorkoutDate } from './workout-model.js';
import { momentTimeline } from './moments.js';
import { el, button } from './ui.js';

import { journeySnapshot, formatJourneyHours, hourMs } from './journey-model.js';
export { journeySnapshot } from './journey-model.js';

const dotted = iso => iso.replaceAll('-', '.');
const monthName = key => Number(key.slice(5)) + '月';
const valueUnit = (value, unit) => {
  const node = el('span', 'journey-value', el('strong', '', String(value)), el('small', '', unit));
  sizeValue(node, value);
  return node;
};
const sizeValue = (node, value) => node.style.setProperty('--digits', Math.max(3, String(value).length));
const hide = node => { node.setAttribute('aria-hidden', 'true'); return node; };
const kinds = [['total', '总训练日'], ['strength', '力量'], ['cardio', '有氧']];

function segments(cls, label, choices, selected, onPick) {
  const group = el('div', 'plan-segments ' + cls);
  group.setAttribute('role', 'group'); group.setAttribute('aria-label', label);
  const controls = choices.map(([key, title]) => {
    const ctl = button(title, () => onPick(key));
    group.append(ctl); return [key, ctl];
  });
  function update(key) {
    for (const [value, ctl] of controls) ctl.setAttribute('aria-pressed', String(value === key));
  }
  update(selected);
  return { group, update };
}

function cover(s) {
  const card = el('section', 'journey-cover');
  const meta = el('div', 'journey-meta', el('h2', '', '累计训练日'));
  if (s.first) {
    const start = el('time', '', '始于 ' + dotted(s.first));
    start.dateTime = s.first;
    meta.append(start);
  }
  const total = valueUnit(s.total, '天');
  total.classList.add('journey-number');
  const hours = raw => formatJourneyHours(raw);
  const totalDuration = el('div', 'journey-total-duration',
    el('div', 'journey-name', '累计时长'), valueUnit(hours(s.durations.total), '小时'));
  const pair = (title, kind) => {
    const duration = valueUnit(hours(s.durations[kind]), '小时');
    duration.classList.add('journey-hours');
    return el('div', '', el('div', 'journey-name', title), valueUnit(s[kind], '天'), duration);
  };
  card.append(meta, el('div', 'journey-feature', total, totalDuration),
    el('div', 'journey-breakdown', pair('力量训练', 'strength'), pair('有氧训练', 'cardio')));
  return card;
}

function trends(s, initialMeasure, onMeasure) {
  const { months } = s, firstMonth = s.first?.slice(0, 7);
  const last = months.length - 1, latest = months[last];
  const recorded = m => Boolean(firstMonth && m.key >= firstMonth);
  const asof = el('div', 'journey-asof');
  let measure = initialMeasure;
  const mode = segments('journey-mode', '月度趋势计量方式', [['days', '天数'], ['duration', '时长']], measure, changeMeasure);
  const range = el('span', 'journey-range', dotted(months[0].key) + ' — ' + dotted(latest.key));
  const section = el('section', 'journey-trends',
    el('div', 'journey-trend-head', el('h2', '', '月度趋势'), mode.group),
    el('div', 'journey-trend-period', range, asof));
  const rows = [];
  const isDuration = () => measure === 'duration';
  const unit = () => isDuration() ? '小时' : '天';
  const raw = (m, kind) => isDuration() ? m.durations[kind] : m[kind];
  const text = (m, kind, inspect = true) => !recorded(m) && (inspect || isDuration()) ? '—' :
    isDuration() ? formatJourneyHours(raw(m, kind), { monthly: true }) : String(raw(m, kind));
  const labelFor = (kind, label) => kind === 'total' && isDuration() ? '总训练时长' : label;
  const described = (m, kind) => !recorded(m) ? '无记录' : raw(m, kind) === null ? '时长未知' : text(m, kind) + unit();
  for (const [kind, label] of kinds) {
    const plot = el('div', 'journey-plot');
    plot.setAttribute('role', 'group');
    const axis = hide(el('div', 'journey-axis', el('span'), el('span'), el('span')));
    const grid = el('div', 'journey-grid');
    grid.tabIndex = 0;
    grid.setAttribute('role', 'slider');
    grid.setAttribute('aria-valuemin', '1');
    grid.setAttribute('aria-valuemax', String(months.length));
    const bars = months.map(() => {
      const bar = hide(el('i', 'journey-bar', el('span', 'journey-bar-value')));
      grid.append(bar); return bar;
    });
    plot.append(axis, grid);
    const heading = el('h3');
    const stat = valueUnit('0', unit());
    section.append(el('div', 'journey-series journey-' + kind,
      el('div', 'journey-series-stat', heading, stat), plot));
    rows.push({ kind, label, heading, axis, plot, grid, bars, stat, value: stat.querySelector('strong'), unit: stat.querySelector('small') });
  }
  const tickIndexes = new Set([0, 3, 6, 9, 11]);
  section.append(hide(el('div', 'journey-months', ...months.map((m, i) =>
    el('span', '', tickIndexes.has(i) ? monthName(m.key) : '')))));

  function updateMeasure() {
    const ceiling = isDuration() ? s.durationCeiling : s.ceiling;
    const tick = n => String(isDuration() ? n / hourMs : n);
    const ticks = [ceiling, ceiling / 2, 0].map(tick);
    const axisDigits = Math.max(...ticks.map(t => t.length), 2);
    section.style.setProperty('--axis-digits', axisDigits);
    section.classList.toggle('journey-wide-axis', axisDigits >= 8);
    section.classList.toggle('journey-duration', isDuration());
    for (const row of rows) {
      const label = labelFor(row.kind, row.label);
      row.heading.textContent = label;
      row.unit.textContent = unit();
      row.plot.setAttribute('aria-label', label + '：' + months.map(m => dotted(m.key) + ' ' + described(m, row.kind)).join('，'));
      row.grid.setAttribute('aria-label', label + '月度趋势');
      [...row.axis.children].forEach((node, i) => { node.textContent = ticks[i]; });
      row.bars.forEach((bar, i) => {
        const percent = 100 * Number(raw(months[i], row.kind) ?? 0) / ceiling;
        bar.style.height = percent + '%';
        bar.classList.toggle('journey-short', percent < 31);
        bar.firstElementChild.textContent = text(months[i], row.kind);
      });
    }
  }

  function changeMeasure(next) {
    if (next === measure) return;
    reset();
    measure = next; mode.update(next); onMeasure(next);
    updateMeasure();
    selected = -1; select(last, false);
    for (const { stat } of rows) animate(stat, { opacity: [.4, 1], transform: ['translateY(4px)', 'none'] }, 220);
  }

  let selected = -1, preview = false, press = null, blockedDown;
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  function select(index, inspect = true) {
    if (selected === index && preview === inspect) return;
    selected = index; preview = inspect;
    const m = months[index];
    const period = index === last
      ? monthName(m.key) + ' · 至' + Number(s.today.slice(8)) + '日'
      : m.key.slice(0, 4) + '年' + monthName(m.key);
    asof.textContent = period;
    const description = m.key.slice(0, 4) + '年' + monthName(m.key) +
      (index === last ? '，至' + Number(s.today.slice(8)) + '日' : '') +
      (recorded(m) ? '，' + kinds.map(([kind, label]) => labelFor(kind,label) + described(m,kind)).join('，') : '，无记录');
    for (const row of rows) {
      const value = text(m, row.kind, inspect);
      row.value.textContent = value; sizeValue(row.stat, value);
      row.grid.setAttribute('aria-valuenow', String(index + 1));
      row.grid.setAttribute('aria-valuetext', description);
      row.bars.forEach((bar, i) => {
        bar.toggleAttribute('data-selected', i === index);
        bar.toggleAttribute('data-preview', inspect && i === index);
      });
    }
  }
  function reset() {
    const ended = press; press = null;
    if (ended?.grid.hasPointerCapture(ended.id)) {
      ended.grid.releasePointerCapture(ended.id);
    }
    select(last, false);
  }
  function pointIndex(grid, x) {
    const box = grid.getBoundingClientRect();
    return Math.max(0, Math.min(last, Math.floor((x - box.left) / box.width * months.length)));
  }
  for (const { grid } of rows) {
    grid.addEventListener('pointerdown', e => {
      if (e === blockedDown || !e.isPrimary || e.button !== 0 || press) return;
      press = { id: e.pointerId, grid, x: e.clientX, y: e.clientY, type: e.pointerType,
        horizontal: e.pointerType === 'mouse' };
      try { grid.setPointerCapture(e.pointerId); } catch { reset(); return; }
      select(pointIndex(grid, e.clientX));
    }, options);
    grid.addEventListener('lostpointercapture', e => {
      if (press?.id === e.pointerId) reset();
    }, options);
    grid.addEventListener('keydown', e => {
      if (press) return;
      let next = selected;
      switch (e.key) {
        case 'ArrowLeft': case 'ArrowDown': next = Math.max(0, next - 1); break;
        case 'ArrowRight': case 'ArrowUp': next = Math.min(last, next + 1); break;
        case 'Home': next = 0; break;
        case 'End': next = last; break;
        case 'Escape': e.preventDefault(); reset(); return;
        case 'Enter': case ' ': break;
        default: return;
      }
      e.preventDefault();
      select(next);
    }, options);
    grid.addEventListener('blur', () => { if (!press) reset(); }, options);
  }
  // Native vertical panning and pinch zoom retain ownership (see touch-action).
  // A second contact anywhere, loss of capture, or interruption cancels preview.
  window.addEventListener('pointerdown', e => {
    if (press && e.pointerId !== press.id) {
      blockedDown = e;
      reset();
    }
  }, { ...options, capture: true, passive: true });
  window.addEventListener('pointermove', e => {
    if (!press || press.id !== e.pointerId) return;
    if (press.type === 'mouse' && !(e.buttons & 1)) { reset(); return; }
    if (!press.horizontal) {
      const dx = Math.abs(e.clientX - press.x), dy = Math.abs(e.clientY - press.y);
      if (dy >= 7 && dy >= dx) { reset(); return; }
      if (dx < 7 || dx <= dy) return;
      press.horizontal = true;
    }
    select(pointIndex(press.grid, e.clientX));
  }, { ...options, passive: true });
  for (const event of ['pointerup', 'pointercancel']) {
    window.addEventListener(event, e => {
      if (press?.id === e.pointerId) reset();
    }, { ...options, capture: true, passive: true });
  }
  window.addEventListener('touchstart', e => {
    if (e.touches.length > 1 && press) reset();
  }, { ...options, capture: true, passive: true });
  for (const event of ['touchend', 'touchcancel']) {
    window.addEventListener(event, e => {
      if (press?.type === 'touch' && (!e.touches.length || event === 'touchcancel')) reset();
    }, { ...options, capture: true, passive: true });
  }
  // A long press inspects a month. Do not let a chart callout steal the
  // current preview; context menus on the rest of the page stay native.
  window.addEventListener('contextmenu', e => {
    if (e.target?.closest?.('.journey-series, .journey-months') && section.contains(e.target)) {
      e.preventDefault();
    } else reset();
  }, options);
  for (const event of ['blur', 'pagehide', 'resize']) window.addEventListener(event, reset, options);
  document.addEventListener('visibilitychange', reset, options);
  updateMeasure();
  select(last, false);
  return { section, reset, destroy() { reset(); listeners.abort(); } };
}

export function mountJourney(root, current, commit) {
  const body = root.querySelector('.journey-body'), header = root.querySelector('header');
  const heading = header.querySelector('h1'), title = el('div', 'journey-title', heading);
  const scroller = root.closest('main'), scroll = new Map();
  let page = 'stats', measure = 'days', paintedData, paintedDay, midnight, trend, album;
  const tabs = segments('journey-tabs', '历程内容', [['stats', '统计'], ['moments', '瞬间']], page, switchPage);
  header.append(title, tabs.group);
  function clearPage() {
    trend?.destroy(); trend = null;
    album?.destroy(); album = null;
    title.querySelector('.moment-add')?.remove();
    body.replaceChildren();
  }
  function switchPage(next) {
    if (page === next) return;
    scroll.set(page, scroller.scrollTop);
    clearPage();
    page = next; tabs.update(page);
    render();
    scroller.scrollTop = scroll.get(page) ?? 0;
    slideSegment(tabs.group);
  }
  function render() {
    clearTimeout(midnight);
    if (root.hidden || document.hidden) { trend?.reset(); return; }
    const now = new Date(), day = localWorkoutDate(now), { data } = current();
    if (page === 'stats') {
      if (!trend || data !== paintedData || day !== paintedDay) {
        const snapshot = journeySnapshot(data, day);
        trend?.destroy();
        trend = trends(snapshot, measure, next => { measure = next; });
        body.replaceChildren(cover(snapshot), trend.section);
      }
      const next = new Date(now); next.setHours(24, 0, 0, 0);
      midnight = setTimeout(render, next.getTime() - now.getTime() + 25);
    } else if (!album || data !== paintedData) {
      album?.destroy();
      album = momentTimeline(current, commit);
      // Reuse the timeline's own action and data lifecycle. The single
      // journey title now carries Add only in Moments, not a second heading.
      title.querySelector('.moment-add')?.remove();
      const toolbar = album.section.querySelector('.moment-heading');
      const plus = toolbar?.querySelector('.moment-add');
      if (plus) { title.append(plus); toolbar.remove(); }
      body.replaceChildren(album.section);
    }
    paintedDay = day; paintedData = data;
  }
  window.addEventListener('pageshow', render);
  document.addEventListener('visibilitychange', render);
  return render;
}
