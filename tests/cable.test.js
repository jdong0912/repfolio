import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { workoutHistory } from '../app/workout-model.js';
import Ajv from 'ajv';
import { unzipSync } from 'fflate';
import { pack, unpack } from '../app/archive.js';
import { cableBuiltins, cableDirectory, cableNoteScopes, cableUses, catalogEquipment, genericCableStation } from '../app/cable-catalog.js';
import { addCableDefinition, canImport, empty, linkEquipment, linkGyms, remove, setCableNotes, setCableStationNotes, validate, version } from '../app/model.js';
import { schema } from '../app/schema.js';
import { query } from '../app/query.js';
import { linkedEquipment } from '../app/gyms.js';
import { venuePlanCandidates, venueCandidateSnapshot, venueCandidateState } from '../app/venue-plan-model.js';
import { planTrainingChoices, workoutFromPlan } from '../app/plan-training-model.js';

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
    '臂屈伸', '单臂臂屈伸', '直杆弯举', 'Bayesian Curl', '过头臂屈伸', '胯下前平举',
  ]);
  assert.deepEqual([...new Set(cableBuiltins.map(({ part }) => part))], ['back', 'shoulders', 'chest', 'triceps', 'biceps']);
  assert(cableBuiltins.every(def => def.isPreset && !Object.hasOwn(def, 'group')));
  assert.equal(cableDirectory(data).length, 21);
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

test('query projects a shared directory without materializing actions; notes are shared and legacy images are archive-only', () => {
  const { data, media } = fixture();
  validate(data, media);
  addCableDefinition(data, { id: 'custom', name: '离线新用法', part: 'shoulders' });
  const custom = cableUses(data, genericCableStation).find(a => a.cable_definition_id === 'custom');
  assert.deepEqual(custom.muscle_tags, ['shoulders']);
  assert.equal(custom.isPreset, false);
  assert.equal(Object.hasOwn(data.cable_definitions[0], 'isPreset'), false);
  const image = 'media/cable-image.png';
  media.set(image, new Blob(['test'], { type: 'image/png' }));
  data.cable_metadata = [{ definition_id:'cable-face-pull', notes:'共享备注', image }];
  assert.equal(data.actions.length, 0);
  assert.equal(Object.hasOwn(data.equipment[0], 'default_action_id'), false);
  const a = cableUses(data, data.equipment[0]).find((use) => use.cable_definition_id === 'cable-face-pull');
  const b = cableUses(data, data.equipment[1]).find((use) => use.cable_definition_id === 'cable-face-pull');
  const generic = cableUses(data, genericCableStation).find((use) => use.cable_definition_id === 'cable-face-pull');
  for (const use of [a, b, generic]) {
    assert.equal(use.notes, '共享备注');
    assert.equal(Object.hasOwn(use, 'image'), false);
  }
  assert.equal(new Set([a.id, b.id, generic.id]).size, 3);
  assert.notEqual(a.id, b.id);
  assert.equal(a.id, cableUses(data, { ...data.equipment[0], name: '改名' }).find((u) => u.variant === '面拉').id);
  assert.equal(cableUses(data, data.equipment[0]).length, 22);
  assert.equal(cableUses(data, data.equipment[1]).length, 22);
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
  assert.throws(() => setCableNotes(data, 'unknown', '无效'), /关联无效/);
  setCableNotes(data, 'custom', '自定义用法备注');
  remove(data, 'equipment', 'a');
  validate(data, media);
  assert.deepEqual(data.cable_metadata, [
    { definition_id: 'cable-face-pull', notes: '共享备注', image },
    { definition_id: 'custom', notes: '自定义用法备注', image: null },
  ]);
  setCableNotes(data, 'cable-face-pull', '');
  assert.equal(cableUses(data, genericCableStation).find((u) => u.variant === '面拉').notes, '');
  assert.deepEqual(data.cable_metadata[0], { definition_id:'cable-face-pull', notes:'', image });
  setCableNotes(data, 'custom', '');
  validate(data, media);
  assert.equal(data.cable_metadata.length, 1);
  assert.equal(cableDirectory(data).length, 22);
  assert.deepEqual(data.gym_equipment, []);
});

