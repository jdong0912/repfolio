import { check, displayVariant, isRecord, newId, validPath } from './model.js';
import { cableUses, isCableStation } from './cable-catalog.js';

export const workoutUnits = ['kg', 'lb'];
const workoutId = (value) => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,160}$/.test(value);
const nullableId = (value) => value === null || workoutId(value);
const label = (value) => typeof value === 'string' && !!value.trim() && value.length <= 720;
const millis = (value) => Number.isSafeInteger(value) && value >= 0 && value <= 8.64e15;

export function localWorkoutDate(now = new Date()) {
  const year = String(now.getFullYear()).padStart(4, '0');
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return year + '-' + month + '-' + day;
}

export function validWorkoutDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return year > 0 && month >= 1 && month <= 12 && day >= 1 &&
    day <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}

export function workoutOrder(a, b) {
  return b.date.localeCompare(a.date) || b.created_at - a.created_at || a.id.localeCompare(b.id);
}

export function createWorkout(now = new Date()) {
  return {
    id: newId(),
    name: '训练',
    date: localWorkoutDate(now),
    created_at: now.getTime(),
    gym_id: null,
    gym_name: '',
    elapsed_ms: 0,
    running_since: null,
    actions: [],
  };
}

export function elapsedWorkout(workout, now = Date.now()) {
  return Math.min(8.64e15,
    workout.elapsed_ms + (workout.running_since === null ? 0 : Math.max(0, now - workout.running_since)));
}

export function toggleWorkoutTimer(workout, now = Date.now()) {
  if (workout.running_since === null) workout.running_since = now;
  else {
    workout.elapsed_ms = elapsedWorkout(workout, now);
    workout.running_since = null;
  }
}

export function actionTarget(row, action) {
  return {
    equipment_id: row.equipment?.id ?? null,
    action_id: action.cable_definition_id ? null : action.id,
    cable_definition_id: action.cable_definition_id ?? null,
  };
}

export const workoutActionKey = (target) =>
  JSON.stringify([target.equipment_id, target.action_id, target.cable_definition_id]);

export function workoutAction(row, action) {
  return {
    ...actionTarget(row, action),
    id: newId(),
    name: row.label,
    use: displayVariant(action.variant),
    image: row.equipment?.image ?? null,
    unit: 'kg',
    sets: [],
  };
}

export function workoutNotes(data, entry) {
  if (entry.cable_definition_id !== null) {
    const machine = data.equipment.find((e) => e.id === entry.equipment_id);
    if (!isCableStation(machine)) return '';
    return cableUses(data, machine).find((a) =>
      a.cable_definition_id === entry.cable_definition_id)?.notes ?? '';
  }
  return data.actions.find((a) => a.id === entry.action_id &&
    (a.equipment_id ?? null) === entry.equipment_id)?.notes ?? '';
}

export function workoutHistory(data, currentId, target) {
  const workouts = data.workouts ?? [];
  const currentIndex = workouts.findIndex((w) => w.id === currentId);
  if (currentIndex < 0) return [];
  const current = workouts[currentIndex];
  const key = workoutActionKey(target);
  // A later-entered backfill is still earlier if its local date is earlier.
  // For the same date use creation time, with saved insertion order to break
  // the rare tie when two sessions were created in the same millisecond.
  const earlier = workouts.filter((w, index) => w.date < current.date ||
    (w.date === current.date && (
      w.created_at < current.created_at ||
      (w.created_at === current.created_at && index < currentIndex)
    )));
  return earlier.sort(workoutOrder).flatMap((w) => {
      const sets = w.actions.filter((a) => workoutActionKey(a) === key)
        .flatMap((a) => a.sets.filter((s) => s.done));
      return sets.length ? [{ workout: w, sets }] : [];
    });
}

export function createWorkoutSet(entry) {
  const last = entry.sets.at(-1);
  return {
    id: newId(),
    weight: last?.weight ?? null,
    reps: last?.reps ?? null,
    // A copied weight is an entered number + unit, never a naked number.
    unit: last?.weight != null ? last.unit : entry.unit,
    warmup: false,
    done: false,
  };
}

// Explicitly recording another unit is a new measurement, not a conversion
// or a relabel of existing load. Completed work remains immutable here.
export function switchDraftSetUnit(set, unit) {
  if (set.done || !workoutUnits.includes(unit) || unit === set.unit) return;
  set.weight = null;
  set.unit = unit;
}

export const validWeight = (value) =>
  value === null || (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 99999);
export const validReps = (value) =>
  value === null || (Number.isInteger(value) && value >= 1 && value <= 9999);
export const canCompleteSet = (entry, set) => set.reps !== null && (entry.equipment_id === null || set.weight !== null);

export function workoutImages(data) {
  return (data.workouts ?? []).flatMap((w) => w.actions.map((a) => a.image));
}

export function validateWorkouts(data) {
  const error = '训练记录格式不正确，未写入';
  check(!Object.hasOwn(data, 'workouts') || Array.isArray(data.workouts), error);
  function unique(row, seen) {
    check(isRecord(row) && workoutId(row.id) && !seen.has(row.id), error);
    seen.add(row.id);
  }
  const sessions = new Set();
  for (const w of data.workouts ?? []) {
    unique(w, sessions);
    check(label(w.name) && validWorkoutDate(w.date) && millis(w.created_at) && millis(w.elapsed_ms) &&
      (w.running_since === null || millis(w.running_since)) && nullableId(w.gym_id) &&
      (w.gym_id === null ? w.gym_name === '' : label(w.gym_name)) && Array.isArray(w.actions), error);
    const entries = new Set();
    for (const a of w.actions) {
      unique(a, entries);
      check(nullableId(a.equipment_id) && (
        (workoutId(a.action_id) && a.cable_definition_id === null) ||
        (a.action_id === null && workoutId(a.equipment_id) && workoutId(a.cable_definition_id))
      ) && label(a.name) && typeof a.use === 'string' && a.use.length <= 720 &&
        (a.image === null || (a.equipment_id !== null && validPath(a.image))) &&
        workoutUnits.includes(a.unit) && Array.isArray(a.sets), error);
      const sets = new Set();
      for (const s of a.sets) {
        unique(s, sets);
        check(validWeight(s.weight) && validReps(s.reps) && workoutUnits.includes(s.unit) &&
          typeof s.warmup === 'boolean' && typeof s.done === 'boolean' && (!s.done || canCompleteSet(a, s)), error);
      }
    }
  }
}
