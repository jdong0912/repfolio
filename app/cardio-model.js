import { check, isRecord, newId } from './model.js';
import { localWorkoutDate, validWorkoutDate, workoutOrder } from './workout-model.js';

export const maxDuration = 599999;
export const cardioZoneFields = Object.freeze(['zone5_s', 'zone4_s', 'zone3_s']);

// Built into the app; these IDs, metric keys and units are the backup contract.
const metrics = Object.freeze({
  distance_km: Object.freeze({ label: '距离', unit: 'km', max: 9999, decimals: 3 }),
  slope_pct: Object.freeze({ label: '坡度', unit: '%', max: 100, decimals: 3, negative: true }),
  speed_level: Object.freeze({ label: '速度档位', unit: '', max: 999, decimals: 3 }),
  floors: Object.freeze({ label: '楼层', unit: '层', max: 99999, decimals: 0 }),
  steps: Object.freeze({ label: '步数', unit: '步', max: 999999, decimals: 0 }),
  elevation_m: Object.freeze({ label: '爬升', unit: 'm', max: 99999, decimals: 1 }),
  power_w: Object.freeze({ label: '平均功率', unit: 'W', max: 9999, decimals: 1 }),
  avg_hr_bpm: Object.freeze({ label: '平均心率', unit: 'bpm', max: 300, min: 1, decimals: 0 }),
  zone5_s: Object.freeze({ label: 'Zone 5 时长', unit: '', max: maxDuration, decimals: 0 }),
  zone4_s: Object.freeze({ label: 'Zone 4 时长', unit: '', max: maxDuration, decimals: 0 }),
  zone3_s: Object.freeze({ label: 'Zone 3 时长', unit: '', max: maxDuration, decimals: 0 }),
});
export const cardioMetrics = metrics;
export const cardioTypes = Object.freeze(Object.fromEntries([
  ['incline', '爬坡', ['slope_pct', 'distance_km']],
  ['stairs', '爬楼机', ['speed_level', 'floors', 'steps']],
  ['run', '跑步', ['distance_km', 'slope_pct']],
  ['row', '划船', ['distance_km']],
  ['hike', '徒步', ['distance_km', 'elevation_m']],
  ['ride', '骑行', ['distance_km', 'power_w']],
  ['hiit', 'HIIT', []],
  ['hyrox', 'HYROX', []],
  ['kickboxing', '踢拳', []],
].map(([id, label, fields]) => [id, Object.freeze({ label,
  fields: Object.freeze([...fields, 'avg_hr_bpm', ...(id === 'hiit' ? cardioZoneFields : [])]) })])));
const validId = (v) => typeof v === 'string' && /^[A-Za-z0-9_-]{1,160}$/.test(v);

export function createCardio(type, now = new Date()) {
  check(Object.hasOwn(cardioTypes, type), '有氧项目无效');
  return { id: newId(), type, date: localWorkoutDate(now), created_at: now.getTime(), duration_s: 0 };
}
export function formatCardioTime(seconds) {
  const minutes = Math.floor(seconds / 60);
  return minutes + ':' + String(seconds % 60).padStart(2, '0');
}
export const formatCardioZoneDuration = formatCardioTime;

export function cardioDerived(record) {
  const { distance_km: d, duration_s: t, type } = record;
  if (!(d > 0 && t > 0)) return null;
  if (type === 'incline') return ['平均速度', (d * 3600 / t).toFixed(1) + ' km/h'];
  if (type === 'run') return ['平均配速', formatCardioTime(Math.round(t / d)) + ' /km'];
  if (type === 'row') return ['平均配速', formatCardioTime(Math.round(t / (2 * d))) + ' /500 m'];
  return null;
}
export const cardioHistory = (data, type, exclude) => (data.cardio ?? [])
  .filter((r) => r.type === type && r.id !== exclude).sort(workoutOrder);

function validMetric(value, metric) {
  return typeof value === 'number' && Number.isFinite(value) &&
    value >= (metric.min ?? (metric.negative ? -metric.max : 0)) && value <= metric.max &&
    Number(value.toFixed(metric.decimals)) === value;
}

export function parseCardioMetric(raw, key) {
  const field = metrics[key];
  const value = raw.trim().replace(',', '.');
  if (!value) return undefined;
  const n = Number(value);
  if (!/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(value) || !validMetric(n, field)) {
    const min = field.min ?? (field.negative ? -field.max : 0);
    throw new Error(field.label + '请输入 ' + min + ' 到 ' + field.max +
      ' 之间的' + (field.decimals ? '数值，最多 ' + field.decimals + ' 位小数' : '整数'));
  }
  return n === 0 ? 0 : n;
}

// Two optional numeric components preserve the distinction between a missing
// external measurement and an explicitly measured zero. Bounds match normal
// recorded durations; no imposed zone definitions or total-time sum constraint.
export function parseCardioZoneDuration(minutesRaw, secondsRaw, key) {
  check(cardioZoneFields.includes(key), '心率区间无效');
  const minutes = minutesRaw.trim(), seconds = secondsRaw.trim();
  if (!minutes && !seconds) return undefined;
  const label = metrics[key].label;
  if (minutes && !/^\d{1,4}$/.test(minutes)) {
    throw Object.assign(new Error(label + '分钟数请输入 0–9999 的整数'), { part: 'minutes' });
  }
  if (seconds && (!/^\d{1,2}$/.test(seconds) || Number(seconds) > 59)) {
    throw Object.assign(new Error(label + '秒数请输入 0–59 的整数'), { part: 'seconds' });
  }
  return Number(minutes) * 60 + Number(seconds);
}

export function validateCardio(data) {
  if (!Object.hasOwn(data, 'cardio')) return;
  check(Array.isArray(data.cardio), '有氧记录无效');
  const ids = new Set();
  for (const r of data.cardio) {
    check(isRecord(r) && validId(r.id) && !ids.has(r.id) &&
      typeof r.type === 'string' && Object.hasOwn(cardioTypes, r.type) &&
      validWorkoutDate(r.date) && Number.isSafeInteger(r.created_at) &&
      r.created_at >= 0 && r.created_at <= 8.64e15 &&
      Number.isInteger(r.duration_s) && r.duration_s > 0 && r.duration_s <= maxDuration,
    '有氧项目、日期或时长无效');
    ids.add(r.id);
    for (const key of Object.keys(metrics)) {
      if (Object.hasOwn(r, key)) check(cardioTypes[r.type].fields.includes(key) &&
        validMetric(r[key], metrics[key]), '有氧指标无效');
    }
    check(!Object.hasOwn(r, 'brand') || (typeof r.brand === 'string' && r.brand.trim() && r.brand.length <= 80),
      '有氧品牌无效');
    check(Object.hasOwn(r, 'gym_id') === Object.hasOwn(r, 'gym_name') &&
      (!Object.hasOwn(r, 'gym_id') || (validId(r.gym_id) && typeof r.gym_name === 'string' && r.gym_name.trim())),
    '有氧场馆无效');
  }
}
