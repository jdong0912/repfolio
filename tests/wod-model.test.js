import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import Ajv from 'ajv';
import { unzipSync, zipSync } from 'fflate';
import { empty, validate, canImport } from '../app/model.js';
import { pack, unpack, estimateArchive } from '../app/archive.js';
import { schema } from '../app/schema.js';
import { fingerprint } from '../app/zip-store.js';
import { hiitExercises, saveExercise, deleteExercise } from '../app/hiit-model.js';
import { allWods, newWod, newStage, makeExerciseRef, resolveExerciseRef, summarizeWod, saveWod, deleteWod, cloneWod, stageSegments, stagePreview, UnsupportedWodFormat } from '../app/wod-model.js';

const media = new Map();
const read = file => unpack(file, async () => {});
const fixture = () => {
  const data = empty(), wod = newWod();
  wod.name = 'Synthetic intervals';
  const exercises = hiitExercises(data);
  Object.assign(wod.stages[0],{on_s:40,off_s:20});
  wod.stages[0].exercises = exercises.slice(0, 4).map(makeExerciseRef);
  wod.stages.push({ ...newStage(), on_s:40,off_s:20,exercises:Array.from({length:4},()=>makeExerciseRef(exercises[4])) });
  return { data, wod };
};

test('new and added Stages start with explicit independent 40/20 timing', () => {
  const wod = newWod(), first = wod.stages[0];
  assert.deepEqual([first.on_s, first.off_s], [40,20]);
  first.on_s = 25; first.off_s = 0;
  const added = newStage(), other = newWod().stages[0];
  assert.deepEqual([added.on_s,added.off_s,other.on_s,other.off_s], [40,20,40,20]);
  assert.deepEqual([first.on_s,first.off_s], [25,0]);
  assert.notEqual(added.id, first.id);
});

test('WOD timing counts ordered action instances, transition replacement, and finite or manual rest', () => {
  const { wod } = fixture();
  assert.deepEqual(summarizeWod(wod), { stage_count:2, segment_count:8, cycle_s:500, total_s:null, manual_intercycle_rest:true });
  wod.cycles = 3;
  wod.cycle_rest_s = 90;
  assert.equal(summarizeWod(wod).total_s, 1680);
  wod.stages[1].on_s = 30;
  wod.stages[1].off_s = 0;
  assert.deepEqual(summarizeWod(wod), { stage_count:2, segment_count:8, cycle_s:400, total_s:1380, manual_intercycle_rest:false });
  wod.cycle_rest_s = null;
  assert.equal(summarizeWod(wod).total_s,null);
  wod.cycles = 1;
  assert.equal(summarizeWod(wod).total_s,400);
  assert.equal(summarizeWod(wod).manual_intercycle_rest,false);
  wod.stages = [{...newStage(),on_s:1,off_s:3600,exercises:wod.stages[0].exercises.slice(0,1)}];
  assert.equal(summarizeWod(wod).total_s,1,'one work segment with no trailing rest');
});

test('three four-action 40/20 Stages with 60s gaps: one cycle 13 minutes, two cycles 27 minutes', () => {
  const {data} = fixture(), wod = newWod(), exercise=hiitExercises(data)[0];
  wod.stages.push(newStage(),newStage());
  for(const stage of wod.stages)stage.exercises=Array.from({length:4},()=>makeExerciseRef(exercise));
  assert.equal(summarizeWod(wod).cycle_s,780);assert.equal(summarizeWod(wod).total_s,null);
  wod.cycles=2;assert.equal(summarizeWod(wod).total_s,null);
  wod.cycle_rest_s=60;assert.equal(summarizeWod(wod).cycle_s,780);assert.equal(summarizeWod(wod).total_s,1620);
  wod.cycles=1;assert.equal(summarizeWod(wod).total_s,780);
});

