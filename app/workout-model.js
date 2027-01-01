import { cableDirectory, cableNoteScopes, genericCableStation } from './cable-catalog.js';
import { standaloneTypes, check, displayVariant, isRecord, newId, validPath, setCableNotes, setCableStationNotes } from './model.js';

// Stored colors are optional manual overrides. Unknown values render the legacy
// blue and survive reads/exports; absence follows the current ordered rules.
export const calendarPalette = Object.freeze({
  blue: '默认蓝', violet: '藤紫', rose: '玫瑰粉', orange: '杏橙', gold: '麦黄', aqua: '湖青',
});
export function calendarColor(value) {
  return typeof value === 'string' && Object.hasOwn(calendarPalette, value) ? value : 'blue';
}
export function setCalendarColor(workout, value) {
  if (typeof value !== 'string' || !Object.hasOwn(calendarPalette, value)) throw new Error('未知日历颜色');
  workout.calendar_color = value;
}

// Only '*' is special. Anchor both ends, then consume literal middle pieces
// left-to-right without regular expressions or recursive backtracking.
export function matchesColorPattern(name, pattern) {
  const title = name.trim().toLowerCase();
  const parts = pattern.trim().toLowerCase().split('*');
  if (parts.length === 1) return title === parts[0];
  const start = parts.shift(), end = parts.pop();
  if (!title.startsWith(start) || !title.endsWith(end)) return false;
  let offset = start.length;
  const limit = title.length - end.length;
  for (const part of parts) {
    if (!part) continue;
    const at = title.indexOf(part, offset);
    if (at < 0) return false;
    offset = at + part.length;
    if (offset > limit) return false;
  }
  return offset <= limit;
}

export function workoutBadgeColor(workout, rules = []) {
  if (Object.hasOwn(workout, 'calendar_color')) return calendarColor(workout.calendar_color);
  return calendarColor(rules.find(rule => matchesColorPattern(workout.name, rule.pattern))?.color);
}

export const workoutUnits = ['kg', 'lb'];
export const historicalOrphanKind = 'historical_orphan';
export const isHistoricalOrphan = (entry) => entry.kind === historicalOrphanKind;
const orphanKeys = new Set(['kind', 'id', 'name', 'source_label', 'sets']);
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
  isHistoricalOrphan(target) ? null : JSON.stringify([target.equipment_id, target.action_id, target.cable_definition_id]);

export function workoutAction(row, action) {
  return {
    ...actionTarget(row, action),
    type: row.equipment?.type ?? action.type, // Immutable snapshot: labels and images survive catalog edits/deletions.
    id: newId(),
    name: row.label,
    use: displayVariant(action.variant),
    image: (row.equipment ? row.equipment.image : action.image) ?? null,
    ...(!row.equipment && standaloneTypes.includes(action.type)
      ? { illustration_key: typeof action.illustration_key === 'string' ? action.illustration_key : null }
      : {}),
    unit: 'kg',
    sets: [],
  };
}

// Change only the selected entry's movement snapshot. A replacement is not a
// new plan or a new set; even recorded loads, units and completion stay put.
export function replaceWorkoutAction(workout, id, replacement) {
  const entry = workout.actions.find(a => a.id === id);
  check(entry && !isHistoricalOrphan(entry), '该训练动作不可替换');
  const key = workoutActionKey(replacement);
  if (key === workoutActionKey(entry)) return false;
  check(!workout.actions.some(a => a.id !== id && workoutActionKey(a) === key), '动作已在本次训练');
  check(entry.sets.every(s => !s.done || canCompleteSet(replacement, s)), '请先为已完成组填写有效重量');
  Object.assign(entry, { ...replacement, id, unit: entry.unit, sets: entry.sets });
  if (!Object.hasOwn(replacement, 'illustration_key')) delete entry.illustration_key;
  return true;
}

// Older snapshots do not identify whether their image came from a use or the
// equipment. Only suppress a provable legacy use image; preserve all original
// snapshot bytes and keep displaying snapshots with an ambiguous origin.
export function workoutDisplayImage(data, entry) {
  if (!entry.image || !entry.equipment_id) return entry.image ?? null;
  const ownImage = data.equipment.find((e) => e.id === entry.equipment_id)?.image ?? null;
  if (entry.image === ownImage) return ownImage;
  const legacy = entry.cable_definition_id !== null
    ? data.cable_metadata?.find((m) => m.definition_id === entry.cable_definition_id)?.image
    : data.actions.find((a) => a.id === entry.action_id && a.equipment_id === entry.equipment_id)?.image;
  return entry.image === legacy ? ownImage : entry.image;
}

// New standalone entries record an explicit key or null alongside their
// independent photo snapshot. Older records lacking a key may use today's
// exact live action's illustration read-only; never its photo, name or type.
// Unknown/newer keys are preserved and safely resolved by the asset registry.
export function workoutDisplayIllustrationKey(data, entry) {
  if (isHistoricalOrphan(entry) || entry.equipment_id !== null || entry.cable_definition_id !== null ||
      !standaloneTypes.includes(entry.type)) return null;
  if (Object.hasOwn(entry, 'illustration_key')) return entry.illustration_key;
  return data.actions.find(action => !action.archived && action.id === entry.action_id &&
    action.equipment_id === null && action.type === entry.type)?.illustration_key ?? null;
}

