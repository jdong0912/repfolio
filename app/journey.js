import { localWorkoutDate } from './workout-model.js';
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
  const latest = months[11];
  const section = el('section', 'journey-trends',
    el('div', 'journey-trend-head', el('h2', '', '月度趋势'),
      el('span', '', dotted(months[0].key) + ' — ' + dotted(latest.key))),
    el('div', 'journey-asof', monthName(latest.key) + ' · 至' + Number(s.today.slice(8)) + '日'));
  for (const [kind, label] of kinds) {
    const plot = el('div', 'journey-plot');
    plot.setAttribute('role', 'img');
    plot.setAttribute('aria-label', label + '：' + months.map(m => dotted(m.key) + ' ' +
      (!firstMonth || m.key < firstMonth ? '无记录' : m[kind] + '天')).join('，'));
    const axis = hide(el('div', 'journey-axis', ...[ceiling, ceiling / 2, 0].map(n => el('span', '', String(n)))));
    const grid = hide(el('div', 'journey-grid'));
    for (const m of months) {
      const bar = el('i', 'journey-bar');
      bar.style.height = (100 * m[kind] / ceiling) + '%';
      grid.append(bar);
    }
    plot.append(axis, grid);
    section.append(el('div', 'journey-series journey-' + kind,
      el('div', 'journey-series-stat', el('h3', '', label), dayUnit(latest[kind])), plot));
  }
  const tickIndexes = new Set([0, 3, 6, 9, 11]);
  section.append(hide(el('div', 'journey-months', ...months.map((m, i) =>
    el('span', '', tickIndexes.has(i) ? monthName(m.key) : '')))));
  return section;
}

export function mountJourney(root, current) {
  const body = root.querySelector('.journey-body');
  let paintedData, paintedDay, midnight;
  function render() {
    clearTimeout(midnight);
    if (root.hidden || document.hidden) return;
    const now = new Date(), day = localWorkoutDate(now), { data } = current();
    if (data !== paintedData || day !== paintedDay) {
      const snapshot = journeySnapshot(data, day);
      body.replaceChildren(cover(snapshot), trends(snapshot));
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
