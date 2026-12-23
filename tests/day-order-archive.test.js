import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import Ajv from 'ajv';
import { unzipSync, zipSync } from 'fflate';
import { pack, unpack } from '../app/archive.js';
import { canImport, empty, validate } from '../app/model.js';
import { schema } from '../app/schema.js';
import { fixture } from './fixture.js';

const date = '2026-12-22', other = '2026-12-23';
const refs = ['cardio:same', 'strength:same', 'strength:deleted'];
const decode = bytes => JSON.parse(new TextDecoder().decode(bytes));
const encode = value => new TextEncoder().encode(JSON.stringify(value));
const unpackTest = file => unpack(file, async () => {});
const makeZip = files => new Blob([zipSync(files, { level: 0 })]);

test('day order round trips with typed IDs, stale references and other private data intact', async () => {
  const snapshot = fixture();
  snapshot.data.workouts = [{
    id: 'same', date, name: 'Synthetic', created_at: 1, elapsed_ms: 2345,
    running_since: 2, gym_id: 'g', gym_name: 'Synthetic gym', actions: [],
  }];
  snapshot.data.cardio = [{ id: 'same', date, type: 'ride', created_at: 3, duration_s: 240 }];
  snapshot.data.session_day_order = { [date]: refs, [other]: ['strength:moved'] };
  const file = await pack(snapshot);
  const restored = await unpackTest(file);
  assert.deepEqual(restored.data, snapshot.data);
  assert.equal(restored.manifest.counts.session_day_order, 2);
  assert.deepEqual(await restored.media.get('media/sample.png').arrayBuffer(),
    await snapshot.media.get('media/sample.png').arrayBuffer());
  assert.deepEqual((await unpackTest(await pack(restored))).data, snapshot.data);

  // Existing v8 writers preserve unknown catalog fields but do not count them.
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()));
  assert(new Ajv().validate(decode(files['schema.json']), restored.data));
  const manifest = decode(files['manifest.json']);
  delete manifest.counts.session_day_order;
  files['manifest.json'] = encode(manifest);
  assert.deepEqual((await unpackTest(makeZip(files))).data, snapshot.data);

  // An exporter that knows the field cannot claim an incorrect count.
  manifest.counts.session_day_order = 1;
  files['manifest.json'] = encode(manifest);
  await assert.rejects(unpackTest(makeZip(files)), /排序日期数量/);

  // Even an otherwise valid archive with recomputed hash cannot bypass shape validation.
  const catalog = decode(files['data/catalog.json']);
  catalog.session_day_order[date] = [refs[0], refs[0]];
  files['data/catalog.json'] = encode(catalog);
  manifest.files['data/catalog.json'] = Array.from(new Uint8Array(
    await crypto.subtle.digest('SHA-256', files['data/catalog.json'])),
  n => n.toString(16).padStart(2, '0')).join('');
  manifest.counts.session_day_order = 2;
  files['manifest.json'] = encode(manifest);
  await assert.rejects(unpackTest(makeZip(files)), /排序格式/);
});

test('empty day order canonicalizes without mutating source, nonempty preferences guard import and seed', async () => {
  const media = new Map();
  for (const optional of [{}, { session_day_order: {} }, { session_day_order: { [date]: [] } }]) {
    const data = { ...empty(), ...optional };
    const before = structuredClone(data);
    assert.equal(canImport({ data, media }), true);
    const restored = await unpackTest(await pack({ data, media, manifest: { kind: 'seed' } }));
    assert.deepEqual(restored.data, empty());
    assert.equal(Object.hasOwn(restored.manifest.counts, 'session_day_order'), false);
    assert.deepEqual(data, before);
  }
  const data = { ...empty(), session_day_order: { [date]: refs, [other]: [] } };
  assert.equal(canImport({ data, media }), false);
  await assert.rejects(pack({ data, media, manifest: { kind: 'seed' } }), /私人排序/);
  const restored = await unpackTest(await pack({ data, media }));
  assert.deepEqual(restored.data.session_day_order, { [date]: refs });
  assert.equal(restored.manifest.counts.session_day_order, 1);
  assert.deepEqual(data.session_day_order, { [date]: refs, [other]: [] });
});

test('invalid day order keys, values, references and duplicate typed IDs fail closed', () => {
  const media = new Map();
  for (const bad of [null, [], 1, 'day', new Map(), false,
    { '2026-02-29': refs }, { '0000-12-22': refs }, { [date + '\n']: refs },
    JSON.parse('{"__proto__":[]}'),
    { [date]: null }, { [date]: {} }, { [date]: 'strength:x' },
    { [date]: new Array(1) }, { [date]: [123] }, { [date]: ['same'] }, { [date]: ['cardio:'] },
    { [date]: ['power:x'] }, { [date]: ['strength:x:y'] }, { [date]: ['cardio:x\n'] },
    { [date]: ['strength:' + 'a'.repeat(161)] }, { [date]: [refs[0], refs[0]] },
  ]) {
    assert.throws(() => validate({ ...empty(), session_day_order: bad }, media), /排序格式/);
    assert.equal(canImport({ data: { ...empty(), session_day_order: bad }, media }), false);
  }
  // WebKit connection-recovery may load an object from a fresh iframe realm.
  assert.doesNotThrow(() => validate({ ...empty(), session_day_order: runInNewContext('({"2024-02-29": ["strength:ok"]})') }, media));
  const schemaCheck = new Ajv().compile(schema);
  assert(schemaCheck({ ...empty(), session_day_order: { '2024-02-29': refs } }));
  for (const bad of [[], { [date]: [refs[0], refs[0]] }, { [date]: ['unknown:a'] }, { [date + '\n']: [] }, { [date]: ['cardio:x\n'] }]) {
    assert.equal(schemaCheck({ ...empty(), session_day_order: bad }), false);
  }
});
