import test from 'node:test';
import assert from 'node:assert/strict';
import Ajv from 'ajv';
import { unzipSync } from 'fflate';
import { pack, unpack } from '../app/archive.js';
import { canImport, empty, migrate, references, remove, validate } from '../app/model.js';
import { query } from '../app/query.js';
import {
  workoutAction, workoutHistory, workoutNotes, createWorkout, createWorkoutSet, elapsedWorkout,
  toggleWorkoutTimer, validWorkoutDate, workoutOrder,
} from '../app/workout-model.js';

function scenario() {
  const data = {
    ...empty(),
    equipment: [
      { id: 'e0', name: '推胸', brand: 'Test', image: 'media/x.png' },
      { id: 'e1', name: 'Cable Station', cable_station: true },
      { id: 'e2', name: 'Cable Station', cable_station: true },
    ],
    actions: [
      { id: 'a0', equipment_id: 'e0', variant: '正握', muscle_tags: ['chest'], notes: '正握备注' },
      { id: 'a1', equipment_id: 'e0', variant: '对握', muscle_tags: ['chest'], notes: '对握备注' },
      { id: 'a2', name: '俯卧撑', muscle_tags: ['chest'] },
    ],
    cable_notes: [{ equipment_id: 'e1', definition_id: 'cable-face-pull', notes: '面拉备注' }],
    workouts: [],
  };
  const rows = query(data);
  const movement = (id, use) => {
    const row = rows.find((r) => (r.equipment?.id ?? r.actions[0].id) === id);
    return workoutAction(row, row.actions.find((a) => (a.variant ?? a.name) === use));
  };
  const media = new Map([['media/x.png', new Blob(['x'], { type: 'image/png' })]]);
  return { data, media, movement };
}
const build = (dt, actions) => ({ ...createWorkout(new Date(dt + 'T12:00:00')), actions });
function filled(a, weight, reps, done = true) {
  return { ...createWorkoutSet(a), weight, reps, done };
}

test('floating local dates and manual timer remain independent of tab edits or recreation', () => {
  const w = createWorkout(new Date(2026, 11, 20, 23, 55));
  assert.equal(w.date, '2026-12-20');
  assert(validWorkoutDate('2000-02-29'));
  assert(!validWorkoutDate('1900-02-29'));
  assert(!validWorkoutDate('2026-06-31'));
  assert(!validWorkoutDate('2026-12-20T00:00Z'));
  assert(!validWorkoutDate('0000-01-01'));
  assert.equal(elapsedWorkout(w, 20000), 0);
  toggleWorkoutTimer(w, 20000);
  const restored = structuredClone(w);
  assert.equal(elapsedWorkout(restored, 23601), 3601);
  toggleWorkoutTimer(restored, 23601);
  assert.equal(elapsedWorkout(restored, 40000), 3601);
  toggleWorkoutTimer(restored, 50000);
  assert.equal(elapsedWorkout(restored, 49000), 3601);
  assert.equal(elapsedWorkout(restored, 50200), 3801);
});

test('copy next set only copies compatible load plus reps and never checks or warms the new row', () => {
  const { movement } = scenario();
  const a = movement('e0', '正握');
  assert.equal(createWorkoutSet(a).weight, null);
  assert.equal(createWorkoutSet(a).reps, null);
  a.unit = 'lb';
  a.sets.push({ ...filled(a, 45, 8), warmup: true });
  const same = createWorkoutSet(a);
  assert.equal(same.weight, 45);
  assert.equal(same.unit, 'lb');
  assert.equal(same.reps, 8);
  assert.equal(same.done, false);
  assert.equal(same.warmup, false);
  assert.notEqual(same.id, a.sets[0].id);
  a.unit = 'kg';
  const switched = createWorkoutSet(a);
  assert.equal(switched.weight, null);
  assert.equal(switched.reps, 8);
  assert.equal(switched.unit, 'kg');
  assert.equal(a.sets[0].unit, 'lb');
  assert.equal(a.sets[0].weight, 45);
});

