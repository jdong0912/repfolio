import { genericCableStation } from '../app/cable-catalog.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import Ajv from 'ajv';
import { unzipSync, zipSync } from 'fflate';
import { fixture } from './fixture.js';
import { pack, unpack } from '../app/archive.js';
import { query } from '../app/query.js';
import { validate, remove, upsert, linkGyms, linkEquipment, collections, canImport, empty, displayVariant } from '../app/model.js';

test('combine filters per action and group by equipment, recalculating boundaries', () => {
  const { data } = fixture();
  assert.equal(query(data).length, 5);
  assert.equal(query(data, { gym: 'g' })[0].actions.length, 2);
  const result = query(data, { part: 'back', text: 'a 测试器械0 对握', brand: 'A', gym: 'g' });
  assert.deepEqual(
    result.map((r) => [r.part, r.actions[0].id]),
    [['back', 'b']]
  );
  assert.equal(query(data, { part: 'chest', text: '对握' }).length, 0);
  assert.deepEqual(
    query(data, { part: 'back' }).map((r) => r.boundary),
    [false, false, false]
  );
  assert.deepEqual(
    query(data, { brand: 'A' }).map((r) => r.boundary),
    [false, true]
  );
  assert.equal(query(data, { text: '  ' }).length, 5);
});

test('Pec Deck matches the selected primary muscle through active uses, not the default', () => {
  const data = empty();
  data.equipment.push({ id: 'pec', type: 'equipment', brand: 'Synthetic', name: 'Pec Deck', default_action_id: 'fly' });
  data.actions.push(
    { id: 'fly', equipment_id: 'pec', variant: '夹胸', muscle_tags: ['chest'] },
    { id: 'rear', equipment_id: 'pec', variant: '反向飞鸟', muscle_tags: ['shoulders'] },
    { id: 'rear-wide', equipment_id: 'pec', variant: '宽握反向飞鸟', muscle_tags: ['shoulders'] },
    { id: 'old', equipment_id: 'pec', variant: '旧动作', muscle_tags: ['back'], archived: true },
    { id: 'free', equipment_id: null, type: 'other', name: '独立肩部动作', muscle_tags: ['shoulders'] },
  );
  data.gyms.push({ id: 'gym', name: '测试馆' });
  data.gym_equipment.push({ gym_id: 'gym', equipment_id: 'pec' });
  validate(data, new Map());

  const rows = (filters) => query(data, filters).filter(({ equipment }) => equipment !== genericCableStation).map(({ equipment, actions, part }) =>
    [equipment?.id ?? null, part, actions.map(({ id }) => id)]);
  assert.deepEqual(rows(), [
    ['pec', 'chest', ['fly', 'rear', 'rear-wide']], [null, 'shoulders', ['free']],
  ]);
  assert.deepEqual(rows({ part: 'chest' }), [['pec', 'chest', ['fly']]]);
  assert.deepEqual(rows({ part: 'shoulders' }), [
    ['pec', 'shoulders', ['rear', 'rear-wide']], [null, 'shoulders', ['free']],
  ]);
  const compound = { part: 'shoulders', gym: 'gym', brand: 'Synthetic' };
  assert.deepEqual(rows({ ...compound, text: 'pec deck' }), [['pec', 'shoulders', ['rear', 'rear-wide']]]);
  assert.deepEqual(rows({ ...compound, text: '宽握' }), [['pec', 'shoulders', ['rear-wide']]]);
  assert.deepEqual(rows({ ...compound, text: '夹胸' }), []);
  assert.deepEqual(rows({ part: 'back' }), []);
  assert.equal(data.equipment[0].default_action_id, 'fly');
});

test('equipment link picker finds models and active uses, composes facets, and counts unique machines', () => {
  const {data,media}=fixture();
  data.equipment[0].model='AX-42';
  data.equipment[1].model='AX-42';
  data.actions.push(
    {id:'wide',equipment_id:'e0',variant:'宽握',muscle_tags:['back']},
    {id:'retired',equipment_id:'e0',variant:'停用动作',muscle_tags:['back'],archived:true},
    {id:'free',equipment_id:null,type:'other',name:'徒手合成动作',muscle_tags:['back']},
  );
  const generic=genericCableStation.id;
  data.gym_equipment.push({gym_id:'g',equipment_id:generic});
  validate(data,media);
  const rows=(filters={})=>query(data,{...filters,equipmentPicker:true});
  const ids=(filters)=>rows(filters).map(row=>row.equipment.id);
  assert.equal(rows().length,5);
  assert.equal(rows().filter(row=>row.equipment.id==='e0').length,1);
  assert.equal(rows({type:'equipment'}).length,4);
  assert.deepEqual(ids({type:'cable'}),[generic]);
  assert.deepEqual(ids({text:'ａｘ－４２'}),['e0','e1']);
  const filters={part:'back',gym:'g',brand:'A',type:'equipment',text:'对握 AX-42'};
  assert.deepEqual(rows(filters).map(row=>[row.equipment.id,row.actions.map(a=>a.id)]),[['e0',['b']]]);
  assert.deepEqual(ids({...filters,text:'AX-42 正握'}),[]);
  assert.deepEqual(ids({text:'宽握 对握',brand:'A'}),['e0']);
  assert.deepEqual(ids({text:'停用动作'}),[]);
  assert.deepEqual(ids({text:'徒手合成动作'}),[]);
  assert.deepEqual(ids({text:'面拉',type:'cable',part:'shoulders',gym:'g'}),[generic]);
  assert.equal(rows({text:'面拉',type:'cable'})[0].actions.length,1);
  assert.deepEqual(ids({gym:'missing'}),[]);
  // Opt-in only: existing action library/plan/workout query semantics unchanged.
  assert.equal(query(data,{text:'AX-42'}).length,0);
  assert.equal(query(data,{text:'徒手合成动作'})[0].equipment,null);
  assert.equal(query(data,{text:'Ａ 测试器械0'}).length,0);
  assert.deepEqual(query(data,{part:'back',text:'对握',brand:'A',gym:'g'}).map(row=>[row.equipment.id,row.actions.map(a=>a.id)]),[['e0',['b']]]);
});

