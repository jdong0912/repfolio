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
export const newStage = () => ({ id: id(), repeats: 1, work_s: null, rest_s: null, exercises: [] });
export const newWod = () => ({
  id: id(), name: '', work_s: 40, rest_s: 20, stage_rest_s: 60,
  cycles: null, cycle_rest_s: null, stages: [newStage()],
});
export const makeExerciseRef = row => ({ id: id(), exercise_id: row.id, name: row.name });
export const resolveExerciseRef = (data, ref) => hiitExercises(data).find(row => row.id === ref.exercise_id) ?? null;
export const effectiveStageTiming = (wod, stage) => ({
  work_s: stage.work_s ?? wod.work_s,
  rest_s: stage.rest_s ?? wod.rest_s,
});

export function validateWods(wods) {
  uniqueRows(wods, 0, Number.MAX_SAFE_INTEGER);
  for (const wod of wods) {
    requireValid(validName(wod.name));
    requireValid(integer(wod.work_s, 1, 3600) && integer(wod.rest_s, 0, 3600) && integer(wod.stage_rest_s, 0, 3600));
    requireValid(wod.cycles === null || integer(wod.cycles, 1, 99));
    requireValid(wod.cycle_rest_s === null || integer(wod.cycle_rest_s, 0, 3600));
    uniqueRows(wod.stages, 1, 99);
    for (const stage of wod.stages) {
      requireValid(integer(stage.repeats, 1, 99));
      requireValid(stage.work_s === null || integer(stage.work_s, 1, 3600));
      requireValid(stage.rest_s === null || integer(stage.rest_s, 0, 3600));
      uniqueRows(stage.exercises, 1, 99);
      for (const entry of stage.exercises) requireValid(validId(entry.exercise_id) && validName(entry.name));
    }
  }
}

// Timing is a pure projection, not an execution schedule. Work-to-work rests
// apply only within a Stage; transition rests replace the last work-to-work
// rest. There is no rest after the last segment of the last cycle.
export function summarizeWod(wod) {
  let segment_count = 0, cycle_s = 0;
  for (const stage of wod.stages) {
    const n = stage.exercises.length * stage.repeats;
    const { work_s, rest_s } = effectiveStageTiming(wod, stage);
    segment_count += n;
    cycle_s += n * work_s + Math.max(0, n - 1) * rest_s;
  }
  cycle_s += Math.max(0, wod.stages.length - 1) * wod.stage_rest_s;
  const manual_intercycle_rest = wod.cycles !== 1 && wod.cycle_rest_s === null;
  const total_s = wod.cycles === null || manual_intercycle_rest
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