test('private WODs are lazy, save ordered instance IDs with duplicates, preserve extensions and clone independently', () => {
  const { data, wod } = fixture();
  assert.deepEqual(allWods(data),[]);
  assert.deepEqual(data,empty());
  const same = {...wod.stages[0].exercises[0], id: 'repeated-exercise'};
  wod.stages[0].exercises.push(same);
  wod.future = { keep:7 };
  wod.stages[0].future = {keep:8};
  wod.stages[0].exercises[0].future = {keep:9};
  const saved = saveWod(data,wod);
  assert.deepEqual(saved,wod);
  assert.equal(Object.hasOwn(data,'hiit_exercises'),false,'WOD does not materialize exercise projection');
  assert(!canImport({data,media}));
  // Editing shallow forms cannot discard opaque fields, ID or the source record.
  const {future, ...edited} = structuredClone(wod);
  delete edited.stages[0].future;
  delete edited.stages[0].exercises[0].future;
  edited.stages[0].exercises.reverse();
  edited.name='  改名  ';
  const modified = saveWod(data,edited);
  assert.equal(modified.name,'改名');
  assert.deepEqual(modified.future,{keep:7});
  assert.deepEqual(modified.stages[0].future,{keep:8});
  assert.deepEqual(modified.stages[0].exercises.at(-1).future,{keep:9});
  const clone = cloneWod(modified);
  const keys = a => [a.id,...a.stages.flatMap(s=>[s.id,...s.exercises.map(e=>e.id)])];
  assert(keys(modified).every(k=>!keys(clone).includes(k)));
  assert.deepEqual(clone.stages.map(s=>s.exercises.map(e=>e.exercise_id)),modified.stages.map(s=>s.exercises.map(e=>e.exercise_id)));
  clone.stages.reverse();
  assert.notDeepEqual(clone.stages[0].exercises,modified.stages[0].exercises);
  saveWod(data,clone);
  deleteWod(data,modified.id);
  assert.deepEqual(data.hiit_wods,[clone]);
  deleteWod(data,clone.id);
  assert(!Object.hasOwn(data,'hiit_wods'));
  assert.deepEqual(data,empty());
  assert(canImport({data,media}));
});

test('renamed targets resolve live; deleted target remains stale and same-name replacements never rebind', () => {
  const {data,wod}=fixture();
  const ref = wod.stages[0].exercises[0];
  saveWod(data,wod);
  saveExercise(data,{id:ref.exercise_id,name:'我的划船机'});
  assert.equal(resolveExerciseRef(data,ref).name,'我的划船机');
  deleteExercise(data,ref.exercise_id);
  saveExercise(data,{id:'replacement',name:ref.name});
  assert.equal(resolveExerciseRef(data,ref),null);
  assert.deepEqual(data.hiit_wods,[wod]);
  saveWod(data,cloneWod(wod));
  validate(data,media);
});

test('WOD schema validates plans before commit, including malformed timing, missing references and empty stages', () => {
  const {data,wod}=fixture(), conforms = new Ajv().compile(schema);
  assert(conforms({...data,hiit_wods:[wod]}));
  for (const alter of [d=>d.name=' ',d=>d.stages[0].on_s=null,d=>d.stages[0].off_s=-1,d=>d.stage_rest_s=3601,d=>d.cycles=100,d=>d.cycle_rest_s='manual',
    d=>d.stages=[],d=>d.stages[0].on_s=1.5,d=>d.stages[0].off_s=undefined,d=>d.stages[0].on_s=0,
    d=>d.stages[0].exercises=[],d=>d.stages[0].exercises[0].exercise_id='bad/path',d=>d.stages[0].exercises[0].name='',
  ]) {
    const damaged = structuredClone(wod);alter(damaged);
    const invalid={...data,hiit_wods:[damaged]};
    assert(!conforms(invalid));
    assert.throws(()=>validate(invalid,media),/WOD 格式/);
    assert.throws(()=>saveWod(data,damaged));
    assert.deepEqual(data,empty());
  }
  for (const invalid of [[wod,wod],[{...wod,stages:[wod.stages[0],wod.stages[0]]}],[{...wod,stages:[{...wod.stages[0],exercises:[wod.stages[0].exercises[0],wod.stages[0].exercises[0]]}]}],null,{}]) {
    assert.throws(()=>validate({...data,hiit_wods:invalid},media),/WOD 格式/);
  }
});

