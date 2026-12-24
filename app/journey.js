import { localWorkoutDate } from './workout-model.js';
import { momentTimeline } from './moments.js';
import { el } from './ui.js';

// All inputs are validated catalog records. Treat saved calendar dates as strings,
// never as UTC instants. A saved blank strength session still appears in the calendar.
export function journeySnapshot(data, today = localWorkoutDate()) {
  const [year, month] = today.split('-').map(Number);
  const monthKeys = Array.from({ length: 12 }, (_, i) => {
    const n = year * 12 + month - 1 - (11 - i);
    return String(Math.floor(n / 12)).padStart(4, '0') + '-' + String(n % 12 + 1).padStart(2, '0');
  });
  const months = new Map(monthKeys.map(key => [key, { key, total: 0, strength: 0, cardio: 0 }]));
  const byDate = new Map();
  for (const [records, kind] of [[data.workouts, 1], [data.cardio, 2]]) {
    for (const { date } of records ?? []) {
      if (date <= today) byDate.set(date, (byDate.get(date) ?? 0) | kind);
    }
  }
  let first = null, strength = 0, cardio = 0;
  for (const [date, kinds] of byDate) {
    if (!first || date < first) first = date;
    const s = Number(Boolean(kinds & 1)), c = Number(Boolean(kinds & 2));
    strength += s;
    cardio += c;
    const bin = months.get(date.slice(0, 7));
    if (bin) { bin.total++; bin.strength += s; bin.cardio += c; }
  }
  const series = [...months.values()];
  const peak = Math.max(...series.map(m => m.total));
  // A single comparable axis, including a legitimate 31-day month.
  const ceiling = [8, 16, 24, 32].find(n => n >= peak);
  return { first, today, total: byDate.size, strength, cardio, months: series, ceiling };
}

const dotted = iso => iso.replaceAll('-', '.');
const monthName = key => Number(key.slice(5)) + '月';
const dayUnit = value => el('span', 'journey-value', el('strong', '', String(value)), el('small', '', '天'));
const hide = node => { node.setAttribute('aria-hidden', 'true'); return node; };
const kinds = [['total', '总训练日'], ['strength', '力量'], ['cardio', '有氧']];

function cover(s) {
  const card = el('section', 'journey-cover');
  const meta = el('div', 'journey-meta', el('h2', '', '累计训练日'));
  if (s.first) {
    const start = el('time', '', '始于 ' + dotted(s.first));
    start.dateTime = s.first;
    meta.append(start);
  }
  const total = dayUnit(s.total);
  total.classList.add('journey-number');
  total.style.setProperty('--digits', Math.max(3, String(s.total).length));
  const mark = hide(el('span', 'journey-mark', el('i'), el('i'), el('i')));
  const pair = (title, value) => el('div', '', el('div', 'journey-name', title), dayUnit(value));
  card.append(meta, el('div', 'journey-feature', total, mark),
    el('div', 'journey-breakdown', pair('力量训练日', s.strength), pair('有氧训练日', s.cardio)));
  return card;
}

function trends(s) {
  const { months, ceiling } = s, firstMonth = s.first?.slice(0, 7);
  const last = months.length - 1, latest = months[last];
  const recorded = m => Boolean(firstMonth && m.key >= firstMonth);
  const asof = el('div', 'journey-asof');
  const section = el('section', 'journey-trends',
    el('div', 'journey-trend-head', el('h2', '', '月度趋势'),
      el('span', '', dotted(months[0].key) + ' — ' + dotted(latest.key))), asof);
  const rows = [];
  for (const [kind, label] of kinds) {
    const plot = el('div', 'journey-plot');
    plot.setAttribute('role', 'group');
    plot.setAttribute('aria-label', label + '：' + months.map(m => dotted(m.key) + ' ' +
      (!recorded(m) ? '无记录' : m[kind] + '天')).join('，'));
    const axis = hide(el('div', 'journey-axis', ...[ceiling, ceiling / 2, 0].map(n => el('span', '', String(n)))));
    const grid = el('div', 'journey-grid');
    grid.tabIndex = 0;
    grid.setAttribute('role', 'slider');
    grid.setAttribute('aria-label', label + '月度趋势');
    grid.setAttribute('aria-valuemin', '1');
    grid.setAttribute('aria-valuemax', String(months.length));
    const bars = months.map(m => {
      const bar = hide(el('i', 'journey-bar', el('span', 'journey-bar-value', recorded(m) ? String(m[kind]) : '—')));
      bar.style.height = (100 * m[kind] / ceiling) + '%';
      // A compact/zero bar cannot contain a readable number; place it above.
      bar.classList.toggle('journey-short', 100 * m[kind] / ceiling < 31);
      grid.append(bar);
      return bar;
    });
    plot.append(axis, grid);
    const stat = dayUnit(latest[kind]);
    section.append(el('div', 'journey-series journey-' + kind,
      el('div', 'journey-series-stat', el('h3', '', label), stat), plot));
    rows.push({ kind, grid, bars, value: stat.querySelector('strong') });
  }
  const tickIndexes = new Set([0, 3, 6, 9, 11]);
  section.append(hide(el('div', 'journey-months', ...months.map((m, i) =>
    el('span', '', tickIndexes.has(i) ? monthName(m.key) : '')))));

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
      (recorded(m) ? '，总训练日' + m.total + '天，力量' + m.strength + '天，有氧' + m.cardio + '天' : '，无记录');
    for (const row of rows) {
      row.value.textContent = inspect && !recorded(m) ? '—' : String(m[row.kind]);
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
  select(last, false);
  return { section, reset, destroy() { reset(); listeners.abort(); } };
}

export function mountJourney(root, current, commit) {
  const body = root.querySelector('.journey-body');
  let paintedData, paintedDay, midnight, trend, album;
  function render() {
    clearTimeout(midnight);
    if (root.hidden || document.hidden) { trend?.reset(); return; }
    const now = new Date(), day = localWorkoutDate(now), { data } = current();
    if (data !== paintedData || day !== paintedDay) {
      const snapshot = journeySnapshot(data, day);
      trend?.destroy();
      trend = trends(snapshot);
      album?.destroy();
      album = momentTimeline(current, commit);
      body.replaceChildren(cover(snapshot), trend.section, album.section);
      paintedDay = day; paintedData = data;
    }
    const next = new Date(now);
    next.setHours(24, 0, 0, 0);
    midnight = setTimeout(render, next.getTime() - now.getTime() + 25);
  }
  window.addEventListener('pageshow', render);
  document.addEventListener('visibilitychange', render);
  return render;
}
