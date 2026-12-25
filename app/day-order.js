import { validWorkoutDate, workoutOrder } from './workout-model.js';

// IDs are unique within each table, not across strength and cardio.
export const sessionRef = r => (r.cardio === true ? 'cardio:' : 'strength:') + r.id;
const same = (a, b) => a.length === b.length && a.every((value, i) => value === b[i]);
const defaultOrder = (a, b) => Number(a.cardio === true) - Number(b.cardio === true) || workoutOrder(a, b);

// Project only the live members of this date/scope. Missing IDs from older
// clients cannot create phantom rows; new arrivals follow the saved group.
export function orderedSessions(sessions, preferred) {
  const result = [...sessions].sort(defaultOrder);
  if (!preferred?.length) return result;
  const remaining = new Map(result.map(r => [sessionRef(r), r]));
  const ordered = [];
  for (const ref of preferred) {
    if (!remaining.has(ref)) continue;
    ordered.push(remaining.get(ref));
    remaining.delete(ref);
  }
  return ordered.concat([...remaining.values()]);
}

function setPreference(data, date, refs) {
  if (refs.length) (data.session_day_order ??= {})[date] = refs;
  else if (data.session_day_order) {
    delete data.session_day_order[date];
    if (!Object.keys(data.session_day_order).length) delete data.session_day_order;
  }
}

// Called inside the same transaction that deletes/moves a session. Never
// resurrect its old position if that record is later moved back.
export function forgetSessionPosition(data, date, ref) {
  const refs = data.session_day_order?.[date];
  if (refs?.includes(ref)) setPreference(data, date, refs.filter(key => key !== ref));
}

export function saveDayOrder(data, date, expected, order) {
  if (!validWorkoutDate(date)) throw new Error('训练日期无效');
  const sessions = [];
  for (const [rows, cardio] of [[data.workouts, false], [data.cardio, true]]) {
    for (const r of rows ?? []) if (r.date === date) sessions.push({id:r.id, date, created_at:r.created_at, cardio});
  }
  const defaults = orderedSessions(sessions).map(sessionRef);
  const current = orderedSessions(sessions, data.session_day_order?.[date]).map(sessionRef);
  const membership = new Set(current);
  if (!same(current, expected) || order.length !== current.length || new Set(order).size !== order.length ||
      !order.every(ref => membership.has(ref))) throw new Error('当天记录已变化，请取消后重新排序');
  setPreference(data, date, same(order, defaults) ? [] : [...order]);
}

// All three deletion surfaces use the exact typed identity and clean the
// order preference in the same successful transaction. Same-ID records of
// the other kind and every record on other dates remain untouched.
export function deleteSessionRecord(data, expected, cardio) {
  if(typeof cardio!=='boolean')throw new Error('训练记录类型无效');
  const table=cardio?'cardio':'workouts';
  const records=data[table]??[];
  const record=records.find(r=>r.id===expected.id);
  if(!record||record.date!==expected.date)throw new Error('训练记录已变化，请重新打开');
  data[table]=records.filter(r=>r.id!==expected.id);
  forgetSessionPosition(data,record.date,sessionRef({id:expected.id,cardio}));
}
