import assert from 'node:assert/strict';
import { test } from 'node:test';
import Ajv from 'ajv';
import { pack, unpack } from '../app/archive.js';
import { migrate, validate, version } from '../app/model.js';
import { query } from '../app/query.js';
import { schema } from '../app/schema.js';
import { freeWeightFixture } from './free-weight-fixture.js';
import { createWorkout, createWorkoutSet, workoutAction } from '../app/workout-model.js';

const ids = (rows) => rows.map(({ equipment, actions }) => equipment?.id ?? actions[0].id);

test('free weights form one ordered group after ordinary results without inventing classification or links', () => {
  const { data } = freeWeightFixture();
  const result = query(data);
  assert.deepEqual(ids(result), ['e0', 'e1', 'fw-db', 'fw-bar', 'fw-ez', 'fw-land',
    'solo-push', 'equipment-back-extension-bench']);
  assert.deepEqual(ids(result.filter((r) => r.groupStart)), ['fw-db', 'solo-push']);
  assert.equal(result.find((r) => r.equipment?.id === 'e1').boundary, true);
  assert(result.filter((r) => r.freeWeight).every((r) => !r.boundary));
  assert.deepEqual(ids(query(data, { text: '自由重量' })), ['fw-db', 'fw-bar', 'fw-ez', 'fw-land']);
  assert.deepEqual(ids(query(data, { text: '哑铃' })), ['e0', 'fw-db']);
  assert.deepEqual(ids(query(data, { text: 'ez杆' })), ['fw-ez']);
  assert.deepEqual(ids(query(data, { text: '杠铃' })), ['fw-bar']);
  assert.deepEqual(ids(query(data, { text: '地雷杆' })), ['fw-land']);
  assert.deepEqual(ids(query(data, { text: '自由重量', brand: '自由重量' })), []);
  assert.deepEqual(ids(query(data, { text: '自由重量', gym: 'g' })), ['fw-db', 'fw-ez']);
  assert.deepEqual(ids(query(data, { text: '自由重量', part: 'chest', gym: 'g', brand: 'B' })), []);
  const one = query(data, { text: '自由重量', part: 'triceps', gym: 'g', brand: 'A' });
  assert.deepEqual(ids(one), ['fw-db']);
  assert.deepEqual(ids(one.filter((r) => r.groupStart)), ['fw-db']);
  assert.deepEqual(one[0].actions.map((a) => a.id), ['fw-db-ext']);
  assert.deepEqual(query(data, { text: '停用示例' }), []);
  assert.deepEqual(ids(query(data, { text: '肘伸展', part: 'chest' })), []);
  assert.deepEqual(ids(query(data, { text: '肘伸展', part: 'triceps' })), ['fw-db']);
});

test('bodyweight groups standalone actions and the stable bench identity without changing links', () => {
  const { data } = freeWeightFixture();
  const bench = 'equipment-back-extension-bench';
  const ordinary = query(data).find((r) => r.equipment?.id === 'e1');
  const pending = workoutAction(ordinary, ordinary.actions[0]);
  pending.sets.push(createWorkoutSet(pending));
  data.workouts = [{ ...createWorkout(), actions: [pending] }];
  assert.equal(pending.sets[0].weight, null);
  const before = structuredClone(data);
  assert.deepEqual(ids(query(data, { text: '其他动作' })), ['solo-push', bench]);
  assert.deepEqual(ids(query(data, { text: '俯卧撑' })), ['solo-push']);
  assert.deepEqual(ids(query(data, { text: '山羊挺身' })), ['e1', bench]);
  assert.equal(query(data).find((r) => r.equipment?.id === 'e1').group, null,
    'an unapproved similar name and a null recorded weight do not make a device bodyweight');
  assert.deepEqual(ids(query(data, { text: '其他动作', part: 'chest' })), ['solo-push']);
  assert.deepEqual(ids(query(data, { text: '其他动作', part: 'chest', gym: 'g' })), []);
  assert.deepEqual(ids(query(data, { text: '其他动作', part: 'back', gym: 'g', brand: 'A' })), [bench]);
  assert.deepEqual(ids(query(data, { text: '其他动作', brand: 'B' })), []);
  assert.deepEqual(ids(query(data, { text: '其他动作', gym: 'g' })), [bench]);
  assert.deepEqual(data, before);
  const legacy = migrate({ ...before, version: 4 });
  assert.deepEqual(ids(query(legacy, { text: '其他动作' })), ['solo-push', bench]);
});

test('optional equipment classification survives ZIP round trip and old catalogs stay unclassified by default', async () => {
  const source = freeWeightFixture();
  validate(source.data, source.media);
  const ajv = new Ajv({ strict: false });
  const conforms = ajv.compile(schema);
  assert.equal(conforms(source.data), true, JSON.stringify(conforms.errors));
  const restored = await unpack(await pack(source), async () => {});
  assert.deepEqual(restored.data, source.data);
  assert.deepEqual([...restored.media.keys()], [...source.media.keys()]);
  for (const historicalVersion of [4, 5]) {
    const legacy = structuredClone(source.data);
    legacy.version = historicalVersion;
    for (const e of legacy.equipment) delete e.free_weight;
    const next = migrate(legacy);
    assert.equal(next.version, version);
    validate(next, source.media);
    assert.deepEqual(next.equipment, legacy.equipment);
    assert.deepEqual(next.actions, legacy.actions);
    assert.deepEqual(next.gym_equipment, legacy.gym_equipment);
    assert.deepEqual(query(next, { text: '自由重量' }), []);
  }
  for (const bad of ['kettlebell', null, true, '__proto__']) {
    const invalid = structuredClone(source.data);
    invalid.equipment.find((e) => e.id === 'fw-db').free_weight = bad;
    assert.throws(() => validate(invalid, source.media), /自由重量归类无效/);
    assert.equal(conforms(invalid), false);
  }
  const conflicting = structuredClone(source.data);
  conflicting.equipment.find((e) => e.id === 'fw-db').cable_station = true;
  assert.throws(() => validate(conflicting, source.media), /自由重量归类无效/);
  assert.equal(conforms(conflicting), false);
});
