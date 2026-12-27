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
const iconKeys = new Map([
  ['划船机', 'rower'],
  ['滑雪机', 'ski-erg'],
  ['单车', 'bike'],
  ['Assault Bike', 'assault-bike'],
  ['冲刺', 'sprint'],
  ['壶铃摇摆', 'kettlebell-swing'],
  ['Burpee 跳远', 'burpee-broad-jump'],
  ['Ladder Drill', 'ladder-drill'],
  ['药球投掷', 'wall-ball'],
  ['壶铃单手仰卧起坐', 'single-arm-kettlebell-sit-up'],
  ['壶铃 Plank Pull-through', 'kettlebell-plank-pull-through'],
  ['壶铃俄罗斯转体', 'kettlebell-russian-twist'],
  ['Skater Jump', 'skater-jump'],
  ['农夫行走', 'farmers-walk'],
  ['Box Jump', 'box-jump'],
  ['负重箭步蹲', 'weighted-lunge'],
  ['药球砸地', 'medicine-ball-slam'],
]);

test('initial HIIT projection has permanent identities and no private writes; normalized substring search and tie sort', () => {
  const data = empty();
  const rows = hiitExercises(data);
  assert.deepEqual(new Set(rows.map(row => row.name)), new Set(iconKeys.keys()));
  assert.equal(rows.length, 17);
  assert.equal(new Set(rows.map(row => row.id)).size, 17);
  assert.equal(new Set(rows.map(row => row.icon_key)).size, 17);
  assert.deepEqual(hiitExercises(empty()), rows);
  for (const row of rows) {
    assert.equal(row.image, null);
    assert.equal(row.icon_key, iconKeys.get(row.name));
    assert.equal(row.id, 'hiit-' + row.icon_key);
    assert.equal(exerciseIcon({ ...row, id: 'personal', name: 'renamed' }), '/' + row.id + '.svg');
  }
  assert.equal(exerciseIcon({ id: 'hiit-rower', name: '划船机', icon_key: 'custom' }), '/icon-hiit.svg');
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
  assert.equal(data.hiit_exercises.length,17);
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
  assert.equal(recovered.manifest.counts.hiit_exercises,18);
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
  const customizedEmpty = {...empty(),hiit_exercises:[],hiit_exercise_preset_revision:2};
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
  assert.equal(hiitExercises(recovered.data).length,17);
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

test('v1 HIIT projection adds only the new cohort, skips personal IDs and normalized names, and records exactly once', async () => {
  const personal = {id:'hiit-rower',name:'我的划船机',icon_key:'rower',image:'media/owned.jpg',future:{keep:true}};
  const sameId = {id:'hiit-farmers-walk',name:'自定农夫',icon_key:'custom',image:null};
  const sameName = {id:'mine',name:'ＢＯＸ Jump',icon_key:'custom',image:null};
  const media = new Map([[personal.image,photo]]);
  const before = {...empty(),hiit_exercises:[personal,sameId,sameName],future:{keep:8}};
  const snapshot = structuredClone(before);
  assert.deepEqual(hiitExercises(before).map(row=>row.id),['hiit-rower','hiit-farmers-walk','mine','hiit-weighted-lunge','hiit-medicine-ball-slam']);
  assert.deepEqual(before,snapshot);
  assert.deepEqual((await read(await pack({data:before,media}))).data,snapshot);
  deleteExercise(before,'hiit-weighted-lunge');
  deleteExercise(before,'hiit-medicine-ball-slam');
  assert.equal(before.hiit_exercise_preset_revision,2);
  assert.deepEqual(before.hiit_exercises,[personal,sameId,sameName]);
  assert.equal(hiitExercises(before).length,3);
  saveExercise(before,{id:'mine',name:'改名'});
  assert.deepEqual(hiitExercises(before).map(row=>row.id),['hiit-rower','hiit-farmers-walk','mine']);
  const restored = await read(await pack({data:before,media}));
  assert.deepEqual(restored.data,before);
  assert.deepEqual(await bytes(restored.media.get(personal.image)),await bytes(photo));
  assert.deepEqual(hiitExercises(restored.data),before.hiit_exercises);
  for (const row of [...hiitExercises(restored.data)]) deleteExercise(restored.data,row.id);
  assert.deepEqual(hiitExercises(restored.data),[]);
});
test('explicit old empty directory sees only four additions; newer revision never re-adds them', () => {
  const legacy = {...empty(),hiit_exercises:[]};
  assert.deepEqual(hiitExercises(legacy).map(row=>row.id),['hiit-farmers-walk','hiit-box-jump','hiit-weighted-lunge','hiit-medicine-ball-slam']);
  for (const row of [...hiitExercises(legacy)]) deleteExercise(legacy,row.id);
  assert.deepEqual(hiitExercises(legacy),[]);
  assert.equal(legacy.hiit_exercise_preset_revision,2);
  const future = {...empty(),hiit_exercises:[],hiit_exercise_preset_revision:8};
  saveExercise(future,{id:'custom',name:'动作'});
  assert.equal(future.hiit_exercise_preset_revision,8);
  assert.deepEqual(hiitExercises(future).map(row=>row.id),['custom']);
});
test('HIIT revision must be a positive safe integer associated with an explicit table', () => {
  const conforms = new Ajv().compile(schema);
  for (const data of [{...empty(),hiit_exercise_preset_revision:2}, ...[null,0,1.2,'2',Infinity].map(revision=>({...empty(),hiit_exercises:[],hiit_exercise_preset_revision:revision}))]) {
    assert(!conforms(data));
    assert.throws(()=>validate(data,new Map()),/HIIT 预设版本格式/);
  }
});

test('localizing original Wall Ball changes only its exact default name while preserving custom photo and data', async () => {
  const original = {id:'hiit-wall-ball',name:'Wall Ball',icon_key:'wall-ball',image:'media/owned.jpg',future:{keep:2}};
  const personal = {id:'user-wall',name:'Wall Ball',icon_key:'default',image:null};
  const snapshot = {...empty(),hiit_exercises:[original,personal]};
  assert.deepEqual(hiitExercises(snapshot).slice(0,2),[{...original,name:'药球投掷'},personal]);
  assert.equal(original.name,'Wall Ball');
  const renamed = {...snapshot,hiit_exercises:[{...original,name:'我的药球'}]};
  assert.equal(hiitExercises(renamed)[0].name,'我的药球');
  deleteExercise(snapshot,'hiit-medicine-ball-slam');
  assert.deepEqual(snapshot.hiit_exercises.slice(0,2),[{...original,name:'药球投掷'},personal]);
  assert.equal(snapshot.hiit_exercise_preset_revision,2);
  const media = new Map([[original.image,photo]]);
  const restored = await read(await pack({data:snapshot,media}));
  assert.deepEqual(restored.data,snapshot);
  assert.deepEqual(await bytes(restored.media.get(original.image)),await bytes(photo));
});
