import test from 'node:test';
import assert from 'node:assert/strict';
import { empty, validate, upsert, remove } from '../app/model.js';
import { pack, unpack } from '../app/archive.js';
import {
  validateCandidate, imageBytes, imageDimensions, candidateStatus, appendCandidate,
  maxImageBytes, candidateIdPattern,
} from '../app/inbox-candidate.js';

const receiptTag = '"' + 'a'.repeat(64) + '"';
const differentTag = '"' + 'b'.repeat(64) + '"';
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a1OQAAAAASUVORK5CYII=';
const candidate = (overrides = {}) => ({
  version: 1, id: 'b99c171c-efe3-4b66-aae2-9e83b5665679',
  brand: 'Synthetic', name: '示例器械', model: 'T-1',
  actions: [{ name: '正握', muscle: 'chest' }, { name: '反向飞鸟', muscle: 'shoulders' }],
  image: { mime: 'image/png', base64: png }, ...overrides,
});
const photo = (c = candidate()) => ({
  key: 'media/fixture.png', file: new Blob([imageBytes(c.image)], {type:c.image.mime}),
});
const fixture = () => ({
  data: { ...empty(), future: { key: true },
    gyms: [{ id: 'gym-1', name: '测试馆', city: '北区', future: 'keep' },
      { id: 'gym-2', name: '测试馆', city: '南区' }],
    gym_order: { version: 1, ids: ['gym-2','gym-1'] },
    equipment: [{ id: 'previous', type: 'equipment', brand: 'Original', model: 'M', name: '旧器械',
      default_action_id: 'old-use', image: 'media/old.png', future: 42 }],
    actions: [{ id: 'old-use', equipment_id: 'previous', variant: '平推', notes: '原备注', muscle_tags: ['chest'] }],
    gym_equipment: [{ gym_id: 'gym-1', equipment_id: 'previous', future: true }],
  },
  media: new Map([['media/old.png', photo().file]]),
});

test('wire parser uses the exact equipment vocabulary and normalizes only outer spaces', () => {
  const c = candidate({ brand: ' Synthetic ', model: ' T-1 ', gym: '测试馆' });
  const parsed = validateCandidate(c);
  assert.notEqual(parsed, c);
  assert.equal(parsed.brand, 'Synthetic');
  assert.equal(parsed.model, 'T-1');
  assert.equal(parsed.actions[1].name, '反向飞鸟');
  assert.deepEqual(imageDimensions(imageBytes(parsed.image), parsed.image.mime), { width: 1, height: 1 });
  for (const value of [
    candidate({ version: 2 }), candidate({ id: 'non-uuid' }), candidate({ id: c.id.toUpperCase() }),
    candidate({ model: '' }), candidate({ brand: null }), candidate({ name: 'x'.repeat(121) }),
    candidate({ brand: 'test\u202e' }), candidate({ gym: '' }), candidate({ gym: ['x'] }), candidate({ gym_id: 'gym-1' }),
    candidate({ image: { mime:'image/svg+xml',base64:png } }), candidate({ image: {...c.image,url:'not-allowed'} }),
    candidate({ image:{ mime:'image/jpeg', base64:png } }),
    candidate({ image:{ ...c.image,base64: 'x'.repeat(maxImageBytes * 2) } }),
    candidate({ image:{ ...c.image,base64: png + '\n' } }),
    candidate({ image:{ ...c.image,base64: png.replace(/=$/, 'B') } }),
    candidate({ actions: [] }), candidate({ actions: Array.from({length:9},(_,i)=>({name:String(i),muscle:'back'})) }),
    candidate({ actions: [{name:'row',muscle:'constructor'}] }),
    candidate({ actions: [{name:'row',muscle:'back',id:'injected'}] }),
    candidate({ actions: [{name:'row',muscle:'back'}, {name:'ＲＯＷ',muscle:'back'}] }),
    candidate({ type:'cable' }), candidate({ workouts: [] }), candidate({ notes: 'extra' }),
  ]) assert.throws(() => validateCandidate(value), /候选/);
  const oversized = Buffer.from(png,'base64');
  oversized.writeUInt32BE(1601,16);
  assert.throws(() => validateCandidate(candidate({image:{mime:'image/png',base64:oversized.toString('base64')}})), /候选图片/);
  assert.throws(() => validateCandidate(candidate({image:{mime:'image/png',base64:oversized.subarray(0,20).toString('base64')}})), /候选图片/);
});

