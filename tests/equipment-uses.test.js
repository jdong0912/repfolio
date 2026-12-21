import test from 'node:test';
import assert from 'node:assert/strict';
import { empty, equipmentUses, pinDefaultUse, remove, validate } from '../app/model.js';
import { query } from '../app/query.js';
import { pack, unpack } from '../app/archive.js';

const alternate = { id: 'alternate', equipment_id: 'equipment', variant: '反向飞鸟', muscle_tags: ['back'], notes: '历史备注' };
const primary = { id: 'primary', equipment_id: 'equipment', variant: null, muscle_tags: ['chest'] };
const make = () => {
  const data = empty();
  data.equipment.push({ id: 'equipment', name: '训练器械', type: 'equipment', default_action_id: 'primary' });
  data.actions.push({ ...alternate }, { ...primary });
  return data;
};

test('explicit default keeps its stable action ID through editing and archiving', async () => {
  const data = make();
  const eq = data.equipment[0];
  const media = new Map();
  validate(data, media);
  assert.deepEqual(equipmentUses(data, eq).map((a) => a.id), ['primary', 'alternate']);
  const legacy = await unpack(await pack({ data, media }));
  assert.deepEqual(legacy.data, data);
  assert.equal(pinDefaultUse(data, eq.id), primary.id);
  data.actions[1].variant = '夹胸';
  assert.equal(equipmentUses(data, eq)[0].id, primary.id);
  assert.throws(() => remove(data, 'actions', primary.id), /不能删除默认用法/);
  remove(data, 'actions', alternate.id);
  assert.deepEqual(equipmentUses(data, eq).map((a) => a.id), [primary.id]);
  assert.equal(query(data, { text: '反向飞鸟' }).length, 0);
  assert.equal(data.actions[0].archived, true);
  assert.equal(data.actions[0].notes, alternate.notes);
  const roundtrip = await unpack(await pack({ data, media }));
  assert.deepEqual(roundtrip.data, data);
  data.actions.push({ ...alternate, id: 'replacement' });
  validate(data, media);
  assert.equal(equipmentUses(data, eq)[0].id, primary.id);
  assert.equal(query(data, { text: '反向飞鸟' })[0].actions[0].id, 'replacement');
});

test('reject dangling, retired and foreign defaults and missing defaults', () => {
  const data = make();
  const eq = data.equipment[0];
  for (const id of [null, 'absent', 42]) {
    eq.default_action_id = id;
    assert.throws(() => validate(data, new Map()), /器械必须有有效的默认用法/);
  }
  eq.default_action_id = alternate.id;
  data.actions[0].archived = true;
  assert.throws(() => validate(data, new Map()), /器械必须有有效的默认用法/);
  data.actions[0].archived = false;
  data.equipment.push({ id: 'other', name: '另一台', type: 'equipment', default_action_id: 'other-default' });
  data.actions.push({ id: 'other-default', equipment_id: 'other', muscle_tags: ['back'] });
  eq.default_action_id = 'other-default';
  assert.throws(() => validate(data, new Map()), /器械必须有有效的默认用法/);
  delete eq.default_action_id;
  data.actions[1].variant = '正握';
  assert.equal(equipmentUses(data, eq)[0].id, alternate.id);
  assert.throws(() => validate(data, new Map()), /器械必须有有效的默认用法/);
});
