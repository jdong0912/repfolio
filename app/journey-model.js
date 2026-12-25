import { localWorkoutDate } from './workout-model.js';
import { maxDuration } from './cardio-model.js';

export const hourMs = 3600000;
const time = () => ({ strength: { count: 0, measured: 0, ms: 0n }, cardio: { count: 0, measured: 0, ms: 0n } });

// A timer's started-at field denotes uncompleted live timing. Saved elapsed_ms
// alone is not an estimate for an active timer. Zero is the initial, unmeasured
// value in the strength editor; measured cardio records have positive seconds.
function recordedDuration(record, kind) {
  if (kind === 'strength') {
    return record.running_since === null && Number.isSafeInteger(record.elapsed_ms) &&
      record.elapsed_ms > 0 && record.elapsed_ms <= 8.64e15 ? record.elapsed_ms : null;
  }
  return Number.isSafeInteger(record.duration_s) && record.duration_s > 0 &&
    record.duration_s <= maxDuration ? record.duration_s * 1000 : null;
}
function accumulate(channel, ms) {
  channel.count++;
  if (ms !== null) { channel.measured++; channel.ms += BigInt(ms); }
}
// The schema accepts large, integer elapsed_ms values. Keep the intermediate
// sum exact even when many individually safe values cross MAX_SAFE_INTEGER.
// The number representation stays unchanged for ordinary-sized statistics.
const safeDuration = ms => ms <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(ms) : ms;
function durations({ strength, cardio }) {
  // A period with no saved sessions for a channel genuinely contributes zero.
  // A channel containing only unmeasured sessions has no recorded duration.
  const value = c => c.measured ? safeDuration(c.ms) : c.count ? null : 0;
  return {
    total: strength.measured + cardio.measured ? safeDuration(strength.ms + cardio.ms) :
      strength.count + cardio.count ? null : 0,
    strength: value(strength),
    cardio: value(cardio),
  };
}

// One shared, positive scale across time series; never clamp a large valid
// number of training hours into the old 31-day ceiling. Exact raw values are
// used for bar heights; round only axis/readout text.
function durationAxis(peak) {
  if (!peak) return hourMs;
  // Under one hour, even tenths produce readable one-decimal half ticks.
  if (peak <= hourMs) return [2, 4, 6, 8, 10].map(n=>n * (hourMs / 10)).find(ms=>ms >= peak);
  const power = 10 ** Math.floor(Math.log10(Number(peak) / hourMs));
  const candidate = [1, 2, 3, 4, 5, 6, 8, 10].map(n => n * power * hourMs)
    .find(ms => ms >= peak);
  // A Number conversion can round just below an exact BigInt peak at
  // a scale boundary; the relational comparison itself is exact.
  return candidate ?? 20 * power * hourMs;
}

// Integer milliseconds mean half-up rounding can be performed in the final
// display unit, without adding individually rounded channel/month values.
export function formatJourneyHours(ms, { monthly = false } = {}) {
  if (typeof ms !== 'bigint' && !Number.isInteger(ms) || ms < 0) return '—';
  const unit = BigInt(monthly ? hourMs / 10 : hourMs);
  const rounded = (BigInt(ms) + unit / 2n) / unit;
  if (!monthly) return String(rounded);
  return String(rounded / 10n) + '.' + String(rounded % 10n);
}

// All inputs are validated catalog records. Treat saved calendar dates as strings,
// never as UTC instants. A saved blank strength session still counts on its date.
// Derive durations separately: multiple sessions on a day sum their recorded time
// while the day counter remains a set. Never mutate the stored records.
export function journeySnapshot(data, today = localWorkoutDate()) {
  const [year, month] = today.split('-').map(Number);
  const monthKeys = Array.from({ length: 12 }, (_, i) => {
    const n = year * 12 + month - 1 - (11 - i);
    return String(Math.floor(n / 12)).padStart(4, '0') + '-' + String(n % 12 + 1).padStart(2, '0');
  });
  const months = new Map(monthKeys.map(key => [key, { key, total: 0, strength: 0, cardio: 0 }]));
  const monthTimes = new Map(monthKeys.map(key => [key, time()]));
  const lifetime = time();
  const byDate = new Map();
  for (const [records, kind, bit] of [[data.workouts, 'strength', 1], [data.cardio, 'cardio', 2]]) {
    for (const record of records ?? []) {
      const { date } = record;
      if (date > today) continue;
      byDate.set(date, (byDate.get(date) ?? 0) | bit);
      const ms = recordedDuration(record, kind);
      accumulate(lifetime[kind], ms);
      const bin = monthTimes.get(date.slice(0, 7));
      if (bin) accumulate(bin[kind], ms);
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
  const series = [...months.values()].map(m => ({ ...m, durations: durations(monthTimes.get(m.key)) }));
  const peak = Math.max(...series.map(m => m.total));
  const ceiling = [8, 16, 24, 32].find(n => n >= peak);
  const durationCeiling = durationAxis(series.reduce((peak,m) => m.durations.total > peak ? m.durations.total : peak, 0));
  return { first, today, total: byDate.size, strength, cardio, months: series, ceiling,
    durations: durations(lifetime), durationCeiling };
}