test('append is additive, uses local IDs, links only explicitly selected matching local gyms', () => {
  const {data,media} = fixture();
  const before = structuredClone(data), originalImage = media.get('media/old.png');
  const c = candidate({gym:'测试馆'});
  const prepared = { candidate:c, photo:photo(c) };
  assert.deepEqual(candidateStatus(data,c).gymMatches.map(g=>g.id), ['gym-1','gym-2']);
  const imported = appendCandidate(data, media, prepared, {receiptTag,gymId:'gym-2'});
  validate(data,media);
  assert.notEqual(imported,c.id);
  assert.match(imported,candidateIdPattern);
  const eq = data.equipment.at(-1), acts = data.actions.slice(-2);
  assert.equal(eq.id, imported);
  assert.equal(eq.inbox_candidate_id, c.id);
  assert.equal(eq.inbox_candidate_tag, receiptTag);
  assert.equal(eq.default_action_id, acts[0].id);
  assert.equal(eq.image, prepared.photo.key);
  assert.deepEqual(acts.map(({equipment_id,variant,muscle_tags})=>({equipment_id,variant,muscle_tags})),
    [{equipment_id:imported,variant:'正握',muscle_tags:['chest']},
     {equipment_id:imported,variant:'反向飞鸟',muscle_tags:['shoulders']}]);
  assert.deepEqual(data.gym_equipment.at(-1),{equipment_id:imported,gym_id:'gym-2'});
  assert.deepEqual(data.equipment.slice(0,-1), before.equipment);
  assert.deepEqual(data.actions.slice(0,-2), before.actions);
  assert.deepEqual(data.gym_equipment.slice(0,-1), before.gym_equipment);
  assert.deepEqual(data.gyms,before.gyms);
  assert.deepEqual(data.gym_order,before.gym_order);
  assert.deepEqual(data.future,before.future);
  assert.equal(media.get('media/old.png'),originalImage);
  assert.equal(media.get(eq.image),prepared.photo.file);
});

test('no explicit gym choice means no gym link; invalid and changed gym rejected before draft changes', () => {
  let {data,media} = fixture();
  const c = candidate({gym:'测试馆'});
  const prepared = {candidate:c,photo:photo(c)};
  const before = structuredClone(data);
  assert.throws(() => appendCandidate(data,media,prepared,{receiptTag,gymId:'stranger'}), /健身房/);
  assert.deepEqual(data,before);
  data.gyms[0].name = '已改名';
  assert.throws(() => appendCandidate(data,media,prepared,{receiptTag,gymId:'gym-1'}), /健身房/);
  appendCandidate(data, media, prepared, {receiptTag});
  assert.deepEqual(data.gym_equipment,before.gym_equipment);
  ({data,media}=fixture());
  const unrequested = candidate();
  assert.throws(() => appendCandidate(data,media,{candidate:unrequested,photo:photo(unrequested)},{receiptTag,gymId:'gym-2'}), /健身房/);
});

