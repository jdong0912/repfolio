import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import Ajv from 'ajv';
import { unzipSync, zipSync } from 'fflate';
import { pack, unpack, estimateArchive } from '../app/archive.js';
import { schema } from '../app/schema.js';
import { empty, canImport, references, validate } from '../app/model.js';
import { hiitExercises, filteredExercises, exerciseIcon, saveExercise, deleteExercise } from '../app/hiit-model.js';

const read = file => unpack(file, async () => {});
const bytes = blob => blob.arrayBuffer();
const photo = new Blob([readFileSync('tests/capacity-preview.jpg')], {type: 'image/jpeg'});
const names = ['划船机','滑雪机','单车','Assault Bike','冲刺','壶铃摇摆','Burpee 跳远','Ladder Drill','Wall Ball',
  '单手壶铃仰卧起坐','壶铃 Plank Pull-through','壶铃俄罗斯转体','Skater Jump'];

test('initial HIIT projection has permanent identities and no private writes; normalized substring search and tie sort', () => {
  const data = empty();
  const rows = hiitExercises(data);
  assert.deepEqual(new Set(rows.map(row => row.name)), new Set(names));
  assert.equal(rows.length, 13);
  assert.equal(new Set(rows.map(row => row.id)).size, 13);
  assert.equal(new Set(rows.map(row => row.icon_key)).size, 13);
  assert.deepEqual(hiitExercises(empty()), rows);
  assert(rows.every(row => row.image === null && exerciseIcon(row) === '/icon-hiit.svg'));
  assert.equal(exerciseIcon({icon_key: '__proto__'}), '/icon-hiit.svg');
  assert.equal(exerciseIcon({icon_key: 'future-icon'}), '/icon-hiit.svg');
  assert.deepEqual(data, empty());
  assert(canImport({data, media: new Map()}));
  assert.deepEqual(filteredExercises(data, ' ＡＳＳＡＵＬＴ ').map(row => row.name), ['Assault Bike']);
  assert.deepEqual(filteredExercises(data, 'plank').map(row => row.name), ['壶铃 Plank Pull-through']);
  assert.equal(filteredExercises(data, '壶铃').length, 4);
  assert.deepEqual(filteredExercises(data, 'not present'), []);
  const expected = [...filteredExercises(data).map(row => row.name)];
  const collator = new Intl.Collator('zh-Hans-u-co-pinyin', {sensitivity:'base'});
  assert(expected.every((name,i) => i === 0 || collator.compare(expected[i-1], name) <= 0));
  saveExercise(data, {id:'z', name:'aaa'});
  saveExercise(data, {id:'a', name:'AAA'});
  assert.deepEqual(filteredExercises(data, 'aaa').map(row => row.id), ['a','z']);
});

test('first edit materializes exact defaults; rename preserves identity, photo and opaque fields, deletion is final', () => {
  const data = empty(), original = hiitExercises(data).find(row => row.name === '滑雪机');
  const before = structuredClone(data);
  assert.throws(() => saveExercise(data,{id:'bad',name:'   '}), /动作名称/);
  assert.deepEqual(data,before);
  saveExercise(data, {id:original.id, name:'  滑雪机新名称  ', image:'media/a.jpg'});
  const row = data.hiit_exercises.find(row => row.id === original.id);
  row.future = {keep:42};
  saveExercise(data, {id:row.id, name:'再次更名'});
  assert.deepEqual(data.hiit_exercises.find(row=>row.id===original.id), {
    ...original, name:'再次更名', image:'media/a.jpg', future:{keep:42},
  });
  assert.equal(data.hiit_exercises.length,13);
  assert.equal(hiitExercises(empty()).find(row => row.id === original.id).name, '滑雪机');
  assert(references(data).has('media/a.jpg'));
  saveExercise(data, {id:row.id, name:'再次更名', image:'media/b.jpg'});
  assert.deepEqual(references(data),new Set(['media/b.jpg']));
  saveExercise(data, {id:row.id, name:'再次更名', image:null});
  assert.deepEqual(references(data),new Set());
  for (const item of [...hiitExercises(data)]) deleteExercise(data,item.id);
  assert.deepEqual(hiitExercises(data),[]);
  assert(!canImport({data, media:new Map()}));
  assert.throws(() => deleteExercise(data,original.id),/不存在/);
});

