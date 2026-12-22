import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import Ajv from 'ajv';
import { linkedEquipment, moveGymBefore, strengthDaysByGym } from '../app/gyms.js';
import { gymDisplayOrder, sortGyms } from '../app/gym-order.js';
import { empty, references, remove, upsert, validate, version } from '../app/model.js';
import { pack, unpack } from '../app/archive.js';
import { frozenCatalog } from './frozen-catalog.js';
import { schema } from '../app/schema.js';

const sha256 = (bytes) => createHash('sha256').update(new Uint8Array(bytes)).digest('hex');
const zipSrc = new URL('./historical/production-6365c80.zip.b64', import.meta.url);
const expectedSrc = new URL('./historical/production-6365c80.expected.json', import.meta.url);

async function historical() {
  const source = Buffer.from(await readFile(zipSrc, 'utf8'), 'base64');
  const expected = JSON.parse(await readFile(expectedSrc, 'utf8'));
  assert.equal(sha256(source), expected.zipSha256);
  // Node here validates container bytes, digest and references. Browser suite
  // additionally exercises the real decoder through the restore UI.
  return [await frozenCatalog(zipSrc, expected), expected];
}

test('gym ordering uses city, name, then ID and places absent city after known cities', () => {
  const gyms = Object.freeze([
    Object.freeze({ id: 'none', name: 'Alpha' }),
    Object.freeze({ id: 'sh', name: 'Alpha', city: '上海' }),
    Object.freeze({ id: 'bjz', name: '力场 10', city: ' 北京 ' }),
    Object.freeze({ id: 'bj2', name: ' 力场 2', city: '北京' }),
    Object.freeze({ id: 'bj1', name: '力场 2', city: '北京' }),
  ]);
  assert.deepEqual(sortGyms(gyms).map((g) => g.id), ['bj1', 'bj2', 'bjz', 'sh', 'none']);
  assert.deepEqual(gyms.map((g) => g.id), ['none', 'sh', 'bjz', 'bj2', 'bj1']);
});

test('custom gym order is stable, private, backward-readable, and isolated from gym links', async () => {
  const data = {...empty(), gyms: [
    {id:'c', name:'Delta', city:'Chicago'}, {id:'b', name:'Beta', city:'Boston'},
    {id:'a', name:'Alpha', city:'Austin'},
  ]};
  const media = new Map();
  const displayed = () => gymDisplayOrder(data).map(({id}) => id);
  assert.deepEqual(displayed(), ['a','b','c']);
  assert.equal(moveGymBefore(data, 'a', 'b'), false);
  assert.equal(data.gym_order, undefined);
  assert.equal(moveGymBefore(data, 'c', 'a'), true);
  assert.deepEqual(data.gym_order, {version:1, ids:['c','a','b']});
  const catalogGymIds = data.gyms.map(gym => gym.id);
  data.gyms[0].name = 'Changed';
  data.gyms[0].city = 'Seattle';
  assert.deepEqual(displayed(), ['c','a','b']);
  assert.deepEqual(data.gyms.map(gym => gym.id), catalogGymIds);
  const backup = await pack({data, media});
  assert.deepEqual((await unpack(backup)).data.gym_order, data.gym_order);
  await assert.rejects(pack({data, media, manifest:{kind:'seed'}}), /私人排序/);
  // Simulate an old compatible app that could add/remove gyms without sorting.
  data.gym_order.ids = ['old-id','c','a','b'];
  data.gyms.push({id:'d', name:'Aardvark', city:'AA'});
  validate(data, media);
  assert.deepEqual(displayed(), ['c','a','b','d']);
  remove(data, 'gyms', 'c');
  assert.deepEqual(data.gym_order.ids, ['a','b']);
  assert.deepEqual(displayed(), ['a','b','d']);
  assert.throws(() => validate({...data, gym_order:{version:1, ids:['a','a']}}, media), /排序格式/);
  assert.throws(() => validate({...data, gym_order:{version:2, ids:['a']}}, media), /排序格式/);
  assert.equal(new Ajv({strict:false}).compile(schema)(data), true);
  for (const id of ['a','b','d']) remove(data, 'gyms', id);
  assert.equal(data.gym_order, undefined);
});