test('brand/model match rejects case, space and width variants; acknowledgement replay survives edits and backup', async () => {
  const {data,media} = fixture();
  const c = candidate();
  const prepared = {candidate:c,photo:photo(c)};
  const equipmentId = appendCandidate(data,media,prepared,{receiptTag});
  const imported = structuredClone(data);
  assert.equal(appendCandidate(data,media,prepared,{receiptTag}),equipmentId);
  assert.deepEqual(data,imported);
  const duplicate = candidate({id:crypto.randomUUID(),brand:' ＳＹＮＴＨＥＴＩＣ ',model:'t-1'});
  assert.equal(candidateStatus(data,duplicate).state,'duplicate');
  assert.throws(() => appendCandidate(data,media,{candidate:duplicate,photo:photo(duplicate)},{receiptTag}), /相同品牌/);
  assert.deepEqual(data,imported);
  upsert(data.equipment,{id:equipmentId,name:'改名',model:'改型号'});
  assert.equal(candidateStatus(data,c,receiptTag).state,'imported');
  const roundTrip = await unpack(await pack({data,media}), async ()=>{});
  assert.deepEqual(roundTrip.data,data);
  assert.deepEqual(await roundTrip.media.get(prepared.photo.key).arrayBuffer(),await prepared.photo.file.arrayBuffer());
  assert.equal(candidateStatus(roundTrip.data,c,receiptTag).state,'imported');
  assert.equal(appendCandidate(roundTrip.data,roundTrip.media,prepared,{receiptTag}),equipmentId);
  remove(roundTrip.data,'equipment',equipmentId);
  assert.equal(candidateStatus(roundTrip.data,c).state,'new');
});

test('real progressive JPEG accepted, unexpected late frame and PNG animation rejected', () => {
  // Generated red 2x3 test image; contains multiple actual progressive scans.
  const jpg = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wgARCAADAAIDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAVAQEBAAAAAAAAAAAAAAAAAAAFBv/aAAwDAQACEAMQAAABigy4/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABBQJ//8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAwEBPwF//8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAgEBPwF//8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQAGPwJ//8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPyF//9oADAMBAAIAAwAAABAH/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAwEBPxB//8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAgEBPxB//8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxB//9k=';
  const original = Buffer.from(jpg,'base64');
  assert.deepEqual(imageDimensions(original,'image/jpeg'),{width:2,height:3});
  validateCandidate(candidate({image:{mime:'image/jpeg',base64:jpg}}));
  const extraFrame = Buffer.from([255,192,0,8,8,0,1,6,65,1]);
  const lateFrame = Buffer.concat([original.subarray(0,-2),extraFrame,original.subarray(-2)]);
  assert.throws(()=>imageDimensions(lateFrame,'image/jpeg'),/候选图片/);
  const bytes = Buffer.from(png,'base64');
  const animation = Buffer.alloc(20);
  animation.writeUInt32BE(8,0);
  animation.write('acTL',4);
  const animated = Buffer.concat([bytes.subarray(0,33),animation,bytes.subarray(33)]);
  assert.throws(()=>imageDimensions(animated,'image/png'),/候选图片/);
});

test('default use may omit its name, with explicit names required for subsequent uses', () => {
  const c = candidate({ actions: [{ muscle:'back' }, { name:'单臂', muscle:'back' }] });
  assert.deepEqual(validateCandidate(c).actions, c.actions);
  const {data,media} = fixture();
  const prepared = {candidate:c,photo:photo(c)};
  const eqId = appendCandidate(data,media,prepared,{receiptTag});
  const [primary, other] = data.actions.filter(action=>action.equipment_id===eqId);
  assert.equal(primary.id,data.equipment.at(-1).default_action_id);
  assert.equal(primary.variant,null);
  assert.deepEqual(primary.muscle_tags,['back']);
  assert.equal(other.variant,'单臂');
  for (const actions of [
    [{muscle:'back'}, {muscle:'back'}],
    [{name:null,muscle:'back'}], [{name:' ',muscle:'back'}],
    [{muscle:'back',notes:'extra'}], [{name:'单臂'}],
    [{name:'单臂',muscle:'back'},{muscle:'back'}],
  ]) assert.throws(()=>validateCandidate(candidate({actions})),/候选/);
});

