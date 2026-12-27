import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Ajv from 'ajv';
import { unzipSync } from 'fflate';
import { standaloneImageSource } from '../app/catalog-row.js';
import { empty, references, validate } from '../app/model.js';
import { schema } from '../app/schema.js';
import { pack, unpack } from '../app/archive.js';
import { illustrations, illustrationSource, boundIllustration, applyIllustrationBinding } from '../app/illustration-registry.js';
import { hiitExercises, exerciseIcon, saveExercise } from '../app/hiit-model.js';

test('illustration lookups are immutable, explicit, and never use catalog names or arbitrary URLs', () => {
  assert.equal(illustrations.length, new Set(illustrations.map(a => a.key)).size);
  assert(Object.isFrozen(illustrations));
  for (const a of illustrations) {
    assert(Object.isFrozen(a));
    assert.equal(illustrationSource(a.key), a.src);
    assert.equal(boundIllustration({ illustration_key: a.key, name: 'other' }), a.src);
  }
  for (const key of [undefined,null,'', '未来', '__proto__', '/hiit-bike.svg', 'https://bad.test/a.svg', '../x.svg', {}, ['rower']]) {
    assert.equal(illustrationSource(key), null);
    assert.equal(boundIllustration({illustration_key:key, name:'划船机'}), null);
    assert.equal(exerciseIcon({illustration_key:key, icon_key:'bike'}), '/hiit-bike.svg');
  }
  assert.equal(boundIllustration({id:'hiit-rower', name:'划船机'}), null);
  assert.equal(exerciseIcon({icon_key:'bike', illustration_key:'rower'}), '/hiit-rower.svg');
});

test('strength drawings remain opt-in and subordinate to photos even when action names match', () => {
  const data = empty();
  const sandbag = { type:'other', name:'负重箭步蹲', image:null };
  assert.equal(boundIllustration(sandbag), null);
  applyIllustrationBinding(sandbag,'sandbag-lunge');
  assert.equal(boundIllustration(sandbag), '/hiit-sandbag-lunge.svg');
  const presets = hiitExercises(data);
  assert.equal(exerciseIcon(presets.find(row => row.icon_key === 'weighted-lunge')), '/hiit-weighted-lunge.svg');
  const photo = new Blob(['synthetic']);
  const media = new Map([['media/sample.png', photo]]);
  const urls = new Map([[photo, 'blob:sample']]);
  const image = row => standaloneImageSource(row, media, urls);
  for (const { key, name, src, character } of illustrations) {
    if (character !== 'kou') continue;
    const row = { type:'other', name };
    assert.equal(image(row), './icon-other.svg');
    assert(!presets.some(exercise => exercise.icon_key === key));
    applyIllustrationBinding(row, key);
    assert.equal(image(row), src);
    assert.equal(image({ ...row, image:'media/sample.png' }), 'blob:sample');
    applyIllustrationBinding(row, null);
    assert.deepEqual(row, { type:'other', name });
  }
});

test('binding changes never rewrite preset identity, photo references, or unknown unrelated fields', () => {
  const data = empty();
  const before = structuredClone(data);
  const row = hiitExercises(data).find(r => r.id === 'hiit-bike');
  assert.throws(() => saveExercise(data, {...row, illustration_key:'https://bad.test/x.svg'}), /内置插画不存在/);
  assert.deepEqual(data, before);
  const saved = saveExercise(data, {...row, name:'我的双车', image:'media/p.jpg', illustration_key:'rower'});
  assert.equal(saved.icon_key,'bike');
  assert.equal(saved.image,'media/p.jpg');
  assert.equal(saved.illustration_key,'rower');
  saved.future = { keep: true };
  const renamed = saveExercise(data, {id:saved.id, name:'我的滑雪机'});
  assert.equal(renamed.illustration_key,'rower');
  assert.deepEqual(renamed.future,{keep:true});
  assert.equal(renamed.image,'media/p.jpg');
  assert.equal(exerciseIcon(renamed),'/hiit-rower.svg');
  assert.deepEqual(references(data),new Set(['media/p.jpg']));
  const reset = saveExercise(data,{id:saved.id,name:renamed.name,illustration_key:null});
  assert(!Object.hasOwn(reset,'illustration_key'));
  assert.equal(reset.image,'media/p.jpg');
  assert.equal(exerciseIcon(reset),'/hiit-bike.svg');
  const unbound = saveExercise(data,{id:saved.id,name:reset.name,image:null});
  assert.deepEqual(references(data),new Set());
  assert.equal(exerciseIcon(unbound),'/hiit-bike.svg');
});

test('unknown and recognized bindings survive complete v8 ZIP and preserve personal bytes without packaged SVGs', async () => {
  const data = empty();
  const fixture = new Blob([readFileSync('tests/capacity-preview.jpg')], {type:'image/jpeg'});
  const media = new Map([['media/strength.jpg', fixture], ['media/hiit.jpg', fixture]]);
  const preserved = { future: ['binding', '/bad'] };
  data.actions.push(
    {id:'a', type:'dumbbell', name:'动作', muscle_tags:['shoulders'], equipment_id:null, image:'media/strength.jpg', illustration_key:'rower', extra:{keep:true}},
    {id:'b', type:'barbell', name:'另一动作', muscle_tags:['back'], equipment_id:null, illustration_key:preserved},
  );
  saveExercise(data,{id:'h',name:'训练',image:'media/hiit.jpg',illustration_key:'bike'});
  saveExercise(data,{id:'u',name:'未知图标'});
  data.hiit_exercises.find(r => r.id==='u').illustration_key='future-asset';
  const validateSchema = new Ajv().compile(schema);
  assert(validateSchema(data),JSON.stringify(validateSchema.errors));
  validate(data,media);
  const archive = await pack({data,media});
  const contents = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  assert(Object.keys(contents).every(path=>!path.endsWith('.svg')));
  const restored = await unpack(archive, async ()=>{});
  assert.deepEqual(restored.data,data);
  assert.deepEqual(references(restored.data),new Set(media.keys()));
  for (const [path, blob] of media)
    assert.deepEqual(await restored.media.get(path).arrayBuffer(), await blob.arrayBuffer());
  const unknownRow = restored.data.actions.find(r=>r.id==='b');
  assert.equal(boundIllustration(unknownRow),null);
  applyIllustrationBinding(unknownRow,undefined);
  assert.deepEqual(unknownRow.illustration_key,preserved);
  const renamed = saveExercise(restored.data,{id:'u',name:'改名'});
  assert.equal(renamed.illustration_key,'future-asset');
  assert.equal(exerciseIcon(renamed),'/icon-hiit.svg');
  // Explicit reset removes only the binding; an unknown extension can be
  // replaced deliberately, not merely by opening and saving the editor.
  const owned = restored.data.actions.find(r=>r.id==='a');
  assert.throws(()=>applyIllustrationBinding(owned,'../bad.svg'), /内置插画不存在/);
  assert.equal(owned.illustration_key,'rower');
  applyIllustrationBinding(owned,null);
  assert(!Object.hasOwn(owned,'illustration_key'));
  assert.equal(owned.image,'media/strength.jpg');
  assert.deepEqual(owned.extra,{keep:true});
  const next = await unpack(await pack(restored), async ()=>{});
  assert.deepEqual(next.data,restored.data);
  for (const [path, blob] of media)
    assert.deepEqual(await next.media.get(path).arrayBuffer(), await blob.arrayBuffer());
});
