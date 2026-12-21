import test from 'node:test';
import assert from 'node:assert/strict';
import Ajv from 'ajv';
import { catalogTypes, validate, version } from '../app/model.js';
import { upgradeLocalCatalog } from '../app/catalog-upgrade.js';
import { schema } from '../app/schema.js';
import { pack, unpack } from '../app/archive.js';
import { query } from '../app/query.js';
import { freeWeightFixture } from './free-weight-fixture.js';

test('the six fixed types are exhaustive and compound with existing filters', () => {
  const { data, media } = freeWeightFixture();
  validate(data, media);
  assert.deepEqual(Object.values(catalogTypes), ['哑铃', '杠铃', '史密斯', 'Cable', '器械', '其他']);
  assert.deepEqual(query(data, { type: 'dumbbell', text: '卧推', part: 'chest' }).map((r) => r.label), ['哑铃双臂卧推']);
  for (const filters of [{ brand: 'A' }, { gym: 'g' }, { part: 'back' }]) {
    assert.deepEqual(query(data, { ...filters, type: 'dumbbell' }), []);
  }
  assert(query(data, { type: 'barbell' }).every((r) => r.directAction && !r.equipment && r.actions.length === 1));
  assert.deepEqual(query(data, { type: 'cable', brand: 'Atlantis', text: '面拉' }).map((r) => r.equipment.id), ['cs']);
  assert.equal(query(data, { type: 'equipment' }).length, 2);
  assert.equal(query(data, { type: 'other' }).length, 3);
});

test('v7 archive and runtime reject invalid equipment/action type combinations', async () => {
  const source = freeWeightFixture();
  const contract = new Ajv().compile(schema);
  assert.equal(contract(source.data), true, JSON.stringify(contract.errors));
  assert.deepEqual((await unpack(await pack(source), async () => {})).data, source.data);
  for (const edit of [
    (d) => d.equipment[0].type = 'dumbbell',
    (d) => d.equipment[0].free_weight = 'barbell',
    (d) => d.equipment[0].cable_station = true,
    (d) => d.actions[0].type = 'equipment',
    (d) => d.actions.find((a) => a.id === 'fw-db').type = 'cable',
    (d) => delete d.actions.find((a) => a.id === 'fw-db').type,
    (d) => d.actions.find((a) => a.id === 'fw-db').variant = '正握',
    (d) => d.actions.find((a) => a.id === 'fw-db').archived = false,
  ]) {
    const { data, media } = freeWeightFixture();
    edit(data);
    assert.equal(contract(data), false);
    assert.throws(() => validate(data, media));
  }
});

test('local upgrade keeps stable targets, snapshots, notes and sets while replacing old fields', () => {
  const source = freeWeightFixture();
  const raw = structuredClone(source.data);
  raw.version = 6;
  raw.equipment = [{ id: 'db', name: '哑铃', free_weight: 'dumbbell', image: 'media/sample.png' },
    { id: 'cs', name: 'Cable Station', cable_station: true }];
  raw.actions = [{ id: 'a', equipment_id: 'db', variant: '卧推', notes: '旧备注', muscle_tags: ['chest'] }];
  raw.gym_equipment = [];
  raw.workouts = [{ id: 'w', name: '练习', date: '2026-12-20', created_at: 10, elapsed_ms: 0,
    running_since: null, gym_id: null, gym_name: '', actions: [{ id: 'entry', equipment_id: 'db', action_id: 'a',
      cable_definition_id: null, name: '哑铃', use: '卧推', image: 'media/sample.png', unit: 'kg',
      sets: [{ id: 'set', weight: 11, reps: 12, unit: 'kg', warmup: false, done: true }],
    }] }];
  const { data, media } = upgradeLocalCatalog(raw, source.media);
  validate(data, media);
  assert.equal(raw.version, 6);
  assert.equal(data.version, version);
  assert.deepEqual(data.equipment, [{ id: 'cs', name: 'Cable Station', type: 'cable' }]);
  assert.deepEqual(data.actions[0], { id: 'a', equipment_id: null, name: '哑铃卧推', notes: '旧备注',
    type: 'dumbbell', muscle_tags: ['chest'] });
  assert.deepEqual(data.workouts[0].actions[0], { ...raw.workouts[0].actions[0], equipment_id: null });
  assert.equal(media.size, 1, 'history photo snapshot survives');
  assert.equal(upgradeLocalCatalog(data, media).data, data);
});