test('receipt tag binds acknowledgement to immutable content; mismatch or absent tags fail closed', async () => {
  const {data,media} = fixture();
  const c = candidate(), prepared = {candidate:c,photo:photo(c)};
  const before = structuredClone(data);
  for (const invalid of [undefined,null,123,'','W/'+receiptTag,receiptTag.slice(1),'"abc"']) {
    assert.throws(()=>appendCandidate(data,media,prepared,{receiptTag:invalid}),/版本/);
    assert.deepEqual(data,before);
  }
  const eqId = appendCandidate(data,media,prepared,{receiptTag});
  upsert(data.equipment,{id:eqId,name:'改名',brand:'改品牌',model:'改型号'});
  const roundTrip = await unpack(await pack({data,media}),async()=>{});
  assert.deepEqual(roundTrip.data,data);
  const eq = roundTrip.data.equipment.find(e=>e.id===eqId);
  assert.equal(eq.inbox_candidate_id,c.id);
  assert.equal(eq.inbox_candidate_tag,receiptTag);
  const changed = candidate({name:'候选内容已变',model:'其他型号'});
  const baseline = structuredClone(roundTrip.data);
  assert.equal(candidateStatus(roundTrip.data,changed,differentTag).state,'conflict');
  assert.equal(candidateStatus(roundTrip.data,changed).state,'conflict');
  assert.throws(()=>appendCandidate(roundTrip.data,roundTrip.media,{candidate:changed,photo:photo(changed)},{receiptTag:differentTag}),/版本/);
  assert.deepEqual(roundTrip.data,baseline);
  assert.equal(candidateStatus(roundTrip.data,c,receiptTag).state,'imported');
  assert.equal(appendCandidate(roundTrip.data,roundTrip.media,prepared,{receiptTag}),eqId);
  delete eq.inbox_candidate_tag;
  assert.equal(candidateStatus(roundTrip.data,c,receiptTag).state,'conflict');
});

test('cable intake creates only a branded station and preserves shared definitions, notes, media and receipts',async()=>{
  const {cableUses,cableNoteScopes}=await import('../app/cable-catalog.js');
  const {setCableNotes,setCableStationNotes}=await import('../app/model.js');
  const source=candidate({version:2,kind:'cable',gym:'测试馆'});
  delete source.actions;
  for (const overrides of [{actions:[]},{version:1},{kind:'station'},{default_action_id:'x'},{notes:'extra'}])
    assert.throws(()=>validateCandidate({...source,...overrides}),/候选/);
  const {data,media}=fixture(), prepared={candidate:source,photo:photo(source)};
  setCableNotes(data,'cable-lateral-raise','共有备注');
  const previous=structuredClone(data);
  const id=appendCandidate(data,media,prepared,{receiptTag,gymId:'gym-1'});
  const station=data.equipment.at(-1);
  assert.equal(station.type,'cable'); assert(!Object.hasOwn(station,'default_action_id'));
  assert.deepEqual(data.actions,previous.actions); assert.deepEqual(data.cable_metadata,previous.cable_metadata);
  assert.equal(data.cable_definitions,undefined); assert(cableUses(data,station).some(a=>a.notes==='共有备注'));
  assert.deepEqual(data.gym_equipment.at(-1),{gym_id:'gym-1',equipment_id:id});
  setCableStationNotes(data,id,'cable-lateral-raise','合成站位');
  const restored=await unpack(await pack({data,media}),async()=>{});
  assert.deepEqual(restored.data,data); assert.deepEqual(await restored.media.get(station.image).arrayBuffer(),await prepared.photo.file.arrayBuffer());
  assert.deepEqual(cableNoteScopes(restored.data,id,'cable-lateral-raise'),{shared:'共有备注',station:'合成站位'});
  assert.equal(appendCandidate(restored.data,restored.media,prepared,{receiptTag}),id);
  assert.equal(candidateStatus(data,{...source,id:crypto.randomUUID()}).state,'duplicate');
  assert.deepEqual(restored.data,data);
});