export function workoutNotes(data, entry) {
  if (isHistoricalOrphan(entry)) return '';
  if (entry.cable_definition_id !== null) {
    return data.cable_metadata?.find(row => row.definition_id === entry.cable_definition_id)?.notes ?? '';
  }
  return data.actions.find((a) => a.id === entry.action_id &&
    (a.equipment_id ?? null) === entry.equipment_id)?.notes ?? '';
}

// Labels/snapshots are not identity. Resolve the live owner again inside each
// transaction; a retained/detached history row must never recreate a use.
export function workoutNoteFields(data, entry) {
  if (isHistoricalOrphan(entry)) return [];
  if (entry.cable_definition_id) {
    const generic = entry.equipment_id === genericCableStation.id;
    const live = (generic || data.equipment.some(e => e.id === entry.equipment_id && e.type === 'cable')) &&
      cableDirectory(data).some(d => d.id === entry.cable_definition_id);
    const { station, shared } = cableNoteScopes(data, entry.equipment_id, entry.cable_definition_id);
    return [
      ...(!generic && (live || station.trim()) ? [{ key:'station', label:'本器械备注', value:station, editable:live }] : []),
      { key:'shared', label:'通用备注', value:shared, editable:live },
    ];
  }
  const action = data.actions.find(a => a.id === entry.action_id && a.equipment_id === entry.equipment_id);
  return [{ key:'use', label:'用法备注', value:action?.notes ?? '', editable:!!action && !action.archived }];
}

export function saveWorkoutNote(data, entry, key, expected, value) {
  const field = workoutNoteFields(data, entry).find(f => f.key === key);
  check(field?.editable, '原动作或器械已不存在，无法保存备注');
  check(field.value === expected, '备注已更新，请取消后重新编辑');
  if (key === 'station') setCableStationNotes(data, entry.equipment_id, entry.cable_definition_id, value);
  else if (key === 'shared') setCableNotes(data, entry.cable_definition_id, value);
  else data.actions.find(a => a.id === entry.action_id).notes = value;
}

export function workoutHistory(data, currentId, target) {
  const workouts = data.workouts ?? [];
  const currentIndex = workouts.findIndex((w) => w.id === currentId);
  if (currentIndex < 0) return [];
  const current = workouts[currentIndex];
  // A later-entered backfill is still earlier if its local date is earlier.
  // For the same date use creation time, with saved insertion order to break
  // the rare tie when two sessions were created in the same millisecond.
  const earlier = workouts.filter((w, index) => w.date < current.date ||
    (w.date === current.date && (
      w.created_at < current.created_at ||
      (w.created_at === current.created_at && index < currentIndex)
    )));
  return completedHistory(earlier, target);
}

export function catalogHistory(data, target) {
  return completedHistory(data.workouts ?? [], target);
}

function completedHistory(workouts, target) {
  const key = workoutActionKey(target);
  if (key === null) return [];
  return [...workouts].sort(workoutOrder).flatMap((w) => {
      const sets = w.actions.filter((a) => workoutActionKey(a) === key)
        .flatMap((a) => a.sets.filter((s) => s.done));
      return sets.length ? [{ workout: w, sets }] : [];
    });
}

export function createWorkoutSet(entry) {
  const last = entry.sets.at(-1);
  return {
    id: newId(),
    // Only copy weights expressed in the unit selected for the new set.
    weight: last?.unit === entry.unit ? last.weight : null,
    reps: last?.reps ?? null,
    unit: entry.unit,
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

// A workout's progress describes actual recorded rows, not a plan or
// estimated volume. A completed zero-load set counts; a blank draft does not.
export function workoutSetProgress(workout) {
  const warmup = { done: 0, total: 0 }, formal = { done: 0, total: 0 };
  for (const action of workout.actions) {
    for (const set of action.sets) {
      const group = set.warmup ? warmup : formal;
      group.total++;
      if (set.done) group.done++;
    }
  }
  return { warmup, formal };
}

export const validWeight = (value) =>
  value === null || (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 99999);
export const validReps = (value) =>
  value === null || (Number.isInteger(value) && value >= 1 && value <= 9999);
export const canCompleteSet = (entry, set) => set.reps !== null && (isHistoricalOrphan(entry) || entry.equipment_id === null || set.weight !== null);

export function workoutImages(data) {
  return (data.workouts ?? []).flatMap((w) => w.actions.filter((a) => !isHistoricalOrphan(a)).map((a) => a.image));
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
      if (isHistoricalOrphan(a)) {
        check(Object.keys(a).every((key) => orphanKeys.has(key)) &&
          label(a.name) && label(a.source_label) && Array.isArray(a.sets), error);
      } else {
        check(!Object.hasOwn(a, 'kind') && !Object.hasOwn(a, 'source_label'), error);
        check((a.equipment_id === null ? standaloneTypes.includes(a.type) :
          a.type === (a.cable_definition_id ? 'cable' : 'equipment')) && nullableId(a.equipment_id) && (
          (workoutId(a.action_id) && a.cable_definition_id === null) ||
          (a.action_id === null && workoutId(a.equipment_id) && workoutId(a.cable_definition_id))
        ) && label(a.name) && typeof a.use === 'string' && a.use.length <= 720 &&
          (a.image === null || validPath(a.image)) &&
          workoutUnits.includes(a.unit) && Array.isArray(a.sets), error);
      }
      const sets = new Set();
      for (const s of a.sets) {
        unique(s, sets);
        check(validWeight(s.weight) && validReps(s.reps) && workoutUnits.includes(s.unit) &&
          typeof s.warmup === 'boolean' && typeof s.done === 'boolean' && (!s.done || canCompleteSet(a, s)), error);
      }
    }
  }
}