test('identity, associations, cascading delete and unknown fields', () => {
  const { data, media } = fixture();
  upsert(data.equipment, { id: 'e0', name: '测试器械1', brand: 'B' });
  assert.equal(query(data, { text: '测试器械1' }).length, 2);
  upsert(data.actions, { id: 'a0', notes: '多行\n 🏃 ' });
  assert.deepEqual(data.actions[0].future, [1, 2]);
  assert.equal(data.equipment[0].future, 42);
  linkGyms(data, 'e0', new Set(['g']));
  assert.equal(data.gym_equipment[0].extra, true);
  remove(data, 'equipment', 'e0');
  validate(data, media);
  assert(!data.actions.find((a) => a.id === 'b'));
  remove(data, 'gyms', 'g');
  validate(data, media);
  assert.deepEqual(data.gym_equipment, []);
});
test('malformed references, missing media and unsupported versions fail closed', () => {
  for (const mutate of [
    (d) => (d.actions[0].equipment_id = 'absent'),
    (d) => (d.gym_equipment[0].gym_id = 'missing'),
    (d) => d.actions.push(d.actions[0]),
    (d) => (d.actions[0].muscle_tags = ['toString']),
    (d) => (d.actions[0].notes = 23),
    (d) => (d.equipment[0].name = ' '),
    (d) => (d.version = 999),
  ]) {
    const { data, media } = fixture();
    mutate(data);
    assert.throws(() => validate(data, media));
  }
  assert.throws(() => validate(fixture().data, new Map()));
  assert.throws(() => validate({ ...fixture().data, version: 7 }, fixture().media));
});
test('independent ZIP, manifest and JSON schema check, larger snapshot with nested extensions', async () => {
  const source = fixture(400);
  const blob = await pack(source);
  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
  const json = (k) => JSON.parse(new TextDecoder().decode(files[k]));
  const manifest = json('manifest.json');
  assert.equal(manifest.complete, true);
  const parsed = json('data/catalog.json');
  for (const key of collections) {
    parsed[key] = json('data/' + key + '.json');
    assert.equal(parsed[key].length, manifest.counts[key]);
  }
  assert.equal(new Ajv().validate(json(manifest.schema), parsed), true);
  assert.deepEqual(parsed, source.data);
  for (const e of parsed.equipment) {
    assert(files[e.image]?.length);
    assert(parsed.actions.some((a) => a.equipment_id === e.id));
  }
  assert.deepEqual(
    files['media/sample.png'],
    new Uint8Array(await source.media.values().next().value.arrayBuffer())
  );
  const copy = await unpack(blob, async () => {});
  assert.deepEqual(copy.data, source.data);
  assert.deepEqual(copy.manifest.extension, { ok: true });
  for (const change of [
    (f) => delete f['media/sample.png'],
    (f) => f['media/sample.png'][4]++,
    (f) =>
      (f['manifest.json'] = new TextEncoder().encode(
        JSON.stringify({ ...manifest, bundleVersion: 3 })
      )),
    (f) =>
      (f['manifest.json'] = new TextEncoder().encode(JSON.stringify({ ...manifest, counts: {} }))),
  ]) {
    const bad = structuredClone(files);
    change(bad);
    await assert.rejects(unpack(new Blob([zipSync(bad, { level: 0 })]), async () => {}));
  }
});

test('tampered ZIP metadata and invalid media are rejected', async () => {
  const source = fixture();
  const file = await pack(source);
  const damaged = new Uint8Array(await file.arrayBuffer());
  damaged[14] ^= 1;
  await assert.rejects(unpack(new Blob([damaged]), async () => {}));
  await assert.rejects(
    unpack(file, async () => {
      throw new Error('decode failed');
    })
  );
});


