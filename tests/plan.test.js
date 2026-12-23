import test from 'node:test';
import assert from 'node:assert/strict';
import Ajv from 'ajv';
import { zipSync, unzipSync } from 'fflate';
import { empty, canImport, validate } from '../app/model.js';
import { planCapacity, planItemLabel, primaryIdea, selectIdea, planSelectionKey, pinnedIdea, pinIdea, planPinKey } from '../app/plan-model.js';
import { pack, unpack } from '../app/archive.js';
import { schema } from '../app/schema.js';
import { fixture } from './fixture.js';
const direction = (id,part) => ({id,name:'方向 '+id,part,extension:{demo:true}});
const item = (id,parts) => ({id,kind:'strength',warmup_sets:1,work_sets:3,directions:parts.map((p,i)=>direction('o'+i,p))});
const plan = () => [{id:'p',name:'合成思路',cycle_days:9,days:[{id:'d',name:'自由名称',items:[
  item('a',['chest','chest']),item('b',['quads','hamstrings']),{id:'c',name:'有氧项目',kind:'cardio',minutes:20}
]}]}];
test('each abstract slot is counted once; conditionals share one formal-set budget',()=>{
  const c=planCapacity(plan()[0].days);
  assert.deepEqual([c.working,c.warmup,c.minutes],[6,2,20]);
  assert.deepEqual([...c.parts],[['chest',3]]);assert.deepEqual([...c.choices],[['hamstrings|quads',3]]);
});
test('conditioning and cardio count independent minutes, retain stable identities and only accept positive integers',async()=>{
  const s=fixture();s.data.training_ideas=plan();
  const day=s.data.training_ideas[0].days[0], timed={kind:'conditioning',name:'合成间歇',id:'timed',minutes:12,future:{keep:true}};
  day.items.push(timed);
  const valid=new Ajv().compile(schema);
  assert(valid(s.data));validate(s.data,s.media);
  const c=planCapacity([day]);
  assert.deepEqual([c.working,c.warmup,c.minutes,c.conditioningMinutes],[6,2,20,12]);
  assert.deepEqual([...c.parts],[['chest',3]]);assert.deepEqual([...c.choices],[['hamstrings|quads',3]]);
  const a=await unpack(await pack(s),async()=>{});
  assert.deepEqual(a.data,s.data);assert.deepEqual((await unpack(await pack(a),async()=>{})).data,s.data);
  assert.deepEqual(await a.media.get('media/sample.png').arrayBuffer(),await s.media.get('media/sample.png').arrayBuffer());
  for(const bad of [{minutes:0},{minutes:1.1},{minutes:'12'},{minutes:10000},{name:' '},{directions:[]},{work_sets:0},{kind:'other'},{kind:['conditioning']}]){
    day.items[3]={...timed,...bad};assert.throws(()=>validate(s.data,s.media));assert(!valid(s.data));
  }
  day.items=[timed,{...timed,id:'extra'}];
  const only=planCapacity([day]);assert.deepEqual([only.working,only.warmup,only.minutes,only.conditioningMinutes,only.parts.size,only.choices.size],[0,0,0,24,0,0]);
  assert.equal(planCapacity([]).conditioningMinutes,0);
});
test('private ideas-only library blocks initial import; archive validates optional count and keeps old-v8 extension fields',async()=>{
  const snapshot=fixture();snapshot.data.training_ideas=plan();
  const media=new Map();assert.equal(canImport({data:{...empty(),training_ideas:plan()},media}),false);
  for(const data of [empty(),{...empty(),training_ideas:[]}])assert(canImport({data,media}));
  const file=await pack(snapshot),read=f=>unpack(f,async()=>{});
  const restored=await read(file);
  assert.deepEqual(restored.data,snapshot.data);
  assert.deepEqual(await restored.media.get('media/sample.png').arrayBuffer(),await snapshot.media.get('media/sample.png').arrayBuffer());
  assert.equal(restored.manifest.counts.training_ideas,1);
  assert.deepEqual((await read(await pack(restored))).data,snapshot.data);
  assert(new Ajv().validate(schema,snapshot.data));
  await assert.rejects(pack({...snapshot,manifest:{kind:'seed'}}));
  const files=unzipSync(new Uint8Array(await file.arrayBuffer()));
  const manifest=JSON.parse(new TextDecoder().decode(files['manifest.json']));
  async function withManifest(){files['manifest.json']=new TextEncoder().encode(JSON.stringify(manifest));return read(new Blob([zipSync(files,{level:0})]));}
  delete manifest.counts.training_ideas;assert.deepEqual((await withManifest()).data,snapshot.data);
  manifest.counts.training_ideas=2;await assert.rejects(withManifest(),/数量不符/);
  manifest.counts.training_ideas=1;manifest.kind='seed';await assert.rejects(withManifest(),/初始资源包/);
});
test('malformed ideas reject before commit; old snapshots need no ideas field',()=>{
  const media=new Map();validate(empty(),media);
  for(const replace of [null,{},false,[null],new Array(2)])assert.throws(()=>validate({...empty(),training_ideas:replace},media));
  for(const mutate of [
    p=>p.push({...p[0]}),p=>p[0].cycle_days=0,p=>p[0].cycle_days=2.5,p=>p[0].name=' ',
    p=>p[0].days.push(p[0].days[0]),p=>p[0].days[0].items.push(p[0].days[0].items[0]),
    p=>p[0].days[0].items[0].work_sets=-1,p=>p[0].days[0].items[0].warmup_sets='2',
    p=>p[0].days[0].items[0].directions=[],p=>p[0].days[0].items[0].directions[1].id='o0',
    p=>p[0].days[0].items[0].directions[0].part='toString',p=>p[0].days[0].items[2].minutes=0,
    p=>p[0].days[0].items[2].work_sets=1,p=>delete p[0].days[0].items[2].name,
    p=>p[0].days[0].items[0].directions[0].name='  ',
  ]){const p=plan();mutate(p);assert.throws(()=>validate({...empty(),training_ideas:p},media),/思路格式/);}
});

