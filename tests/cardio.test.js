import test from 'node:test';
import assert from 'node:assert/strict';
import { zipSync, unzipSync } from 'fflate';
import Ajv from 'ajv';
import { cardioTypes, createCardio, cardioDerived, cardioHistory, parseCardioMetric,
  cardioZoneFields, parseCardioZoneDuration, formatCardioZoneDuration, maxDuration } from '../app/cardio-model.js';
import { schema } from '../app/schema.js';
import { canImport, empty, validate, version } from '../app/model.js';
import { createWorkout } from '../app/workout-model.js';
import { pack, unpack } from '../app/archive.js';

test('nine stable cardio per-type shapes, seconds required, optional metrics omitted', () => {
  assert.deepEqual(Object.keys(cardioTypes), ['incline', 'stairs', 'run', 'row', 'hike', 'ride', 'hiit', 'hyrox', 'kickboxing']);
  const media = new Map();
  for (const [type, fields] of Object.entries({
    incline: ['slope_pct', 'distance_km'], stairs: ['speed_level', 'floors', 'steps'],
    run: ['distance_km', 'slope_pct'], row: ['distance_km'], hike: ['distance_km', 'elevation_m'],
    ride: ['distance_km', 'power_w'], hiit: [], hyrox: [], kickboxing: [],
  })) {
    assert.deepEqual(cardioTypes[type].fields, [...fields, 'avg_hr_bpm', ...(type === 'hiit' ? cardioZoneFields : [])]);
    const r = createCardio(type);
    const data = { ...empty(), cardio: [r] };
    assert.throws(() => validate(data, media));
    r.duration_s = 1;
    validate(data, media);
    assert.equal(canImport({ data, media }), false);
    for (const key of fields) r[key] = 0;
    r.avg_hr_bpm = 145;
    validate(data, media);
    assert.throws(() => validate({ ...data, cardio: [r, r] }, media));
    for (const changes of [{ date: '2026-02-29' }, { type: '__proto__' }, { brand: ' ' }, { avg_hr_bpm: 0 },
      { gym_id: 'missing_snapshot' }, { duration_s: -1 }, { duration_s: 2.5 }]) {
      assert.throws(() => validate({ ...data, cardio: [{ ...r, ...changes }] }, media));
    }
  }
  assert.equal(parseCardioMetric('0,501', 'distance_km'), .501);
  assert.equal(parseCardioMetric('-1.5', 'slope_pct'), -1.5);
  assert.equal(parseCardioMetric('  ', 'steps'), undefined);
  for (const invalid of ['1e2', '-1', '0.1234', '1.2.3', 'Infinity', '1,000.2']) {
    assert.throws(() => parseCardioMetric(invalid, 'distance_km'));
  }
  assert.throws(() => parseCardioMetric('99.5', 'floors'));
});

test('HIIT-only zone duration inputs distinguish omitted and zero, validate exact seconds, and do not impose a sum limit', () => {
  assert.deepEqual(cardioZoneFields, ['zone5_s', 'zone4_s', 'zone3_s']);
  for (const key of cardioZoneFields) {
    assert.equal(parseCardioZoneDuration('', '  ', key), undefined);
    assert.equal(parseCardioZoneDuration('0', '', key), 0);
    assert.equal(parseCardioZoneDuration('', '0', key), 0);
    assert.equal(parseCardioZoneDuration('1', '08', key), 68);
    assert.equal(parseCardioZoneDuration('', '45', key), 45);
    assert.equal(parseCardioZoneDuration('9999', '59', key), maxDuration);
    for (const values of [['-1','0'], ['1.5',''], ['1e2','0'], ['10000',''], ['0','60'], ['0','-1'], ['','1.5']]) {
      assert.throws(() => parseCardioZoneDuration(...values, key), /Zone [345] 时长/);
    }
  }
  assert.equal(formatCardioZoneDuration(0), '0:00');
  assert.equal(formatCardioZoneDuration(68), '1:08');
  assert.throws(() => parseCardioZoneDuration('1','0','avg_hr_bpm'), /心率区间无效/);
  const conforms = new Ajv().compile(schema);
  const session = {...createCardio('hiit'), duration_s:1, avg_hr_bpm:145, zone5_s:0, zone4_s:200, zone3_s:1};
  const snapshot = r => ({...empty(),cardio:[r]});
  validate(snapshot(session),new Map());
  assert(conforms(snapshot(session)));
  for (const key of cardioZoneFields) {
    for (const bad of [-1,1.25,null,'1',maxDuration+1]) {
      const r={...session,[key]:bad};
      assert.throws(()=>validate(snapshot(r),new Map()),/有氧指标无效/);
      assert(!conforms(snapshot(r)));
    }
  }
  for (const type of Object.keys(cardioTypes).filter(t=>t!=='hiit')) {
    const r={...createCardio(type), duration_s:1, zone5_s:0};
    assert.throws(()=>validate(snapshot(r),new Map()),/有氧指标无效/);
    assert(!conforms(snapshot(r)));
  }
});