test('generic gym links use the catalog namespace without materializing a station or altering history', async () => {
  const { data, media } = fixture();
  const id = genericCableStation.id;
  data.gyms.push({ id: 'other-gym', name: '第二馆' }, { id: 'unlinked', name: '无绳索馆' });
  data.actions.push({ id:'free', equipment_id:null, type:'other', name:'俯卧撑', muscle_tags:['chest'] });
  const equipment = structuredClone(data.equipment);
  linkEquipment(data, 'gym', new Set(['a', id]));
  const link = data.gym_equipment.find(row => row.equipment_id === id);
  link.extension = { keep: true };
  linkGyms(data, id, new Set(['gym', 'other-gym']));
  assert.equal(data.gym_equipment.find(row => row.gym_id === 'gym' && row.equipment_id === id), link);
  assert.deepEqual(data.equipment, equipment);
  assert.deepEqual(query(data, { gym:'gym', type:'cable' }).map(row => row.equipment.id), ['a', id]);
  assert.deepEqual(linkedEquipment(data, 'other-gym').map(row => row.equipment.id), [id]);
  assert.deepEqual(linkedEquipment(data, 'unlinked'), []);
  assert.equal(query(data, { type:'cable', gym:'other-gym', brand:'X' }).length, 0);
  const choice = [...venuePlanCandidates(data, 'gym').values()].find(({row,action}) =>
    row.equipment?.id === id && action.cable_definition_id === 'cable-face-pull');
  assert(choice);
  assert(![...venuePlanCandidates(data, 'unlinked').values()].some(({row})=>row.equipment?.id === id));
  const candidate = venueCandidateSnapshot(choice.row, choice.action);
  const plan = {id:'plan', name:'合成方案', gym_id:'gym', gym_name:gym.name,
    items:[{id:'item', warmup_sets:0, work_sets:2, candidates:[candidate]}]};
  data.training_plans = [plan];
  assert.equal(venueCandidateState(data, plan, candidate).status, '');
  assert.equal(planTrainingChoices(data, plan).items[0].defaultId, candidate.id);
  const workout = workoutFromPlan(data, plan, new Map([['item', {id:candidate.id, outside:false}]]));
  assert.equal(workout.actions[0].equipment_id, id);
  assert.equal(workout.actions[0].cable_definition_id, 'cable-face-pull');
  data.workouts = [workout];
  setCableNotes(data, 'cable-face-pull', '通用备注');
  assert.throws(() => setCableStationNotes(data, id, 'cable-face-pull', '本器械备注'));
  validate(data, media);
  assert(new Ajv().validate(schema, data));
  const restored = await unpack(await pack({data,media}), async()=>{});
  assert.deepEqual(restored.data,data);
  for (const invalid of ['missing','free']) {
    assert.throws(() => linkEquipment(data, 'gym', new Set([invalid])));
    assert.throws(() => linkGyms(data, invalid, new Set(['gym'])));
    const bad=structuredClone(data);
    bad.gym_equipment.push({gym_id:'gym',equipment_id:invalid});
    assert.throws(() => validate(bad,media));
  }
  assert.throws(() => linkGyms(data,id,new Set(['missing'])));
  const duplicate=structuredClone(data);
  duplicate.gym_equipment.push(structuredClone(link));
  assert.throws(() => validate(duplicate,media), /重复/);
  const before = structuredClone(data);
  assert.throws(() => remove(data,'equipment',id), /内置/);
  assert.deepEqual(data,before);
  linkEquipment(data,'gym',new Set(['a']));
  assert.equal(venueCandidateState(data,plan,candidate).status,'不再属于本馆');
  assert.equal(planTrainingChoices(data,plan).items[0].defaultId,null);
  assert.deepEqual(data.training_plans,before.training_plans);
  assert.deepEqual(data.workouts,before.workouts);
  remove(data,'gyms','other-gym');
  assert.deepEqual(data.gym_equipment,[{gym_id:'gym',equipment_id:'a'}]);
  assert.deepEqual(data.equipment,equipment);
  validate(data,media);
});