test('import is permitted by empty content, not revision or old seed marker', () => {
  const state = { data: empty(), media: new Map(), revision: 5, seeded: true };
  assert.equal(canImport(state), true);
  for (const key of collections) {
    assert.equal(canImport({ ...state, data: { ...state.data, [key]: [{}] } }), false);
  }
  assert.equal(canImport({ ...state, data: { ...state.data, unknown: [{ id: 'new' }] } }), false);
  assert.equal(canImport({ ...state, media: new Map([['a', new Blob(['asset'])]]) }), false);
});

test('ZIP entry cap: exactly 4096 entries round trip; 4097 cannot be exported', async () => {
  const source = { data: empty(), media: new Map() };
  const sample = fixture().media.get('media/sample.png');
  for (let i = 0; i < 4088; i++) {
    const thumbnail = 'media/m' + i + '.png';
    source.data.actions.push({
      id: 'action' + i, name: 'Synthetic ' + i, equipment_id: null, type: 'other',
      muscle_tags: ['core'], image: thumbnail
    });
    source.media.set(thumbnail, sample);
  }
  const blob = await pack(source);
  const zip = new Uint8Array(await blob.arrayBuffer());
  assert.equal(new DataView(zip.buffer).getUint16(zip.length - 12, true), 4096);
  const restored = await unpack(blob, async () => {});
  assert.deepEqual(restored.data, source.data);
  assert.equal(restored.media.size, 4088);
  source.data.actions.push({id:'overflow', name:'Synthetic overflow', equipment_id:null,type:'other',
    muscle_tags:['core'], image:'media/overflow.png'});
  source.media.set('media/overflow.png',sample);
  await assert.rejects(pack(source), /图片数量过多/);
});

test('matched primary part stays first, then normalized brand with stable ties', () => {
  const { data } = fixture(6);
  for (const [i, brand] of [' Z', 'beta', 'Ａlpha', 'alpha ', '', 'Beta'].entries()) {
    data.equipment[i].brand = brand;
    data.actions[i].muscle_tags = [i === 5 ? 'back' : 'chest'];
    data.actions[i].variant = 'shared';
  }
  data.actions.push({
    id: 'standalone', equipment_id: null, type: 'other', name: 'shared',
    muscle_tags: ['chest'],
  });
  const rowKeys = (rows) => rows.map((row) => row.equipment?.id ?? 'standalone');
  assert.deepEqual(rowKeys(query(data)), ['e2', 'e3', 'e1', 'e0', 'e4', 'e5', genericCableStation.id, 'standalone']);
  const matched = query(data, { text: 'shared', part: 'chest' });
  assert.deepEqual(rowKeys(matched), ['e2', 'e3', 'e1', 'e0', 'e4', 'standalone']);
  assert(matched.every((row) => !row.boundary));
  assert.deepEqual(rowKeys(query(data, { part: 'back' })), ['e5', 'e0', genericCableStation.id]);
  assert.deepEqual(query(data).filter((row) => row.boundary).map((row) => row.equipment.id), ['e5']);
});

test('display strips leading decorative dashes per segment, preserving meaningful hyphens', () => {
  assert.equal(displayVariant('— Chest Fly / — Reverse Fly'), 'Chest Fly / Reverse Fly');
  assert.equal(displayVariant('– Single-arm / - Over-hand / Cable-to-Cable'), 'Single-arm / Over-hand / Cable-to-Cable');
  assert.equal(displayVariant('-5° / Wide-Grip'), '-5° / Wide-Grip');
  for (const value of [null, '', '   ', '—', '  –  ', '\t-\n', '— – -']) {
    assert.equal(displayVariant(value), '');
  }
});

test('both link editors share equipment pairs and retain untouched records and extensions', () => {
  const { data, media } = fixture();
  const second = { id: 'second', name: '模拟场馆' };
  data.gyms.push(second);
  data.actions.push({ id: 'free', equipment_id: null, type: 'other', name: '无器械动作', muscle_tags: ['core'] });
  const actions = structuredClone(data.actions);
  const equipment = structuredClone(data.equipment);
  const original = data.gym_equipment.find((link) => link.equipment_id === 'e0');
  linkEquipment(data, second.id, new Set(['e0', 'e2', 'e2']));
  linkGyms(data, 'e2', new Set([second.id, 'g']));
  assert.equal(data.gym_equipment.find((link) => link.gym_id === 'g' && link.equipment_id === 'e0'), original);
  assert.deepEqual(query(data, { gym: second.id }).map((row) => [row.equipment.id, row.actions.length]),
    [['e0', 2], ['e2', 1]]);
  linkEquipment(data, second.id, new Set(['e2']));
  assert.equal(query(data, { gym: second.id }).length, 1);
  assert.equal(data.gym_equipment.find((link) => link.gym_id === 'g' && link.equipment_id === 'e0'), original);
  const valid = structuredClone(data);
  assert.throws(() => linkEquipment(data, second.id, new Set(['free'])), /关联不正确/);
  assert.throws(() => linkEquipment(data, 'unknown', new Set()), /关联不正确/);
  assert.throws(() => linkGyms(data, 'e0', new Set(['unknown'])), /关联不正确/);
  assert.deepEqual(data, valid);
  assert.deepEqual(data.actions, actions);
  assert.deepEqual(data.equipment, equipment);
  validate(data, media);
});
