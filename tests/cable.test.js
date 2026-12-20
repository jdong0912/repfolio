import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import Ajv from 'ajv';
import { unzipSync } from 'fflate';
import { pack, unpack } from '../app/archive.js';
import { cableBuiltins, cableDirectory, cableUses } from '../app/cable-catalog.js';
import { addCableDefinition, canImport, empty, remove, setCableNote, validate, version } from '../app/model.js';
import { query } from '../app/query.js';

const gym = { id: 'gym', name: '测试馆' };
const fixture = () => ({
  data: {
    ...empty(), gyms: [gym], equipment: [
      { id: 'a', name: 'Cable Station', brand: 'X', cable_station: true },
      { id: 'b', name: 'Cable Station', cable_station: true },
    ], gym_equipment: [{ gym_id: 'gym', equipment_id: 'a' }],
  }, media: new Map(),
});
const frozen = async (kind) => new Blob([Buffer.from(await readFile(
  new URL('historical/production-bce4fe6-' + kind + '.zip.b64', import.meta.url), 'utf8'), 'base64')]);

test('built-ins are app-only, exact and do not block empty initialization', () => {
  const data = empty();
  assert.deepEqual(cableBuiltins.map(({ name }) => name), [
    '正握宽距高位下拉', '反手窄距高位下拉', '对握窄距高位下拉', '对握宽距高位下拉',
    '窄距对握坐姿划船', '宽距对握坐姿划船', '窄距正握坐姿划船', '宽距正握坐姿划船', '单臂坐姿划船',
    '侧平举', '后束飞鸟', '面拉', '夹胸·中', '夹胸·上', '夹胸·下',
  ]);
  assert.deepEqual([...new Set(cableBuiltins.map(({ group }) => group))], ['高位下拉', '坐姿划船', '肩部', '胸部']);
  assert.equal(cableDirectory(data).length, 15);
  assert.equal(canImport({ data, media: new Map() }), true);
  assert.equal(canImport({ data: { ...data, cable_definitions: [], cable_notes: [] }, media: new Map() }), true);
  addCableDefinition(data, { id: 'custom', name: '新用法', part: 'shoulders' });
  assert.equal(canImport({ data, media: new Map() }), false);
  assert.throws(() => addCableDefinition(data, { id: 'custom2', name: ' 面拉 ', part: 'shoulders' }), /同名/);
  assert.throws(() => addCableDefinition(data, { id: 'custom2', name: '新用法', part: 'shoulders' }), /同名/);
});

test('query projects a shared directory without materializing actions, defaults or shared device notes', () => {
  const { data, media } = fixture();
  validate(data, media);
  addCableDefinition(data, { id: 'custom', name: '离线新用法', part: 'shoulders' });
  setCableNote(data, 'a', 'cable-face-pull', 'A 私有备注');
  assert.equal(data.actions.length, 0);
  assert.equal(Object.hasOwn(data.equipment[0], 'default_action_id'), false);
  const a = cableUses(data, data.equipment[0]).find((use) => use.cable_definition_id === 'cable-face-pull');
  const b = cableUses(data, data.equipment[1]).find((use) => use.cable_definition_id === 'cable-face-pull');
  assert.equal(a.notes, 'A 私有备注');
  assert.equal(b.notes, '');
  assert.notEqual(a.id, b.id);
  assert.equal(a.id, cableUses(data, { ...data.equipment[0], name: '改名' }).find((u) => u.variant === '面拉').id);
  assert.equal(cableUses(data, data.equipment[0]).length, 16);
  assert.equal(cableUses(data, data.equipment[1]).length, 16);
  assert.deepEqual(query(data, { part: 'shoulders', text: '离线新用法' }).map((r) => [r.equipment.id, r.actions.length]),
    [['a', 1], ['b', 1]]);
  assert.deepEqual(query(data, { part: 'back', text: '面拉' }), []);
  assert.deepEqual(query(data, { gym: 'gym', brand: 'X', part: 'shoulders' }).map((r) => r.equipment.id), ['a']);

  const broken = structuredClone(data);
  broken.cable_notes.push({ ...broken.cable_notes[0] });
  assert.throws(() => validate(broken, media), /重复/);
  broken.cable_notes.pop();
  broken.cable_notes[0].definition_id = 'absent';
  assert.throws(() => validate(broken, media), /关联无效/);
  assert.throws(() => setCableNote(data, 'unknown', 'cable-face-pull', '无效'), /关联无效/);
  setCableNote(data, 'b', 'custom', 'B 私有备注');
  remove(data, 'equipment', 'a');
  validate(data, media);
  assert.deepEqual(data.cable_notes, [{ equipment_id: 'b', definition_id: 'custom', notes: 'B 私有备注' }]);
  assert.equal(cableDirectory(data).length, 16);
  assert.deepEqual(data.gym_equipment, []);
});

test('exact V3 backup and starter restore with no inferred type, and the current full backup round trips', async () => {
  const expected = JSON.parse(await readFile(new URL('historical/production-bce4fe6.expected.json', import.meta.url), 'utf8'));
  for (const kind of ['backup', 'seed']) {
    const restored = await unpack(await frozen(kind), async () => {});
    assert.equal(restored.manifest.dataVersion, 3);
    assert.deepEqual(restored.data, { ...expected, version });
    assert.equal(restored.media.size, 1);
    assert.equal(query(restored.data, { text: '面拉' }).length, 0);
    assert.equal(restored.data.equipment[0].name, 'Cable Station');
    assert.equal(Object.hasOwn(restored.data.equipment[0], 'cable_station'), false);
  }
  const source = fixture();
  addCableDefinition(source.data, { id: 'custom', name: '新目录用法', part: 'back' });
  setCableNote(source.data, 'a', 'custom', '该台备注');
  setCableNote(source.data, 'b', 'cable-face-pull', '另一台备注');
  const blob = await pack(source);
  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
  const json = (path) => JSON.parse(new TextDecoder().decode(files[path]));
  const manifest = json('manifest.json');
  assert.equal(manifest.counts.cable_definitions, 1);
  assert.equal(manifest.counts.cable_notes, 2);
  assert.deepEqual(json('data/actions.json'), []);
  assert.equal(Object.keys(files).length, 8);
  assert.equal(json('data/catalog.json').cable_definitions.length, 1);
  assert.equal(new Ajv().validate(json('schema.json'), source.data), true);
  assert.deepEqual((await unpack(blob, async () => {})).data, source.data);
  await assert.rejects(pack({ ...source, manifest: { kind: 'seed' } }), /初始资源包/);
});