test('old ZIP versions are explicitly rejected while v8 full backup round trips', async () => {
  for (const kind of ['backup', 'seed']) {
    await assert.rejects(unpack(await frozen(kind), async () => {}), /不支持此备份版本/);
  }
  const source = fixture();
  addCableDefinition(source.data, { id: 'custom', name: '新目录用法', part: 'back' });
  const image = 'media/note.png';
  source.media.set(image, new Blob(['cable action picture'], { type: 'image/png' }));
  source.data.cable_metadata = [{ definition_id:'custom', notes:'共享备注', image }];
  setCableNotes(source.data, 'cable-face-pull', '另一条共享备注');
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
  assert.equal(restored.data.cable_metadata.find(m=>m.definition_id==='custom').image, image);
  await assert.rejects(pack({ ...source, manifest: { kind: 'seed' } }), /初始资源包/);
});

test('old v8 Cable overlaps restore without renaming, merging, dropping, or rewriting personal records', async () => {
  const binary = Buffer.from(await readFile(new URL('historical/catalog-v8-cable-overlap.zip.b64', import.meta.url), 'utf8'), 'base64');
  assert.equal(createHash('sha256').update(binary).digest('hex'),
    'f7f2a7a393cc1782b8be40cc28eb205ccf9952f208a914950374758e3ddd467d');
  const { data, media } = await unpack(new Blob([binary]), async () => {});
  const directory = cableDirectory(data);
  const exact = 'cable-custom-bayesian-curl';
  const collision = 'cable-custom-straight-bar-curl';
  const stock = 'cable-custom-triceps-extension';
  const old = 'synthetic-cable-triceps';
  assert.deepEqual(directory.filter(({ id }) => id === exact),
    [{ id: exact, name: 'Bayesian Curl', part: 'biceps', isPreset: true }]);
  assert.deepEqual(directory.filter(({ id }) => id === collision),
    [{ id: collision, name: '合成旧冲突动作', part: 'back', isPreset: false }]);
  assert.deepEqual(directory.filter(({ name }) => name === '臂屈伸').map(({ id, part, isPreset }) => [id, part, isPreset]),
    [[stock, 'triceps', true], [old, 'triceps', false]]);
  assert.equal(new Set(directory.map(({ id }) => id)).size, directory.length);

  for (const station of [...data.equipment, genericCableStation]) {
    const uses = cableUses(data, station);
    assert.equal(uses.find((a) => a.cable_definition_id === exact).notes, '合成同一 ID 备注');
    assert.equal(uses.find((a) => a.cable_definition_id === old).notes, '合成旧同名备注');
    assert.equal(uses.find((a) => a.cable_definition_id === collision).variant, '合成旧冲突动作');
    assert.equal(uses.find((a) => a.cable_definition_id === stock).notes, '');
    assert.equal(Object.hasOwn(uses.find((a) => a.cable_definition_id === exact), 'image'), false);
  }
  const [older, current] = data.workouts;
  const original = current.actions.find((a) => a.cable_definition_id === exact);
  assert.equal(original.use, 'Ｂａｙｅｓｉａｎ Ｃｕｒｌ');
  const sameStation = workoutHistory(data, current.id, original);
  assert.deepEqual(sameStation.map(({ workout, sets }) => [workout.id, ...sets.map((s) => s.weight)]),
    [[older.id, 20]]);
  assert.deepEqual(workoutHistory(data, current.id, { ...original, equipment_id: data.equipment[1].id })
    .map(({ sets }) => sets[0].weight), [100]);
  const oldTriceps = current.actions.find((a) => a.cable_definition_id === old);
  assert.equal(workoutHistory(data, current.id, oldTriceps)[0].sets[0].weight, 21);
  assert.deepEqual(workoutHistory(data, current.id, { ...oldTriceps, cable_definition_id: stock }), []);
  assert.throws(() => addCableDefinition(data, { id: 'new-id', name: '直杆弯举', part: 'biceps' }), /同名/);
  assert.throws(() => addCableDefinition(data, { id: collision, name: '新名字', part: 'biceps' }), /同名/);
  assert.throws(() => addCableDefinition(data, { id: 'new-id', name: ' Bayesian Curl ', part: 'biceps' }), /同名/);

  const repacked = await unpack(await pack({ data, media }), async () => {});
  assert.deepEqual(repacked.data, data);
  assert.deepEqual(new Uint8Array(await repacked.media.get('media/synthetic-cable.png').arrayBuffer()),
    new Uint8Array(await media.get('media/synthetic-cable.png').arrayBuffer()));
  setCableNotes(data, old, '只改旧备注');
  setCableNotes(data, old, '');
  const afterEdit = await unpack(await pack({ data, media }), async () => {});
  assert.deepEqual(afterEdit.data.cable_definitions, repacked.data.cable_definitions);
  assert.deepEqual(afterEdit.data.workouts, repacked.data.workouts);
  assert.deepEqual(afterEdit.data.cable_metadata.find(row=>row.definition_id===old),
    { definition_id:old, notes:'', image:'media/synthetic-cable.png' });
  assert.ok(afterEdit.media.has('media/synthetic-cable.png'));
});