test('optional cycle length and current designation survive ZIP without a default or reordering',async()=>{
  const s=fixture(); const original=plan()[0];
  const flexible={...structuredClone(original),id:'flex',current:false};
  delete flexible.cycle_days;
  s.data.training_ideas=[original,flexible];
  const conforms=new Ajv().compile(schema);
  assert(conforms(s.data));assert.deepEqual(planCapacity(original.days),planCapacity(flexible.days));
  const copy=await unpack(await pack(s),async()=>{});
  assert.deepEqual(copy.data,s.data);
  assert.deepEqual(await copy.media.get('media/sample.png').arrayBuffer(),await s.media.get('media/sample.png').arrayBuffer());
  for(const value of [null,0,-1,0.5,'7',false,10000]){
    const bad=structuredClone(s.data);bad.training_ideas[1].cycle_days=value;
    assert.equal(conforms(bad),false);assert.throws(()=>validate(bad,s.media));
  }
  // #98 accepted these generic fields and unrelated values in previously unclaimed namespaces.
  for (const historic of [false,true,null,{untouched:'old'}]) {
    const data=structuredClone(s.data);for(const idea of data.training_ideas)idea.current=historic;
    data[planSelectionKey]={future:'opaque'};validate(data,s.media);
    selectIdea(data,'flex');assert.equal(primaryIdea(data).id,'flex');
    assert.deepEqual(data[planSelectionKey],{future:'opaque'});
    const newCopy=(await unpack(await pack({...s,data}),async()=>{})).data;
    assert.deepEqual(newCopy,data);assert.deepEqual(newCopy.training_ideas.map(i=>i.current),[historic,historic]);
    const selection=newCopy[planSelectionKey+'_'];selection.future='keep';selectIdea(newCopy,'p');
    assert.equal(primaryIdea(newCopy).id,'p');assert.equal(selection.future,'keep');
    newCopy.training_ideas.shift();assert.equal(primaryIdea(newCopy).id,'flex'); // deletion in an older editor
  }
});

test('the ordered peer actions are the only strength label; a released redundant name stays opaque',async()=>{
  const snapshot=fixture();snapshot.data.training_ideas=plan();
  const [first,,cardio]=snapshot.data.training_ideas[0].days[0].items;
  assert(!Object.hasOwn(first,'name'));
  assert.equal(planItemLabel(first),'方向 o0 / 方向 o1');
  assert.equal(planItemLabel(cardio),cardio.name);
  first.name='旧的独立称谓';first.directions[0].name='新动作';
  assert.equal(planItemLabel(first),'新动作 / 方向 o1');
  const restored=await unpack(await pack(snapshot),async()=>{});
  assert.deepEqual(restored.data,snapshot.data);
  assert.deepEqual(await restored.media.get('media/sample.png').arrayBuffer(),await snapshot.media.get('media/sample.png').arrayBuffer());
});

test('one optional pin survives backup and remains separate from selection and physical idea order',async()=>{
  const s=fixture(),data=s.data;
  const a=plan()[0], b={...structuredClone(a),id:'b'}, c={...structuredClone(a),id:'c'};
  data.training_ideas=[a,b,c];
  const original=structuredClone(data.training_ideas);
  assert.equal(pinnedIdea(data),undefined);
  data[planPinKey]={future:'opaque'};
  pinIdea(data,'b');selectIdea(data,'c');
  const slot=planPinKey+'_';
  data[slot].future={keep:[1,2]};
  assert.equal(pinnedIdea(data).id,'b');assert.equal(primaryIdea(data).id,'c');
  const read=await unpack(await pack(s),async()=>{});
  assert.deepEqual(read.data,data);assert.deepEqual(read.data.training_ideas,original);
  assert.equal(pinnedIdea(read.data).id,'b');
  pinIdea(data,a.id);assert.equal(pinnedIdea(data).id,a.id);assert.equal(primaryIdea(data).id,'c');
  data.training_ideas.shift();assert.equal(pinnedIdea(data),undefined); // deletion by older editor
  pinIdea(data,null);assert.deepEqual(data[slot].future,{keep:[1,2]});assert.equal(data[slot].id,null);
  assert.deepEqual(data[planPinKey],{future:'opaque'});
  const clean=empty();pinIdea(clean,null);assert.deepEqual(clean,empty());
  pinIdea(clean,'missing');assert(!canImport({data:clean,media:new Map()}));
  await assert.rejects(pack({data:clean,media:new Map(),manifest:{kind:'seed'}}),/初始资源包/);
  pinIdea(clean,null);assert.deepEqual(clean,empty());
});
