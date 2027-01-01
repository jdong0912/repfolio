import test from 'node:test';
import assert from 'node:assert/strict';
import Ajv from 'ajv';
import { unzipSync } from 'fflate';
import { pack, unpack } from '../app/archive.js';
import { canImport, empty, references, remove, validate } from '../app/model.js';
import { query } from '../app/query.js';
import {
  workoutAction, replaceWorkoutAction, workoutDisplayImage, workoutDisplayIllustrationKey, workoutHistory, catalogHistory, workoutNotes, workoutNoteFields, saveWorkoutNote, createWorkout, createWorkoutSet, elapsedWorkout,
  toggleWorkoutTimer, validWorkoutDate, workoutOrder, switchDraftSetUnit, workoutSetProgress,
} from '../app/workout-model.js';

function scenario() {
  const data = {
    ...empty(),
    equipment: [
      { id: 'e0', type: 'equipment', default_action_id: 'a0', name: '推胸', brand: 'Test', image: 'media/x.png' },
      { id: 'e1', name: 'Cable Station', type: 'cable' },
      { id: 'e2', name: 'Cable Station', type: 'cable' },
    ],
    actions: [
      { id: 'a0', equipment_id: 'e0', variant: '正握', muscle_tags: ['chest'], notes: '正握备注' },
      { id: 'a1', equipment_id: 'e0', variant: '对握', muscle_tags: ['chest'], notes: '对握备注' },
      { id: 'a2', equipment_id: null, type: 'other', name: '俯卧撑', muscle_tags: ['chest'] },
    ],
    cable_metadata: [{ definition_id: 'cable-face-pull', notes: '面拉备注', image: null }],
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

test('workout progress counts recorded warmup and formal rows, including completed zero and archived sets', () => {
  const emptyProgress = { warmup:{done:0,total:0}, formal:{done:0,total:0} };
  assert.deepEqual(workoutSetProgress({actions:[]}), emptyProgress);
  const w = {actions:[{sets:[]},{sets:[
    {warmup:true,done:true,weight:0,reps:8},
    {warmup:true,done:false,weight:null,reps:null},
    {warmup:false,done:true,weight:0,reps:10}
  ]},{kind:'historical_orphan',sets:[
    {warmup:false,done:true,weight:null,reps:8},
    {warmup:false,done:false,weight:null,reps:null}
  ]}]};
  const before = structuredClone(w);
  assert.deepEqual(workoutSetProgress(w), {warmup:{done:1,total:2},formal:{done:2,total:3}});
  assert.deepEqual(w,before);
  w.actions[1].sets[0].warmup=false;
  w.actions[1].sets[2].done=false;
  assert.deepEqual(workoutSetProgress(w), {warmup:{done:0,total:1},formal:{done:2,total:4}});
});

test('replacement changes only movement identity and snapshot, preserving the exact entry, sets and units', () => {
  const { data, media, movement } = scenario();
  const original = movement('e0', '正握'), sibling = movement('e2', '面拉');
  original.unit = 'lb';
  original.sets = [
    { ...filled(original, 45, 10), warmup: true, extension: { keep: true } },
    { ...filled(original, 25, 8), unit: 'kg' },
    { ...filled(original, null, null, false), unit: 'lb' },
  ];
  original.future = 42;
  const workout = build('2026-12-24', [sibling, original]);
  data.workouts = [workout];
  const before = structuredClone(workout);
  assert.equal(replaceWorkoutAction(workout, original.id, movement('e0', '正握')), false);
  assert.deepEqual(workout, before);
  assert.throws(() => replaceWorkoutAction(workout, original.id, movement('e2', '面拉')), /动作已在本次训练/);
  assert.deepEqual(workout, before);
  const cable = movement('e1', '面拉');
  assert.equal(replaceWorkoutAction(workout, original.id, cable), true);
  assert.deepEqual(workout.actions, [before.actions[0], {
    ...cable, id: original.id, unit: 'lb', sets: before.actions[1].sets, future: 42,
  }]);
  const standalone = movement('a2', '俯卧撑');
  standalone.illustration_key = 'standalone-preview';
  assert(replaceWorkoutAction(workout, original.id, standalone));
  assert.equal(original.illustration_key, 'standalone-preview');
  original.sets[0].weight = null;
  const missingWeight = structuredClone(workout);
  assert.throws(() => replaceWorkoutAction(workout, original.id, movement('e0', '对握')), /填写有效重量/);
  assert.deepEqual(workout, missingWeight);
  original.sets[0].weight = 0;
  assert(replaceWorkoutAction(workout, original.id, movement('e0', '对握')));
  assert.equal(Object.hasOwn(original, 'illustration_key'), false);
  assert.equal(original.sets[0].weight, 0);
  validate(data, media);
});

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

test('copy next set keeps reps and only copies load when the entered and selected units match', () => {
  const { movement } = scenario();
  const a = movement('e0', '正握');
  const initial = createWorkoutSet(a);
  assert.equal(initial.weight, null);
  assert.equal(initial.reps, null);
  assert.equal(initial.unit, 'kg');
  a.sets.push({ ...filled(a, 17.25, 13), warmup: true });
  const same = createWorkoutSet(a);
  assert.equal(same.weight, 17.25);
  assert.equal(same.unit, 'kg');
  assert.equal(same.reps, 13);
  assert.equal(same.done, false);
  assert.equal(same.warmup, false);
  assert.notEqual(same.id, a.sets[0].id);

  a.unit = 'lb';
  const different = createWorkoutSet(a);
  assert.equal(different.weight, null);
  assert.equal(different.unit, 'lb');
  assert.equal(different.reps, 13);
  assert.equal(a.sets[0].unit, 'kg');
  assert.equal(a.sets[0].weight, 17.25);

  // The manual change clears only the explicitly changed draft weight.
  switchDraftSetUnit(same, a.unit);
  assert.equal(same.weight, null);
  assert.equal(same.unit, 'lb');
  assert.equal(same.reps, 13);
  switchDraftSetUnit(a.sets[0], a.unit);
  assert.equal(a.sets[0].unit, 'kg');
  assert.equal(a.sets[0].weight, 17.25);

  a.sets.push(different);
  assert.equal(createWorkoutSet(a).weight, null);
  a.sets.push({ ...different, weight: 0 });
  assert.equal(createWorkoutSet(a).weight, 0);
  a.unit = 'kg';
  const mixedZero = createWorkoutSet(a);
  assert.equal(mixedZero.unit, 'kg');
  assert.equal(mixedZero.weight, null);
  assert.equal(mixedZero.reps, 13);
  assert.equal(a.sets.at(-1).weight, 0);
  assert.equal(a.sets.at(-1).unit, 'lb');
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
  assert.equal(workoutNotes(data, different), '面拉备注');
});

test('workout history filters by edited date, then same-day creation, with no future records', () => {
  const { data, movement } = scenario();
  const currentAction = movement('e1', '面拉');
  const current = build('2026-02-02', [currentAction]);
  currentAction.sets.push(filled(currentAction, 99, 5));
  function record(date, time, load, id = 'e1') {
    const entry = movement(id, '面拉');
    entry.sets.push(filled(entry, load, 6));
    return { ...build(date, [entry]), created_at: current.created_at + time };
  }
  const sameDayEarlier = record(current.date, -1, 11);
  const sameMillisecondEarlier = record(current.date, 0, 12);
  const sameMillisecondLater = record(current.date, 0, 13);
  const sameDayLater = record(current.date, 1, 14);
  const futureDate = record('2026-02-03', -1, 15);
  const lateBackfill = record('2026-02-01', 5000, 16);
  const otherStation = record('2026-01-31', -25, 17, 'e2');
  data.workouts.push(sameDayEarlier, sameMillisecondEarlier, current, sameMillisecondLater,
    sameDayLater, futureDate, lateBackfill, otherStation);
  assert.deepEqual(workoutHistory(data, current.id, currentAction)
    .map(({ sets }) => sets[0].weight), [12, 11, 16]);
  current.date = '2026-01-30';
  assert.deepEqual(workoutHistory(data, current.id, currentAction), []);
});

test('catalog deletion retains historical labels and attached media including a workout-only library', async () => {
  const { data, media, movement } = scenario();
  const e = movement('e0', '正握');
  data.actions.find(a => a.id === 'a2').illustration_key = 'box-jump';
  const body = movement('a2', '俯卧撑');
  // The archived illustration survives catalog deletion and backup.
  assert.equal(body.illustration_key, 'box-jump');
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
  assert.equal(workoutDisplayIllustrationKey(restored.data, restored.data.workouts[0].actions[1]), 'box-jump');
  assert(restored.media.has('media/x.png'));
  assert.deepEqual(Object.keys(files).filter(path => path.startsWith('media/')), ['media/x.png']);
  await assert.rejects(pack({ data, media, manifest: { kind: 'seed' } }), /训练记录/);
});

test('hierarchical invalid data and duplicates fail closed', () => {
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

test('history-only entries retain provenance and sets without catalog linkage', async () => {
  const { data, media, movement } = scenario();
  const real = movement('e0', '正握');
  real.sets.push(filled(real, 45, 10));
  const orphan = {
    kind: 'historical_orphan', id: 'old-curl', name: '器械弯举', source_label: '弯举（旧器械）',
    sets: [
      { id: 's1', weight: 25, reps: 12, unit: 'lb', warmup: true, done: true },
      { id: 's2', weight: null, reps: 10, unit: 'kg', warmup: false, done: true },
    ],
  };
  const current = movement('e0', '正握');
  data.workouts.push(build('2026-12-01', [real, orphan]), build('2026-12-02', [current]));
  validate(data, media);
  assert.equal(workoutNotes(data, orphan), '');
  assert.deepEqual(workoutHistory(data, data.workouts[1].id, orphan), []);
  assert.deepEqual(workoutHistory(data, data.workouts[1].id, current).map(({sets}) => sets), [real.sets]);
  assert(!query(data).some(row => row.label.includes(orphan.name)));
  assert.deepEqual([...references(data)], ['media/x.png']);
  const zip = await pack({ data, media });
  const files = unzipSync(new Uint8Array(await zip.arrayBuffer()));
  const json = (path) => JSON.parse(new TextDecoder().decode(files[path]));
  const checkSchema = new Ajv({ strict: false }).compile(json('schema.json'));
  assert(checkSchema(data));
  const restored = await unpack(zip, async () => {});
  assert.deepEqual(restored.data.workouts, data.workouts);
  await assert.rejects(pack({ data, media, manifest: { kind: 'seed' } }), /训练记录/);
  for (const extra of [
    { action_id: 'a0' }, { equipment_id: null }, { cable_definition_id: 'cable-face-pull' },
    { image: 'media/x.png' }, { kind: 'future' }, { source_label: '   ' },
  ]) {
    const invalid = structuredClone(data);
    Object.assign(invalid.workouts[0].actions[1], extra);
    assert.throws(() => validate(invalid, media), /训练记录/);
    assert.equal(checkSchema(invalid), false);
  }
});

test('catalog history includes latest completed sets without a fake current session, never by title', () => {
  const { data, movement } = scenario();
  const a = movement('e1', '面拉'), b = movement('e2', '面拉'), fixed = movement('e0','正握');
  a.sets.push(filled(a,12.5,9), filled(a,77,8,false)); b.sets.push(filled(b,40,5));
  fixed.sets.push(filled(fixed,55,8));
  const first = build('2026-10-01', [a,b,fixed]), latest = build('2026-12-01',[a]);
  const orphan = { kind:'historical_orphan', name:'面拉', id:'orphan', sets:[filled(a,99,5)] };
  first.actions.push(orphan);
  data.workouts = [first, latest];
  assert.deepEqual(catalogHistory(data,a).map(e=>[e.workout.id,e.sets.map(s=>s.weight)]),
    [[latest.id,[12.5]],[first.id,[12.5]]]);
  assert.deepEqual(catalogHistory(data,b).map(e=>e.sets[0].weight),[40]);
  assert.deepEqual(catalogHistory(data,orphan),[]);
  assert.deepEqual(workoutHistory(data,latest.id,a).map(e=>e.workout.id),[first.id]);
  assert.deepEqual(data.workouts.map(w=>w.id),[first.id,latest.id]);
});


test('new equipment snapshots use station images; legacy variant images are display-only replaced when known', () => {
  const { data, movement } = scenario();
  data.actions[0].image = 'media/use.png';
  data.cable_metadata[0].image = 'media/rope-use.png';
  data.actions[2].image = 'media/standalone.png';
  const machine = movement('e0','正握'), station = movement('e1','面拉');
  const standalone = movement('a2','俯卧撑');
  assert.equal(machine.image,'media/x.png');
  assert.equal(station.image,null);
  assert.equal(standalone.image,'media/standalone.png');
  machine.image='media/use.png';
  station.image='media/rope-use.png';
  assert.equal(workoutDisplayImage(data,machine),'media/x.png');
  assert.equal(workoutDisplayImage(data,station),null);
  assert.equal(workoutDisplayImage(data,standalone),'media/standalone.png');
  assert.equal(workoutDisplayImage(data,{ ...machine, image:'media/unidentified.png' }),'media/unidentified.png');
  assert.equal(workoutDisplayImage(data,{ ...machine, action_id:'unrelated' }),'media/use.png');
  assert.equal(machine.image,'media/use.png');
  assert.equal(station.image,'media/rope-use.png');
});

test('quick notes write only to live stable owners, never a detached or similarly named use', () => {
  const {data, movement} = scenario();
  const machine = movement('e0','正握'), other = movement('e0','对握'), standalone = movement('a2','俯卧撑');
  const shared = 'cable-face-pull', station = {equipment_id:'e1',cable_definition_id:shared};
  const generic = {...station,equipment_id:'equipment-cable-station-unbranded'};
  saveWorkoutNote(data,machine,'use','正握备注','座位 3');
  assert.equal(workoutNotes(data,other),'对握备注');
  assert.throws(()=>saveWorkoutNote(data,machine,'use','正握备注','覆盖'),/已更新/);
  saveWorkoutNote(data,standalone,'use','','呼吸提示');
  assert.equal(workoutNotes(data,standalone),'呼吸提示');
  saveWorkoutNote(data,station,'station','','高度 4');
  saveWorkoutNote(data,generic,'shared','面拉备注','通用');
  assert.deepEqual(workoutNoteFields(data,{...station,equipment_id:'e2'}).map(x=>x.value),['','通用']);
  assert.deepEqual(workoutNoteFields(data,generic).map(x=>x.key),['shared']);
  assert.throws(()=>saveWorkoutNote(data,generic,'station','','假设'),/不存在/);
  assert.deepEqual(workoutNoteFields(data,{kind:'historical_orphan'}),[]);
  assert.throws(()=>saveWorkoutNote(data,{...machine,equipment_id:'e2'},'use','','错配'),/不存在/);
  data.actions.find(a=>a.id==='a0').archived=true;
  assert.deepEqual(workoutNoteFields(data,machine).map(x=>[x.value,x.editable]),[['座位 3',false]]);
  assert.throws(()=>saveWorkoutNote(data,machine,'use','座位 3','覆盖'),/不存在/);
  data.equipment=data.equipment.filter(e=>e.id!=='e1');
  const before=structuredClone(data);
  assert.deepEqual(workoutNoteFields(data,station).map(x=>[x.value,x.editable]),[['高度 4',false],['通用',false]]);
  for (const key of ['station','shared']) assert.throws(()=>saveWorkoutNote(data,station,key,'','误建'),/不存在/);
  assert.deepEqual(data,before);
});


test('standalone workout illustrations are optional immutable snapshots; legacy fallback resolves exact live IDs only', () => {
  const { data, movement } = scenario();
  const action = data.actions.find(a => a.id === 'a2');
  action.illustration_key = 'box-jump';
  action.image = 'media/standalone.png';
  const recorded = workoutAction(query(data).find(row => row.directAction), action);
  const legacy = { ...recorded };
  delete legacy.illustration_key;
  const before = structuredClone(legacy);
  assert.equal(recorded.illustration_key, 'box-jump');
  assert.equal(recorded.image, action.image);
  assert.equal(workoutDisplayIllustrationKey(data, legacy), 'box-jump');
  action.illustration_key = 'weighted-lunge';
  action.image = 'media/other.png';
  assert.equal(workoutDisplayImage(data, legacy), 'media/standalone.png');
  assert.equal(workoutDisplayImage(data, recorded), 'media/standalone.png');
  assert.equal(workoutDisplayIllustrationKey(data, recorded), 'box-jump');
  assert.equal(workoutDisplayIllustrationKey(data, legacy), 'weighted-lunge');
  assert.deepEqual(legacy, before);
  const explicitDefault = { ...recorded, illustration_key: null };
  assert.equal(workoutDisplayIllustrationKey(data, explicitDefault), null);
  assert.equal(workoutDisplayIllustrationKey(data, { ...recorded, illustration_key: 'future-key' }), 'future-key');
  assert.equal(workoutDisplayIllustrationKey(data, { ...legacy, action_id: 'missing' }), null);
  assert.equal(workoutDisplayIllustrationKey(data, { ...legacy, type: 'dumbbell' }), null);
  assert.equal(workoutDisplayIllustrationKey(data, { ...legacy, kind: 'historical_orphan' }), null);
  action.archived = true;
  assert.equal(workoutDisplayIllustrationKey(data, legacy), null);
  assert.equal(workoutDisplayIllustrationKey(data, recorded), 'box-jump');
  action.archived = false;
  delete action.illustration_key;
  const noArt = workoutAction(query(data).find(row => row.directAction), action);
  assert.equal(noArt.illustration_key, null);
  assert.equal(workoutDisplayIllustrationKey(data, noArt), null);
  // Non-standalone entries never read bindings, including unexpected fields
  // originating in a newer app/export.
  const machine = { ...movement('e0','正握'), illustration_key: 'box-jump' };
  const cable = { ...movement('e1','面拉'), illustration_key: 'box-jump' };
  assert.equal(workoutDisplayIllustrationKey(data,machine), null);
  assert.equal(workoutDisplayIllustrationKey(data,cable), null);
});