test('gym details use shared equipment query rows without inventing or mutating links', async () => {
  const [{ data }] = await historical();
  const known = data.gyms[0].id;
  const before = structuredClone(data);
  const rows = linkedEquipment(data, known);
  const ids = rows.map((row) => row.equipment.id);
  assert.deepEqual(new Set(ids), new Set(data.gym_equipment.filter((l) => l.gym_id === known).map((l) => l.equipment_id)));
  assert.equal(ids.length, new Set(ids).size);
  assert.equal(rows.find((r) => r.equipment.id === 'e0').actions.length, 2);
  assert.deepEqual(linkedEquipment(data, 'absent'), []);
  assert.deepEqual(linkedEquipment(data, ''), []);
  assert.deepEqual(data, before);
});

test('synthetic production V2 fixture pairs preserve associations and media in the v8 tests', async () => {
  const [{ data, media, rawData }, expected] = await historical();
  assert.deepEqual(rawData, expected.data);
  assert.equal(data.version, version);
  assert.deepEqual(data.gyms, rawData.gyms);
  assert.deepEqual(data.gym_equipment, rawData.gym_equipment);
  assert.deepEqual(data.actions, rawData.actions.map((a) => a.equipment_id === null ? { ...a, type: 'other' } : a));
  assert(data.equipment.every((e) => e.type === 'equipment' && e.default_action_id));
  for (const [path, file] of media) assert.equal(sha256(await file.arrayBuffer()), expected.media[path]);
  validate(data, media);
});

test('Current whole-catalog cover round trip preserves bytes, unknown fields, notes and stable links', async () => {
  const [{ data, media }] = await historical();
  const [gym] = data.gyms;
  const legacy = { ...gym, notes: '本地原有备注', vendor: { keep: [1, 2] } };
  upsert(data.gyms, legacy);
  const path = 'media/synthetic-gym-cover.png';
  const source = media.values().next().value;
  media.set(path, source);
  const originalLinks = structuredClone(data.gym_equipment);
  upsert(data.gyms, { id: gym.id, name: '更名的合成场馆', city: '测试城市', cover_image: path });
  assert.equal(references(data).has(path), true);
  assert.equal(new Ajv().validate(schema, data), true);
  const result = await unpack(await pack({ data, media }), async () => {});
  assert.equal(result.manifest.bundleVersion, 1);
  assert.equal(result.manifest.dataVersion, version);
  assert.equal(result.manifest.counts.media, media.size);
  assert.deepEqual(result.data, data);
  assert.deepEqual(result.data.gym_equipment, originalLinks);
  assert.deepEqual(result.data.gyms[0].vendor, legacy.vendor);
  assert.equal(result.data.gyms[0].notes, legacy.notes);
  assert.equal(sha256(await result.media.get(path).arrayBuffer()), sha256(await source.arrayBuffer()));

  const equipment = structuredClone(data.equipment), actions = structuredClone(data.actions);
  remove(data, 'gyms', gym.id);
  assert.deepEqual(data.equipment, equipment);
  assert.deepEqual(data.actions, actions);
  assert.deepEqual(data.gym_equipment, originalLinks.filter((l) => l.gym_id !== gym.id));
  assert.equal(references(data).has(path), false);
  media.delete(path);
  validate(data, media);
});

test('invalid or missing gym covers fail closed; missing legacy cover remains valid', () => {
  const data = { ...empty(), gyms: [{ id: 'a', name: '例馆', city: null }] };
  validate(data, new Map());
  data.gyms[0].cover_image = null;
  validate(data, new Map());
  data.gyms[0].cover_image = 'https://example.invalid/cover.png';
  assert.throws(() => validate(data, new Map()), /图片缺失或引用无效/);
  data.gyms[0].cover_image = 'media/missing.png';
  assert.throws(() => validate(data, new Map()), /图片缺失或引用无效/);
});

test('strength gym days are distinct saved dates per stable ID, not names or timestamps', () => {
  const data = [
    ['a','2026-12-01'], ['b','2026-12-01'], [null,'2026-12-02'],
    ['a','2026-12-01'], ['a','2025-12-01'],
  ].map(([gym_id,date]) => Object.freeze({gym_id,date,gym_name:'Same',created_at:0,actions:[]}));
  const result = strengthDaysByGym(Object.freeze(data));
  assert.deepEqual([...result.get('a')], ['2026-12-01','2025-12-01']);
  assert.equal(result.get('b').size, 1);
  assert.equal(result.size, 2);
  assert.equal(strengthDaysByGym().size, 0);
});
