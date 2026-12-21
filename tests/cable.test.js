import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import Ajv from 'ajv';
import { unzipSync } from 'fflate';
import { pack, unpack } from '../app/archive.js';
import { cableBuiltins, cableDirectory, cableUses, catalogEquipment, genericCableStation } from '../app/cable-catalog.js';
import { addCableDefinition, canImport, empty, remove, setCableMetadata, validate, version } from '../app/model.js';
import { schema } from '../app/schema.js';
import { query } from '../app/query.js';

const gym = { id: 'gym', name: '测试馆' };
const fixture = () => ({
  data: {
    ...empty(), gyms: [gym], equipment: [
      { id: 'a', name: 'Cable Station', brand: 'X', type: 'cable' },
      { id: 'b', name: 'Cable Station', type: 'cable' },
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
  assert.deepEqual(catalogEquipment(data), [genericCableStation]);
  assert.equal(genericCableStation.name, 'Generic Cable Station');
  assert.equal(data.equipment.length, 0);
  const mockedStoredGeneric = { ...data, equipment: [genericCableStation] };
  assert.throws(() => validate(mockedStoredGeneric, new Map()), /内置/);
  assert.equal(new Ajv().validate(schema, mockedStoredGeneric), false);
  assert.equal(canImport({ data, media: new Map() }), true);
  assert.equal(canImport({ data: { ...data, cable_definitions: [], cable_metadata: [] }, media: new Map() }), true);
  addCableDefinition(data, { id: 'custom', name: '新用法', part: 'shoulders' });
  assert.equal(canImport({ data, media: new Map() }), false);
  assert.throws(() => addCableDefinition(data, { id: 'custom2', name: ' 面拉 ', part: 'shoulders' }), /同名/);
  assert.throws(() => addCableDefinition(data, { id: 'custom2', name: '新用法', part: 'shoulders' }), /同名/);
});

test('query projects a shared directory without materializing actions; notes and pictures are global per definition', () => {
  const { data, media } = fixture();
  validate(data, media);
  addCableDefinition(data, { id: 'custom', name: '离线新用法', part: 'shoulders' });
  const image = 'media/cable-image.png';
  media.set(image, new Blob(['test'], { type: 'image/png' }));
  setCableMetadata(data, 'cable-face-pull', { notes: '共享备注', image });
  assert.equal(data.actions.length, 0);
  assert.equal(Object.hasOwn(data.equipment[0], 'default_action_id'), false);
  const a = cableUses(data, data.equipment[0]).find((use) => use.cable_definition_id === 'cable-face-pull');
  const b = cableUses(data, data.equipment[1]).find((use) => use.cable_definition_id === 'cable-face-pull');
  const generic = cableUses(data, genericCableStation).find((use) => use.cable_definition_id === 'cable-face-pull');
  for (const use of [a, b, generic]) {
    assert.equal(use.notes, '共享备注');
    assert.equal(use.image, image);
  }
  assert.equal(new Set([a.id, b.id, generic.id]).size, 3);
  assert.notEqual(a.id, b.id);
  assert.equal(a.id, cableUses(data, { ...data.equipment[0], name: '改名' }).find((u) => u.variant === '面拉').id);
  assert.equal(cableUses(data, data.equipment[0]).length, 16);
  assert.equal(cableUses(data, data.equipment[1]).length, 16);
  assert.deepEqual(query(data, { part: 'shoulders', text: '离线新用法' }).map((r) => [r.equipment.id, r.actions.length]),
    [['a', 1], ['b', 1], [genericCableStation.id, 1]]);
  assert.deepEqual(query(data, { part: 'back', text: '面拉' }), []);
  assert.deepEqual(query(data, { gym: 'gym', brand: 'X', part: 'shoulders' }).map((r) => r.equipment.id), ['a']);

  const broken = structuredClone(data);
  broken.cable_metadata.push({ ...broken.cable_metadata[0] });
  assert.throws(() => validate(broken, media), /重复/);
  broken.cable_metadata.pop();
  broken.cable_metadata[0].definition_id = 'absent';
  assert.throws(() => validate(broken, media), /关联无效/);
  assert.throws(() => setCableMetadata(data, 'unknown', { notes: '无效' }), /关联无效/);
  setCableMetadata(data, 'custom', { notes: '自定义用法备注' });
  remove(data, 'equipment', 'a');
  validate(data, media);
  assert.deepEqual(data.cable_metadata, [
    { definition_id: 'cable-face-pull', notes: '共享备注', image },
    { definition_id: 'custom', notes: '自定义用法备注', image: null },
  ]);
  setCableMetadata(data, 'cable-face-pull', { notes: '', image });
  assert.equal(cableUses(data, genericCableStation).find((u) => u.variant === '面拉').image, image);
  setCableMetadata(data, 'cable-face-pull', { notes: '', image: null });
  media.delete(image);
  validate(data, media);
  assert.equal(data.cable_metadata.length, 1);
  assert.equal(cableDirectory(data).length, 16);
  assert.deepEqual(data.gym_equipment, []);
});

test('old ZIP versions are explicitly rejected while v8 full backup round trips', async () => {
  for (const kind of ['backup', 'seed']) {
    await assert.rejects(unpack(await frozen(kind), async () => {}), /不支持此备份版本/);
  }
  const source = fixture();
  addCableDefinition(source.data, { id: 'custom', name: '新目录用法', part: 'back' });
  const image = 'media/note.png';
  source.media.set(image, new Blob(['cable action picture'], { type: 'image/png' }));
  setCableMetadata(source.data, 'custom', { notes: '共享备注', image });
  setCableMetadata(source.data, 'cable-face-pull', { notes: '另一条共享备注' });
  const blob = await pack(source);
  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
  const json = (path) => JSON.parse(new TextDecoder().decode(files[path]));
  const manifest = json('manifest.json');
  assert.equal(manifest.counts.cable_definitions, 1);
  assert.equal(manifest.counts.cable_metadata, 2);
  assert.deepEqual(json('data/actions.json'), []);
  assert.equal(Object.keys(files).length, 9);
  assert.equal(json('data/catalog.json').cable_definitions.length, 1);
  assert.equal(new Ajv().validate(json('schema.json'), source.data), true);
  const restored = await unpack(blob, async () => {});
  assert.deepEqual(restored.data, source.data);
  assert.equal(await restored.media.get(image).text(), 'cable action picture');
  assert.equal(cableUses(restored.data, genericCableStation).find((u) => u.variant === '新目录用法').image, image);
  await assert.rejects(pack({ ...source, manifest: { kind: 'seed' } }), /初始资源包/);
});
