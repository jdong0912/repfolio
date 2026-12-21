import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import Ajv from 'ajv';
import { linkedEquipment, sortGyms } from '../app/gyms.js';
import { empty, migrate, references, remove, upsert, validate, version } from '../app/model.js';
import { pack, unpack } from '../app/archive.js';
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
  return [await unpack(new Blob([source]), async () => {}), expected];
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

test('frozen production V2 ZIP restores identically except version before editing', async () => {
  const [{ data, media, manifest }, expected] = await historical();
  assert.equal(manifest.bundleVersion, 1);
  assert.equal(manifest.dataVersion, 2);
  assert.equal(version, 6);
  assert.deepEqual(data, { ...expected.data, version });
  for (const [path, file] of media) {
    assert.equal(sha256(await file.arrayBuffer()), expected.media[path]);
  }
  const v2Data = structuredClone(expected.data);
  assert.deepEqual(migrate(v2Data), { ...expected.data, version });
  assert.deepEqual(v2Data, expected.data);
  const v1Data = { version: 1, equipment: [], actions: [{ id: 'a', name: '不带器械', muscle_tags: ['chest'] }] };
  const v1 = migrate(v1Data);
  assert.equal(v1.actions[0].notes, '');
  assert.equal(v1.version, version);
  validate(v1, new Map());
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