test('private WOD ZIP restores losslessly including stale targets, unknown fields, old reader count omission, and rejects seed/count tampering', async () => {
  const {data,wod}=fixture();
  wod.future={opaque:['abc',42]};
  saveWod(data,wod);
  deleteExercise(data,wod.stages[0].exercises[0].exercise_id);
  const archive = await pack({data,media});
  assert.equal(estimateArchive({data,media}).total,archive.size);
  const recovered = await read(archive);
  assert.deepEqual(recovered.data,data);
  assert.deepEqual((await read(await pack(recovered))).data,data);
  assert.equal(recovered.manifest.counts.hiit_wods,1);
  assert(!canImport(recovered));
  const files = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(new TextDecoder().decode(files['manifest.json']));
  const altered = () => {
    files['manifest.json']=new TextEncoder().encode(JSON.stringify(manifest));
    return read(new Blob([zipSync(files,{level:0})]));
  };
  delete manifest.counts.hiit_wods;
  assert.deepEqual((await altered()).data,data,'v8 opaque extension without count');
  manifest.counts.hiit_wods=0;
  await assert.rejects(altered(),/WOD 数量不符/);
  await assert.rejects(pack({data,media,manifest:{kind:'seed'}}),/初始资源包/);
  const emptyPrivate = {...empty(),hiit_wods:[]};
  assert.equal((await read(await pack({data:emptyPrivate,media}))).manifest.counts.hiit_wods,0);
  assert(canImport({data:emptyPrivate,media}));
  for (const invalid of [null, {}, false]) assert(!canImport({data:{...empty(),hiit_wods:invalid},media}));
  await assert.rejects(pack({data:emptyPrivate,media,manifest:{kind:'seed'}}),/初始资源包/);
  const older = new Blob([Buffer.from(readFileSync('tests/historical/catalog-v8-first.zip.b64','utf8'),'base64')]);
  const historic=await read(older);
  assert(!Object.hasOwn(historic.data,'hiit_wods'));
  assert.deepEqual(allWods(historic.data),[]);
  assert.deepEqual((await read(await pack(historic))).data,historic.data);
});


test('invalid timing cannot be summarized or saved, repeated selections have independent IDs', () => {
  const {data,wod}=fixture();
  const stage=wod.stages[0];
  const original=stage.exercises[0];
  const added=makeExerciseRef({id:original.exercise_id,name:original.name});
  assert.notEqual(added.id,original.id);
  assert.equal(added.exercise_id,original.exercise_id);
  stage.exercises.splice(1,0,added);
  assert.equal(stageSegments(stage),5);assert.equal(stagePreview(stage).length,4);
  stage.on_s=null;
  assert.throws(()=>summarizeWod(wod),/WOD 格式/);
  assert.throws(()=>saveWod(data,wod),/WOD 格式/);
  assert.deepEqual(data,empty());
});

test('retired experimental WOD format rejects validly hashed archives without touching other data', async () => {
  const {data,wod}=fixture();saveWod(data,wod);
  const files=unzipSync(new Uint8Array(await (await pack({data,media})).arrayBuffer()));
  const manifest=JSON.parse(new TextDecoder().decode(files['manifest.json']));
  const raw=JSON.parse(new TextDecoder().decode(files['data/catalog.json']));
  const old=raw.hiit_wods[0];old.work_s=40;old.rest_s=20;
  old.stages=old.stages.map(({on_s,off_s,...s})=>({...s,work_s:on_s,rest_s:off_s,repeats:1}));
  assert.throws(()=>validate({...data,hiit_wods:[old]},media),UnsupportedWodFormat);
  assert(!new Ajv().compile(schema)({...data,hiit_wods:[old]}));
  files['data/catalog.json']=new TextEncoder().encode(JSON.stringify(raw));
  manifest.files['data/catalog.json']=(await fingerprint(new Blob([files['data/catalog.json']]),'data/catalog.json')).sha;
  files['manifest.json']=new TextEncoder().encode(JSON.stringify(manifest));
  await assert.rejects(read(new Blob([zipSync(files,{level:0})])),UnsupportedWodFormat);
  assert.deepEqual(data.hiit_wods,[wod]);
});
