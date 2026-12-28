import { validateWods } from './wod-model.js';
import { hiitExercises } from './hiit-model.js';
import { localWorkoutDate, validWorkoutDate } from './workout-model.js';
import { maxDuration } from './cardio-model.js';

export const leadInMs = 3000;
export const maxActiveMs = maxDuration * 1000;
export const largestTrustedTickMs = 2500;
export const hiitSessionKey = 'x-repfolio-hiit-session-v1';
const sessionFormat = 'repfolio/hiit-session@1';
const id = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,160}$/.test(value);
const integer = (n, min, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(n) && n >= min && n <= max;
const validName = name => typeof name === 'string' && Boolean(name.trim()) && name.length <= 160;
const endedKinds = ['complete', 'manual', 'limit'];
const phaseKinds = ['prepare', 'work', 'rest', 'stage-rest', 'cycle-rest', 'manual-rest'];
const startPhase = (cycle = 0) => ({ kind:'work', cycle, stage:0, action:0 });

// Freeze the selected WOD's ordered instance identities and displayed names.
// The timer never rebinds by name or silently follows a later plan edit.
export function snapshotWod(wod, data) {
  validateWods([wod]);
  const names = new Map(hiitExercises(data).map(ex => [ex.id, ex.name]));
  return {
    id:wod.id, name:wod.name, stage_rest_s:wod.stage_rest_s,
    cycles:wod.cycles, cycle_rest_s:wod.cycle_rest_s,
    stages:wod.stages.map(stage => ({
      id:stage.id, on_s:stage.on_s, off_s:stage.off_s,
      exercises:stage.exercises.map(ref => ({
        id:ref.id, exercise_id:ref.exercise_id, name:names.get(ref.exercise_id) ?? ref.name,
      })),
    })),
  };
}

export function createRun(wod, runId = crypto.randomUUID()) {
  validateWods([wod]);
  if (!id(runId)) throw new Error('HIIT 计时编号无效');
  return {
    id:runId, status:'ready', started_at:null, date:null,
    phase:{ ...startPhase(), kind:'prepare' }, phase_ms:0, elapsed_ms:0,
    completed_actions:0, completed_cycles:0, ended:null,
  };
}

export function phaseDuration(wod, phase) {
  switch (phase.kind) {
    case 'prepare': return leadInMs;
    case 'work': return wod.stages[phase.stage].on_s * 1000;
    case 'rest': return wod.stages[phase.stage].off_s * 1000;
    case 'stage-rest': return wod.stage_rest_s * 1000;
    case 'cycle-rest': return wod.cycle_rest_s * 1000;
    case 'manual-rest': return null;
    default: throw new Error('HIIT 计时阶段无效');
  }
}
const lastAction = (wod, p) => p.action === wod.stages[p.stage].exercises.length - 1;
const lastStage = (wod, p) => p.stage === wod.stages.length - 1;
const lastCycle = (wod, p) => wod.cycles !== null && p.cycle === wod.cycles - 1;

// Keep only a cursor. Do not multiply the WOD into a giant sequence or
// pre-generate an unbounded number of cycles. Gaps exist only at their own
// boundary, never after the final work or in addition to another gap.
function nextPhase(wod, p) {
  if (p.kind === 'prepare') return startPhase();
  if (p.kind === 'rest') return {...p, kind:'work', action:p.action + 1};
  if (p.kind === 'stage-rest') return {...p, kind:'work', stage:p.stage + 1, action:0};
  if (p.kind === 'cycle-rest' || p.kind === 'manual-rest') return startPhase(p.cycle + 1);
  if (!lastAction(wod, p)) return wod.stages[p.stage].off_s
    ? {...p, kind:'rest'} : {...p, action:p.action + 1};
  if (!lastStage(wod, p)) return wod.stage_rest_s
    ? {...p, kind:'stage-rest'} : {...p, stage:p.stage + 1, action:0};
  if (lastCycle(wod, p)) return null;
  if (wod.cycle_rest_s === null) return {...p, kind:'manual-rest'};
  if (wod.cycle_rest_s) return {...p, kind:'cycle-rest'};
  return startPhase(p.cycle + 1);
}

// Upcoming work is a separate projection; the recovery's display never
// changes its original cursor/counting semantics.
export function workAfter(wod, phase) {
  let p = nextPhase(wod, phase);
  if (p && p.kind !== 'work') p = nextPhase(wod, p);
  return p;
}
// Midpoint is an active-time crossing in one distinct work occurrence.
// This needs no persisted flag: restored/paused snapshots retain phase_ms.
export function crossedWorkHalfway(wod, previous, next) {
  if (previous.status !== 'running' || next.status !== 'running' ||
      previous.phase.kind !== 'work' || next.phase.kind !== 'work' ||
      phaseIdentity(previous) !== phaseIdentity(next)) return false;
  const half = phaseDuration(wod, previous.phase) / 2;
  return previous.phase_ms < half && next.phase_ms >= half;
}
export const referenceAt = (wod, phase) => phase && wod.stages[phase.stage].exercises[phase.action];

export function startRun(run, now = new Date()) {
  if (run.status !== 'ready') return run;
  return {...run, status:'running', started_at:now.getTime(), date:localWorkoutDate(now)};
}
export function pauseRun(run) {
  return run.status === 'running' ? {...run, status:'paused'} : run;
}
export function resumeRun(run) {
  return run.status === 'paused' ? {...run, status:'running'} : run;
}
export function finishRun(run, ended = 'manual') {
  return run.status === 'finished' ? run : {...run, status:'finished', ended};
}

export function advanceRun(wod, run, deltaMs) {
  if (run.status !== 'running' || !integer(deltaMs, 0)) return run;
  let r = {...run};
  let budget = deltaMs;
  while (r.status === 'running' && budget > 0) {
    const p = r.phase, duration = phaseDuration(wod, p);
    const active = p.kind !== 'prepare';
    const room = duration === null ? Infinity : duration - r.phase_ms;
    const step = Math.min(budget, room, active ? maxActiveMs - r.elapsed_ms : Infinity);
    r.phase_ms += step;
    if (active) r.elapsed_ms += step;
    budget -= step;
    if (duration !== null && r.phase_ms === duration) {
      if (p.kind === 'work') {
        r.completed_actions++;
        if (lastAction(wod, p) && lastStage(wod, p)) r.completed_cycles++;
      }
      const next = nextPhase(wod, p);
      if (!next) { r = finishRun(r, 'complete'); break; }
      r.phase = next;
      r.phase_ms = 0;
    }
    // The existing normal cardio schema supports at most 599999 seconds.
    // Stop at that exact measured time, visibly mark the exceptional outcome,
    // and never silently truncate or auto-create several histories.
    if (r.elapsed_ms === maxActiveMs) { r = finishRun(r, 'limit'); break; }
    if (!step) break;
  }
  return r;
}

export function continueCycle(wod, run) {
  if (run.status !== 'running' || run.phase.kind !== 'manual-rest') return run;
  return {...run, phase:nextPhase(wod, run.phase), phase_ms:0};
}

export const phaseSeconds = (wod, run) => {
  const duration = phaseDuration(wod, run.phase);
  return duration === null ? Math.floor(run.phase_ms / 1000) : Math.ceil(Math.max(0,duration - run.phase_ms) / 1000);
};

export function phaseIdentity(run) {
  const p = run.phase;
  return p.kind + ':' + p.cycle + ':' + p.stage + ':' + p.action;
}

// A late callback is not evidence that the user exercised while the phone
// slept, was locked, or the main thread stopped. Short callback jitter keeps
// exact phase deadlines; a large gap credits no unobserved work.
export function sampleRun(wod, run, previous, now, wallGap = now-previous) {
  const gap = now - previous;
  // Date changes are never used to accrue duration; they only detect a
  // suspended monotonic clock or unexplained system clock jump.
  if (!integer(gap, 0, largestTrustedTickMs) || !integer(wallGap,0,largestTrustedTickMs)) return { run:pauseRun(run), interrupted:true };
  return { run:advanceRun(wod, run, gap), interrupted:false };
}

// Per-tab recovery data is never part of the user's catalog, backup or
// media ownership. Validate both separately stored snapshots before resuming.
export function restoredRun(wod, progress) {
  try { validateWods([wod]); }
  catch { return null; }
  const p = progress?.phase;
  if (!progress || !id(progress.id) || !['running','paused','finished'].includes(progress.status) ||
      !integer(progress.started_at,0,8.64e15) || !validWorkoutDate(progress.date) ||
      !integer(progress.elapsed_ms,0,maxActiveMs) || !integer(progress.phase_ms,0,maxActiveMs) ||
      !integer(progress.completed_cycles,0,maxDuration) || !integer(progress.completed_actions,0,maxDuration) ||
      !p || !phaseKinds.includes(p.kind) || !integer(p.cycle,0,wod.cycles == null ? maxDuration : wod.cycles-1) ||
      !integer(p.stage,0,wod.stages.length-1) ||
      !integer(p.action,0,wod.stages[p.stage].exercises.length-1) ||
      (progress.status === 'finished' ? !endedKinds.includes(progress.ended) : progress.ended !== null)) return null;
  if ((p.kind === 'prepare' && (p.cycle || p.stage || p.action || progress.elapsed_ms)) ||
      (p.kind === 'rest' && (lastAction(wod,p) || !wod.stages[p.stage].off_s)) ||
      (p.kind === 'stage-rest' && (!lastAction(wod,p) || lastStage(wod,p) || !wod.stage_rest_s)) ||
      (p.kind === 'cycle-rest' && (!lastAction(wod,p) || !lastStage(wod,p) || lastCycle(wod,p) || !wod.cycle_rest_s)) ||
      (p.kind === 'manual-rest' && (!lastAction(wod,p) || !lastStage(wod,p) || lastCycle(wod,p) || wod.cycle_rest_s !== null))) return null;
  const duration = phaseDuration(wod,p);
  if ((duration !== null && (progress.phase_ms > duration ||
      (progress.phase_ms === duration && progress.status !== 'finished'))) ||
      (p.kind !== 'prepare' && progress.phase_ms > progress.elapsed_ms)) return null;
  const n = wod.stages.reduce((sum,s) => sum+s.exercises.length,0);
  const earlier = wod.stages.slice(0,p.stage).reduce((sum,s) => sum+s.exercises.length,0);
  const phaseCompleted = p.kind === 'prepare' ? 0 : p.kind === 'work'
    ? Number(progress.phase_ms === duration) : 1;
  if (progress.completed_actions !== p.cycle*n + earlier+p.action+phaseCompleted ||
      progress.completed_cycles !== p.cycle + Number(p.kind !== 'prepare' &&
        lastAction(wod,p) && lastStage(wod,p) && phaseCompleted === 1)) return null;
  return {...progress, status:progress.status === 'finished' ? 'finished' : 'paused'};
}

// Manual completion is a reversible review step; the original cursor and
// elapsed counters are already in the checkpoint. A natural/limit completion
// is terminal, and a restored malformed boundary must never resume.
export function reopenManualRun(wod, run) {
  if (run.status !== 'finished' || run.ended !== 'manual' || run.elapsed_ms >= maxActiveMs) return null;
  return restoredRun(wod,{...run,status:'paused',ended:null});
}

// A normal existing cardio record is the single source for Training/Journey
// duration and day counts. The namespaced extension is only provenance; no
// new media paths, derived exercise metrics, or secondary history store.
export function hiitSessionMeta(record) {
  const meta = record?.[hiitSessionKey];
  return record?.type === 'hiit' && meta?.format === sessionFormat &&
    id(meta.wod_id) && validName(meta.wod_name) &&
    integer(meta.completed_cycles,0,maxDuration) && integer(meta.completed_actions,0,maxDuration) &&
    endedKinds.includes(meta.ended) ? meta : null;
}

export function buildHiitRecord(wod, run, {gym, avgHr, zone5_s, zone4_s, zone3_s} = {}) {
  const duration = Math.floor(run.elapsed_ms/1000);
  if (run.status !== 'finished' || !integer(duration,1,maxDuration) ||
      !integer(run.started_at,0,8.64e15) || !validWorkoutDate(run.date))
    throw new Error('至少需要 1 秒实际训练时长才能保存');
  const zoneDetails = {};
  for (const [key,value] of Object.entries({zone5_s,zone4_s,zone3_s})) {
    if (value === undefined) continue;
    if (!integer(value,0,maxDuration)) throw new Error('心率区间时长无效');
    zoneDetails[key] = value;
  }
  return {
    id:run.id, type:'hiit', date:run.date, created_at:run.started_at, duration_s:duration,
    [hiitSessionKey]:{format:sessionFormat, wod_id:wod.id, wod_name:wod.name,
      completed_cycles:run.completed_cycles, completed_actions:run.completed_actions, ended:run.ended},
    ...(gym ? {gym_id:gym.id, gym_name:gym.name} : {}),
    ...(avgHr === undefined ? {} : {avg_hr_bpm:avgHr}),
    ...zoneDetails,
  };
}
export function matchingRecordedRun(data, wod, run) {
  const existing = (data.cardio ?? []).find(r => r.id === run.id);
  return Boolean(existing && hiitSessionMeta(existing)?.wod_id === wod.id && existing.created_at === run.started_at);
}
export function saveHiitRecord(data, wod, run, details) {
  if (matchingRecordedRun(data,wod,run)) return false; // no duplicate retry/reload
  if ((data.cardio ?? []).some(r => r.id === run.id)) throw new Error('计时记录编号冲突，未写入');
  const record = buildHiitRecord(wod,run,details);
  (data.cardio ??= []).push(record);
  return true;
}