test('derived metrics use exact stored distance and handle missing or zero distance', () => {
  const r = { duration_s: 301, distance_km: .501 };
  assert.deepEqual(cardioDerived({ ...r, type: 'row' }), ['平均配速', '5:00 /500 m']);
  assert.deepEqual(cardioDerived({ ...r, distance_km: 2, type: 'run' }), ['平均配速', '2:31 /km']);
  assert.deepEqual(cardioDerived({ ...r, distance_km: 2, type: 'incline' }), ['平均速度', '23.9 km/h']);
  for (const value of [0, undefined]) assert.equal(cardioDerived({ ...r, type: 'run', distance_km: value }), null);
  assert.equal(cardioDerived({ ...r, type: 'stairs' }), null);
  assert.equal(cardioDerived({ ...r, type: 'hiit' }), null);
  assert.equal(cardioDerived({ ...r, type: 'hyrox' }), null);
  assert.equal(cardioDerived({ ...r, type: 'kickboxing' }), null);
});

test('duration-only projects only permit common metrics and have separate histories', () => {
  const hiit = { ...createCardio('hiit'), duration_s: 1200 };
  const hyrox = { ...createCardio('hyrox'), date: hiit.date, duration_s: 1600 };
  const run = { ...createCardio('run'), date: hiit.date, duration_s: 1200, distance_km: 2 };
  const kickboxing = { ...createCardio('kickboxing'), date: hiit.date, duration_s: 1800 };
  const data = { ...empty(), cardio: [run, hiit, hyrox, kickboxing] };
  validate(data, new Map());
  for (const session of [hiit, hyrox, kickboxing]) {
    assert.deepEqual(cardioHistory(data, session.type), [session]);
    for (const key of ['distance_km', 'slope_pct', 'speed_level', 'floors', 'steps', 'elevation_m', 'power_w']) {
      assert.throws(() => validate({ ...data, cardio: [{ ...session, [key]: 1 }] }, new Map()), /有氧指标无效/);
    }
  }
});

test('cross-brand history is type scoped, newest local dates first, stable within a day', () => {
  const a = { type: 'row', date: '2026-12-20', created_at: 10, id: 'a', brand: 'One' };
  const b = { ...a, created_at: 20, id: 'b', brand: 'Two' };
  const c = { ...b, date: '2026-11-20', id: 'c', created_at: 30 };
  const d = { ...b, type: 'run', id: 'd' };
  assert.deepEqual(cardioHistory({ cardio: [c, a, d, b] }, 'row'), [b, a, c]);
  assert.deepEqual(cardioHistory({ cardio: [c, a, d, b] }, 'row', 'a'), [b, c]);
  assert.deepEqual(cardioHistory({}, 'row'), []);
});

test('mixed ZIP round trip preserves machine readings and unknown archive fields; seed rejects cardio', async () => {
  const records = Object.keys(cardioTypes).map((type) => ({ ...createCardio(type), duration_s: 1540 }));
  Object.assign(records[1], { speed_level: 7.5, floors: 0, steps: 1366, brand: 'Example', ext: { vendor: 42 } });
  records[3].distance_km = .501;
  Object.assign(records.find(record=>record.type==='hiit'), {zone5_s:0,zone4_s:170});
  const data = { ...empty(), workouts: [createWorkout()], cardio: records };
  const media = new Map();
  const zip = await pack({ data, media });
  assert.deepEqual((await unpack(zip)).data, data);
  assert.equal((await unpack(zip)).manifest.counts.cardio, 9);
  await assert.rejects(pack({ data: { ...data, workouts: [] }, media, manifest: { kind: 'seed' } }));
  const files = unzipSync(new Uint8Array(await zip.arrayBuffer()));
  const manifest = JSON.parse(new TextDecoder().decode(files['manifest.json']));
  const schema = JSON.parse(new TextDecoder().decode(files['schema.json']));
  assert.equal(schema.properties.version.const, version);
  assert.ok(schema.properties.cardio.items.properties.type.enum.includes('hiit'));
  assert.ok(schema.properties.cardio.items.properties.type.enum.includes('hyrox'));
  assert.ok(schema.properties.cardio.items.properties.type.enum.includes('kickboxing'));
  manifest.counts.cardio -= 1;
  files['manifest.json'] = new TextEncoder().encode(JSON.stringify(manifest));
  await assert.rejects(unpack(new Blob([zipSync(files, { level: 0 })])), /有氧记录数量/);
  // Simulate the previous writer's manifest and catalog. The reader verifies
  // the original binary ZIP checksum and the original catalog digest.
  const old = unzipSync(new Uint8Array(await (await pack({ data: { ...empty(), workouts: data.workouts }, media })).arrayBuffer()));
  const catalog = JSON.parse(new TextDecoder().decode(old['data/catalog.json']));
  catalog.version = 5;
  old['data/catalog.json'] = new TextEncoder().encode(JSON.stringify(catalog));
  const meta = JSON.parse(new TextDecoder().decode(old['manifest.json']));
  meta.dataVersion = 5;
  delete meta.counts.cardio;
  const hash = await crypto.subtle.digest('SHA-256', old['data/catalog.json']);
  meta.files['data/catalog.json'] = Buffer.from(hash).toString('hex');
  old['manifest.json'] = new TextEncoder().encode(JSON.stringify(meta));
  await assert.rejects(unpack(new Blob([zipSync(old, { level: 0 })])), /不支持此备份版本/);
});