test('concrete station notes stay independent across names, edits, historical deletion and backup', async () => {
  const {data,media}=fixture(), id='cable-face-pull', generic=genericCableStation.id;
  Object.assign(data.equipment[1], {brand:'X'});
  const read=(station, def=id)=>cableNoteScopes(data,station,def);
  setCableNotes(data,id,' 共用\r\n技巧 ');
  setCableStationNotes(data,'a',id,' 七格\n慢放 ');
  setCableStationNotes(data,'b',id,'三格');
  assert.deepEqual(read('a'),{station:' 七格\n慢放 ',shared:' 共用\r\n技巧 '});
  assert.equal(read('a','cable-row-single-arm').station,'');
  assert.equal(read('b').station,'三格');
  assert.equal(read(generic).station,'');
  for (const target of [generic,'missing']) assert.throws(()=>setCableStationNotes(data,target,id,'x'));
  assert.throws(()=>setCableStationNotes(data,'a','missing','x'));
  setCableStationNotes(data,'a',id,' ');
  assert.equal(read('a').shared,' 共用\r\n技巧 ');
  assert.equal(read('b').station,'三格');
  setCableStationNotes(data,'b',id,'');
  assert.equal(Object.hasOwn(data,'cable_station_notes'),false);
  setCableStationNotes(data,'a',id,'七格');
  data.cable_station_notes[0].future = { kept: true };
  setCableStationNotes(data,'a',id,'八格');
  assert.deepEqual(data.cable_station_notes[0].future,{kept:true});
  data.equipment[0].name='新名称';
  linkGyms(data,'a',new Set());
  assert.equal(read('a').station,'八格');
  remove(data,'equipment','a');
  data.equipment.push({id:'replacement',type:'cable',name:'新名称',brand:'X'});
  assert.equal(read('replacement').station,'');
  assert.equal(read('a').station,'八格');
  setCableNotes(data,id,'');
  const round=await unpack(await pack({data,media}),async()=>{});
  assert.equal(round.manifest.counts.cable_station_notes,1);
  assert.deepEqual(round.data,data);
  await assert.rejects(pack({data,media,manifest:{kind:'seed'}}),/初始资源包/);
  const onlyNotes={...empty(),cable_station_notes:data.cable_station_notes};
  assert.equal(canImport({data:onlyNotes,media}),false);
  assert.equal(canImport({data:{...empty(),cable_station_notes:[]},media}),true);
  const row={equipment_id:'a',definition_id:id,notes:'valid'};
  for (const rows of [null,{},[null],[row,row],[{...row,equipment_id:generic}],
    [{...row,equipment_id:'a:b'}],[{...row,definition_id:null}],[{...row,notes:0}],[{...row,notes:'  '}]]) {
    assert.throws(()=>validate({...onlyNotes,cable_station_notes:rows},media));
  }
});