test('exact history uses equipment+definition for cable, checked rows only, newest dates first and all gyms', () => {
  const { data, movement, media } = scenario();
  const first = movement('e1', '面拉');
  first.sets.push(filled(first, 12, 10));
  const second = movement('e1', '面拉');
  second.sets.push(filled(second, 14, 15), filled(second, 500, 500, false));
  const different = movement('e2', '面拉');
  different.sets.push(filled(different, 999, 99));
  const w1 = build('2026-12-05', [first]);
  w1.gym_id = 'g-deleted';
  w1.gym_name = '先前的馆';
  const w2 = build('2026-12-10', [second, different]);
  const current = build('2026-12-20', [movement('e1', '面拉')]);
  current.actions[0].sets.push(filled(current.actions[0], 100, 100));
  data.workouts.push(w1, current, w2);
  validate(data, media);
  assert.deepEqual([...data.workouts].sort(workoutOrder).map((w) => w.id), [current.id, w2.id, w1.id]);
  assert.deepEqual(workoutHistory(data, current.id, first).map((x) => x.sets.map((s) => s.weight)), [[14], [12]]);
  assert.equal(workoutNotes(data, first), '面拉备注');
  assert.equal(workoutNotes(data, different), '');
});

test('catalog deletion retains historical labels and attached media including a workout-only library', async () => {
  const { data, media, movement } = scenario();
  const e = movement('e0', '正握');
  const body = movement('a2', '俯卧撑');
  e.sets.push(filled(e, 0, 6));
  body.sets.push(filled(body, null, 7));
  data.workouts.push(build('2026-12-01', [e, body]));
  for (const id of ['e0','e1','e2']) remove(data, 'equipment', id);
  remove(data, 'actions', 'a2');
  assert.equal(data.equipment.length, 0);
  assert.equal(data.actions.length, 0);
  assert.equal(workoutNotes(data, e), '');
  assert.deepEqual([...references(data)], ['media/x.png']);
  assert.equal(canImport({ data, media }), false);
  assert.equal(canImport({ data: { ...empty(), workouts: [{ ...data.workouts[0], actions: [body] }] }, media: new Map() }), false);
  assert.equal(canImport({ data: { ...empty(), workouts: [] }, media: new Map() }), true);
  const zip = await pack({ data, media });
  const files = unzipSync(new Uint8Array(await zip.arrayBuffer()));
  const json = (path) => JSON.parse(new TextDecoder().decode(files[path]));
  const fromSchema = json('data/catalog.json');
  for (const name of ['equipment', 'actions', 'gyms', 'gym_equipment'])
    fromSchema[name] = json('data/' + name + '.json');
  assert(new Ajv({ strict: false }).validate(json('schema.json'), fromSchema));
  const restored = await unpack(zip, async () => {});
  assert.deepEqual(restored.data.workouts, data.workouts);
  assert.equal(restored.manifest.counts.workouts, 1);
  assert.equal(restored.data.workouts[0].actions[0].name, 'Test 推胸');
  assert(restored.media.has('media/x.png'));
  await assert.rejects(pack({ data, media, manifest: { kind: 'seed' } }), /训练记录/);
});

test('V4 migration does not fabricate workouts; hierarchical invalid data and duplicates fail closed', () => {
  assert.deepEqual(migrate({ ...empty(), version: 4 }), empty());
  const { data, media, movement } = scenario();
  const a = movement('e0', '正握');
  data.workouts.push(build('2026-12-01', [a]));
  a.sets.push(filled(a, 45, 12));
  validate(data, media);
  for (const damage of [
    (w) => w.actions[0].sets[0].unit = 'stones',
    (w) => w.actions[0].sets.push(w.actions[0].sets[0]),
    (w) => w.actions[0].sets[0].reps = 0,
    (w) => w.actions[0].sets[0].weight = null,
    (w) => w.actions[0].cable_definition_id = 'cable-face-pull',
    (w) => w.date = '2025-02-29',
    (w) => w.running_since = -1,
  ]) {
    const broken = structuredClone(data);
    damage(broken.workouts[0]);
    assert.throws(() => validate(broken, media), /训练记录/);
  }
});