test('HIIT schema and model fail closed on invalid shape, IDs, names, icon keys and media references', () => {
  const media = new Map(), conforms = new Ajv().compile(schema);
  const good = {id:'e', name:'动作', icon_key:'future-icon', image:null, extra:{keep:true}};
  const data = {...empty(),hiit_exercises:[good]};
  assert(conforms(data));validate(data,media);
  assert(conforms({...empty(),hiit_exercises:[]}));
  for (const bad of [null,{},false,[null], [{...good,id:'bad/path'}],[{...good,name:' '}],
    [{...good,name:'a'.repeat(161)}],[{...good,icon_key:'http://bad'}],
    [{...good,image:'https://bad'}],[{id:'e',name:'动作',icon_key:'default'}]]) {
    const broken = {...empty(),hiit_exercises:bad};
    assert.throws(()=>validate(broken,media),/HIIT 动作格式/);
    assert(!conforms(broken),JSON.stringify(bad));
    assert(!canImport({data:broken,media}));
  }
  assert.throws(()=>validate({...data,hiit_exercises:[good,{...good,name:'another'}]},media),/HIIT 动作格式/);
  assert.throws(()=>validate({...data,hiit_exercises:[{...good,image:'media/missing.jpg'}]},media),/图片缺失/);
  assert.throws(()=>validate(data,new Map([['media/orphan.jpg',photo]])),/图片缺失/);
});

test('HIIT custom photos and unknown fields survive full ZIP exactly; zero count and older v8 count omission', async () => {
  const data = {...empty(), future:{nested:[1,2,3]}};
  saveExercise(data,{id:'custom',name:'新动作', image:'media/owned.jpg'});
  data.hiit_exercises.find(row=>row.id==='custom').future={opaque:true};
  const media = new Map([['media/owned.jpg',photo]]);
  const archive = await pack({data,media});
  assert.equal(estimateArchive({data,media}).total,archive.size);
  const recovered = await read(archive);
  assert.deepEqual(recovered.data,data);
  assert.equal(recovered.manifest.counts.hiit_exercises,14);
  assert.deepEqual(await bytes(recovered.media.get('media/owned.jpg')),await bytes(photo));
  assert.deepEqual((await read(await pack(recovered))).data,data);
  const files = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(new TextDecoder().decode(files['manifest.json']));
  const modified = () => {
    files['manifest.json'] = new TextEncoder().encode(JSON.stringify(manifest));
    return read(new Blob([zipSync(files,{level:0})]));
  };
  delete manifest.counts.hiit_exercises;
  assert.deepEqual((await modified()).data,data);
  manifest.counts.hiit_exercises=0;
  await assert.rejects(modified(),/HIIT 动作数量不符/);
  await assert.rejects(pack({data,media,manifest:{kind:'seed'}}),/初始资源包/);
  const customizedEmpty = {...empty(),hiit_exercises:[]};
  const emptyRestored = await read(await pack({data:customizedEmpty,media:new Map()}));
  assert.deepEqual(emptyRestored.data,customizedEmpty);
  assert.equal(emptyRestored.manifest.counts.hiit_exercises,0);
  assert(!canImport(emptyRestored));
  await assert.rejects(pack({...emptyRestored,manifest:{kind:'seed'}}),/初始资源包/);
  const untouched = await read(await pack({data:empty(),media:new Map(),manifest:{kind:'seed'}}));
  assert.deepEqual(untouched.data,empty());
  assert(!Object.hasOwn(untouched.manifest.counts,'hiit_exercises'));
});

test('real immutable historical v8 archive remains unchanged and projects the new default HIIT library', async () => {
  const frozen = Buffer.from(readFileSync('tests/historical/catalog-v8-first.zip.b64','utf8'),'base64');
  const recovered = await read(new Blob([frozen]));
  assert(!Object.hasOwn(recovered.data,'hiit_exercises'));
  assert.equal(hiitExercises(recovered.data).length,13);
  const repacked = await read(await pack(recovered));
  assert.deepEqual(repacked.data,recovered.data);
  assert.deepEqual([...repacked.media.keys()], [...recovered.media.keys()]);
  for (const [path,blob] of recovered.media) assert.deepEqual(await bytes(repacked.media.get(path)),await bytes(blob));
});

test('HIIT-only shared photos stay valid; cross-feature paths cannot masquerade as old-reader-owned photos', () => {
  const path = 'media/shared.jpg', media = new Map([[path, photo]]);
  const entry = {id:'first',name:'一',icon_key:'default',image:path};
  const data = {...empty(),hiit_exercises:[entry,{...entry,id:'second'}]};
  validate(data,media);
  data.gyms.push({id:'gym',name:'测试',cover_image:path});
  assert.throws(()=>validate(data,media),/HIIT 图片不能与其他资料共用同一路径/);
});
