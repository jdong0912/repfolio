import { hiitExercises } from './hiit-model.js';

// Plans own ordered instance IDs, not exercises or media. A deleted target
// retains its identity and a readable name; never rebind it by name.
const id = () => crypto.randomUUID();
const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,160}$/.test(value);
const validName = value => typeof value === 'string' && !!value.trim() && value.length <= 160;
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const integer = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const requireValid = (condition, message = 'HIIT WoD 格式无效') => {
  if (!condition) throw new Error(message);
};
const uniqueRows = (rows, min, max) => {
  requireValid(Array.isArray(rows) && rows.length >= min && rows.length <= max);
  const ids = new Set();
  for (const row of rows) {
    requireValid(record(row) && validId(row.id) && !ids.has(row.id));
    ids.add(row.id);
  }
};
export const allWods = data => data.hiit_wods ?? [];
export const newStage = () => ({ id: id(), on_s: null, off_s: null, exercises: [] });
export const newWod = () => ({
  id: id(), name: '', stage_rest_s: 60,
  cycles: null, cycle_rest_s: null, stages: [newStage()],
});
export const makeExerciseRef = row => ({ id: id(), exercise_id: row.id, name: row.name });
export const stageSegments = stage => stage.exercises.length;
export const stagePreview = (stage, limit = 4) => stage.exercises.slice(0,limit);
export const timingsReady = stage => integer(stage.on_s,1,3600) && integer(stage.off_s,0,3600);
export function duplicateExerciseRef(ref) {
  return { ...structuredClone(ref), id: id() };
}
export const resolveExerciseRef = (data, ref) => hiitExercises(data).find(row => row.id === ref.exercise_id) ?? null;

// Only the initial experimental WoD format was retired with the owner's
// approval. Never reinterpret that format or reset the rest of the catalog.
export class UnsupportedWodFormat extends Error {
  constructor() { super('旧版 WoD 格式已停用，请在旧版删除 WoD 后再使用新版。其他资料未被更改。'); }
}
export function validateWods(wods) {
  uniqueRows(wods, 0, Number.MAX_SAFE_INTEGER);
  for (const wod of wods) {
    if (Object.hasOwn(wod,'work_s') || Object.hasOwn(wod,'rest_s')) throw new UnsupportedWodFormat();
    requireValid(validName(wod.name));
    requireValid(integer(wod.stage_rest_s, 0, 3600));
    requireValid(wod.cycles === null || integer(wod.cycles, 1, 99));
    requireValid(wod.cycle_rest_s === null || integer(wod.cycle_rest_s, 0, 3600));
    uniqueRows(wod.stages, 1, 99);
    for (const stage of wod.stages) {
      if (Object.hasOwn(stage,'repeats') || Object.hasOwn(stage,'work_s') || Object.hasOwn(stage,'rest_s')) throw new UnsupportedWodFormat();
      requireValid(timingsReady(stage));
      uniqueRows(stage.exercises, 1, 99);
      for (const entry of stage.exercises) requireValid(validId(entry.exercise_id) && validName(entry.name));
    }
  }
}

// Timing is a pure projection, not an execution schedule. Work-to-work rests
// apply only within a Stage; transition rests replace the last work-to-work
// rest. There is no rest after the last segment of the last cycle.
export function summarizeWod(wod) {
  let segment_count = 0, cycle_s = 0, configured = true;
  for (const stage of wod.stages) {
    const n = stageSegments(stage);
    segment_count += n;
    if (!timingsReady(stage)) { configured = false; continue; }
    cycle_s += n * stage.on_s + Math.max(0, n - 1) * stage.off_s;
  }
  cycle_s += Math.max(0, wod.stages.length - 1) * wod.stage_rest_s;
  if (!configured) cycle_s = null;
  const manual_intercycle_rest = wod.cycles !== 1 && wod.cycle_rest_s === null;
  const total_s = cycle_s === null || wod.cycles === null || manual_intercycle_rest
    ? null : cycle_s * wod.cycles + (wod.cycles - 1) * (wod.cycle_rest_s ?? 0);
  return { stage_count: wod.stages.length, segment_count, cycle_s, total_s, manual_intercycle_rest };
}

export function saveWod(data, wod) {
  requireValid(typeof wod.name === 'string' && validName(wod.name.trim()), '请填写 WoD 名称（最多 160 字符）');
  requireValid(Array.isArray(wod.stages) && wod.stages.length > 0 && wod.stages.every(stage => Array.isArray(stage?.exercises) && stage.exercises.length > 0), '每个 Stage 至少需要一个动作');
  const rows = allWods(data);
  const index = rows.findIndex(row => row.id === wod.id);
  const previous = rows[index];
  // Retain opaque fields even if callers submit only the known fields.
  const saved = structuredClone({
    ...previous, ...wod, name: wod.name.trim(),
    stages: wod.stages.map(stage => {
      const priorStage = previous?.stages.find(row => row.id === stage.id);
      return { ...priorStage, ...stage, exercises: stage.exercises.map(ref => ({
        ...priorStage?.exercises.find(row => row.id === ref.id), ...ref,
      })) };
    }),
  });
  validateWods([saved]);
  const next = rows.slice();
  if (index < 0) next.push(saved);
  else next[index] = saved;
  data.hiit_wods = next;
  return saved;
}

export function deleteWod(data, id) {
  const rows = allWods(data);
  requireValid(rows.some(row => row.id === id), 'WoD 已不存在');
  const remaining = rows.filter(row => row.id !== id);
  if (remaining.length) data.hiit_wods = remaining;
  else delete data.hiit_wods; // No defaults or tombstones to preserve; empty stays importable.
}

export function cloneWod(wod) {
  return structuredClone({ ...wod, id: id(), name: wod.name.slice(0, 157) + ' 副本',
    stages: wod.stages.map(stage => ({ ...stage, id: id(), exercises: stage.exercises.map(ref => ({ ...ref, id: id() })) })),
  });
}
