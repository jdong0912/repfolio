import test from 'node:test';
import assert from 'node:assert/strict';
import Ajv from 'ajv';
import { catalogTypes, validate } from '../app/model.js';
import { schema } from '../app/schema.js';
import { pack, unpack } from '../app/archive.js';
import { query } from '../app/query.js';
import { freeWeightFixture } from './free-weight-fixture.js';

test('the six fixed types are exhaustive and compound with existing filters', () => {
  const { data, media } = freeWeightFixture();
  validate(data, media);
  assert.deepEqual(Object.values(catalogTypes), ['哑铃', '杠铃', '史密斯', '绳索', '器械', '其他']);
  assert.deepEqual(query(data, { type: 'dumbbell', text: '卧推', part: 'chest' }).map((r) => r.label), ['哑铃双臂卧推']);
  for (const filters of [{ brand: 'A' }, { gym: 'g' }, { part: 'back' }]) {
    assert.deepEqual(query(data, { ...filters, type: 'dumbbell' }), []);
  }
  assert(query(data, { type: 'barbell' }).every((r) => r.directAction && !r.equipment && r.actions.length === 1));
  assert.deepEqual(query(data, { type: 'cable', brand: 'Atlantis', text: '面拉' }).map((r) => r.equipment.id), ['cs']);
  assert.equal(query(data, { type: 'equipment' }).length, 2);
  assert.equal(query(data, { type: 'other' }).length, 3);
});

test('v8 archive and runtime reject invalid equipment/action type combinations', async () => {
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

