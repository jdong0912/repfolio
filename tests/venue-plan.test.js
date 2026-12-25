import test from 'node:test';
import assert from 'node:assert/strict';
import Ajv from 'ajv';
import { zipSync, unzipSync } from 'fflate';
import { empty, canImport, validate, remove, linkEquipment } from '../app/model.js';
import { venuePlanCandidates, venueCandidateSnapshot, venueCandidateState, venuePlanTotals, ideaDayIssue, draftVenueIdea, completeVenueDraft } from '../app/venue-plan-model.js';
import { genericCableStation } from '../app/cable-catalog.js';
import { pack, unpack, estimateArchive } from '../app/archive.js';
import { schema } from '../app/schema.js';

function sample() {
  const data = {...empty(),future:{keep:42},gyms:[{id:'g',name:'甲馆'},{id:'h',name:'乙馆'}],
    equipment:[{id:'e',type:'equipment',name:'推胸',default_action_id:'a'},{id:'f',type:'equipment',name:'划船',default_action_id:'b'},
      {id:'c',type:'cable',name:'甲绳索'},{id:'d',type:'cable',name:'乙绳索'}],
    gym_equipment:[{gym_id:'g',equipment_id:'e'},{gym_id:'g',equipment_id:'c'},{gym_id:'h',equipment_id:'f'},{gym_id:'h',equipment_id:'d'}],
    actions:[{id:'a',equipment_id:'e',variant:'正握',muscle_tags:['chest']},
      {id:'a2',equipment_id:'e',variant:'对握',muscle_tags:['chest']},{id:'b',equipment_id:'f',variant:'',muscle_tags:['back']},
      {id:'free',equipment_id:null,type:'dumbbell',name:'通用哑铃',muscle_tags:['chest']}],
  };
  const directory = venuePlanCandidates(data, 'g');
  const targets = [...directory.values()].filter(x => ['a','a2','free'].includes(x.action.id) || x.row.equipment?.id === 'c');
  const cable = targets.find(x=>x.row.equipment?.id==='c');
  const candidates = targets.filter(x=>['a','a2','free'].includes(x.action.id)).map(({row,action})=>venueCandidateSnapshot(row,action));
  data.training_plans=[{id:'plan',name:'合成方案',gym_id:'g',gym_name:'甲馆',items:[
    {id:'item',warmup_sets:2,work_sets:3,candidates,opaque:{keep:true}},
    {id:'item2',warmup_sets:0,work_sets:1,candidates:[venueCandidateSnapshot(cable.row,cable.action)]},
  ], extension:'保持'}];
  return {data,media:new Map()};
}

test('venue scope preserves standalone and concrete station identity; count alternatives once',()=>{
  const {data,media}=sample();
  validate(data,media);
  const plan=data.training_plans[0], gym=venuePlanCandidates(data,'g'), all=venuePlanCandidates(data,null);
  const owners = map=>new Set([...map.values()].map(x=>x.row.equipment?.id ?? null));
  assert.deepEqual(owners(gym),new Set(['e','c',null]));
  assert.deepEqual(owners(all),new Set(['e','f','c','d',genericCableStation.id,null]));
  assert.deepEqual(owners(venuePlanCandidates(data,'missing')),new Set([null]));
  assert.deepEqual(venuePlanTotals(plan),{working:4,warmup:2});
  const frozen=structuredClone(plan);
  const candidate=plan.items[0].candidates.find(c=>c.action_id==='a');
  data.equipment.find(e=>e.id==='e').name='新名称';
  assert.equal(venueCandidateState(data,plan,candidate).name,'新名称');
  linkEquipment(data,'g',new Set(['c']));
  assert.equal(venueCandidateState(data,plan,candidate).status,'不再属于本馆');
  assert.equal(venueCandidateState(data,{...plan,gym_id:null,gym_name:''},candidate).status,'');
  remove(data,'equipment','e'); remove(data,'gyms','g');
  assert.deepEqual(venueCandidateState(data,plan,candidate),{name:'推胸',use:'正握',status:'动作已不可用'});
  validate(data,media);assert.deepEqual(plan,frozen);
});

test('venue plan validation, private import guard, and exact ZIP preservation including missing optional count',async()=>{
  const {data,media}=sample(), conforms=new Ajv().compile(schema), plan=data.training_plans[0];
  assert(conforms(data),JSON.stringify(conforms.errors));
  const only={...empty(),training_plans:[{id:'empty',name:'空方案',gym_id:null,gym_name:'',items:[]}]};
  assert(!canImport({data:only,media})); assert(canImport({data:{...empty(),training_plans:[]},media}));
  for(const mutate of [
    p=>p.name=' ',p=>p.name='a'.repeat(161),p=>delete p.gym_id,p=>p.gym_id=null,p=>p.gym_name='',p=>p.items[0].work_sets=10000,
    p=>p.items[0].warmup_sets=0.5,p=>p.items[0].candidates=[],p=>p.items[0].candidates[0].action_id=null,
    p=>p.items[0].candidates[0].type='toString',
  ]) {
    const bad=structuredClone(data);mutate(bad.training_plans[0]);
    assert.throws(()=>validate(bad,media),/训练方案格式/);
    assert(!conforms(bad),JSON.stringify(bad.training_plans));
  }
  for(const mutate of [p=>p.items.push({...p.items[0]}), p=>p.items[0].candidates.push({...p.items[0].candidates[0],id:'different'})]){
    const bad=structuredClone(data);mutate(bad.training_plans[0]);assert.throws(()=>validate(bad,media),/训练方案格式/);
  }
  const file=await pack({data,media}),read=blob=>unpack(blob,async()=>{});
  assert.equal(estimateArchive({data,media}).total,file.size);
  const recovered=await read(file);
  assert.deepEqual(recovered.data,data);assert.equal(recovered.manifest.counts.training_plans,1);
  await assert.rejects(pack({data,media,manifest:{kind:'seed'}}),/初始资源包/);
  const files=unzipSync(new Uint8Array(await file.arrayBuffer()));
  const manifest=JSON.parse(new TextDecoder().decode(files['manifest.json']));
  async function modified(){files['manifest.json']=new TextEncoder().encode(JSON.stringify(manifest));return read(new Blob([zipSync(files,{level:0})]));}
  delete manifest.counts.training_plans;
  const older=await modified();assert.deepEqual(older.data,data);
  assert.equal((await read(await pack(older))).manifest.counts.training_plans,1);
  manifest.counts.training_plans=2;await assert.rejects(modified(),/训练方案数量不符/);
  manifest.counts.training_plans=1;manifest.kind='seed';await assert.rejects(modified(),/初始资源包/);
});


test('one-time idea draft copies strength order and counts, but never source identity or bindings',()=>{
  const {data,media}=sample();
  const day={id:'day',name:'力量',items:[
    {id:'source-a',kind:'strength',directions:[{id:'d1',name:'平推',part:'chest'},{id:'d2',name:'夹胸',part:'chest'}],warmup_sets:2,work_sets:3},
    {id:'source-b',kind:'strength',directions:[{id:'d3',name:'背',part:'back'}],warmup_sets:0,work_sets:1},
  ]};
  data.training_ideas=[{id:'source-idea',name:'思路',days:[day]}];
  const before=structuredClone(data);
  const {plan,references}=draftVenueIdea(data,'source-idea',structuredClone(day),'  新方案  ','g');
  assert.deepEqual(data,before);assert.deepEqual(references,['平推 / 夹胸','背']);
  assert.deepEqual(plan.items.map(({warmup_sets,work_sets,candidates})=>({warmup_sets,work_sets,candidates})),[
    {warmup_sets:2,work_sets:3,candidates:[]},{warmup_sets:0,work_sets:1,candidates:[]},
  ]);
  assert.equal(plan.name,'新方案');
  assert.notEqual(plan.items[0].id,'source-a');
  assert.throws(()=>completeVenueDraft(data,plan),/全部训练项/);
  const scoped=[...venuePlanCandidates(data,'g').values()];
  const movement=id=>{const {row,action}=scoped.find(x=>x.action.id===id);return venueCandidateSnapshot(row,action);};
  // User chooses concrete actions freely, including deliberately nonmatching
  // concept descriptors; OR never multiplies the shared formal set count.
  plan.items[0].candidates=[movement('a'),movement('a2')];
  plan.items[1].candidates=[movement('free')];
  plan.items[1].work_sets=9999;
  const saved=completeVenueDraft(data,plan);
  assert.deepEqual(venuePlanTotals(saved),{working:10002,warmup:2});
  assert.deepEqual(Object.keys(saved).sort(),['gym_id','gym_name','id','items','name']);
  for(const item of saved.items)assert.deepEqual(Object.keys(item).sort(),['candidates','id','warmup_sets','work_sets']);
  data.training_ideas=[]; // source deleted after continue; detached draft remains valid
  assert.deepEqual(completeVenueDraft(data,plan),saved);
  plan.items[0].work_sets=0;assert.equal(saved.items[0].work_sets,3);
  assert.throws(()=>completeVenueDraft(data,{...plan,items:[]}),/全部训练项/);
  const dup=structuredClone(plan);dup.items[0].candidates.push({...dup.items[0].candidates[0],id:'unique'});
  assert.throws(()=>completeVenueDraft(data,dup),/训练方案格式/);
  const bad=structuredClone(plan);bad.items[0].warmup_sets=10000;
  assert.throws(()=>completeVenueDraft(data,bad),/训练方案格式/);
  linkEquipment(data,'g',new Set(['c']));
  assert.throws(()=>completeVenueDraft(data,plan),/候选动作已更新/);
  assert.deepEqual(completeVenueDraft(data,{...plan,gym_id:null,gym_name:''}).gym_name,'');
  remove(data,'gyms','g');assert.throws(()=>completeVenueDraft(data,plan),/健身房已删除/);
  assert.equal(data.training_plans.length,1);validate(data,media);
});

test('empty, mixed, timed, invalid or stale idea days cannot silently create a partial draft',()=>{
  const {data}=sample(), strength={id:'s',kind:'strength',directions:[{id:'ref',name:'动作',part:'back'}],warmup_sets:0,work_sets:0};
  const timed={id:'t',kind:'conditioning',name:'心肺',minutes:30};
  const day={id:'day',name:'日',items:[strength]};
  data.training_ideas=[{id:'i',name:'思路',days:[day]}];
  assert.equal(ideaDayIssue(day),'');
  for(const [items,message] of [
    [[],/还没有训练项/],[[timed],/按时长计量/],[[strength,timed],/按时长计量/],
    [[{...timed,kind:'cardio'}],/按时长计量/],
    [[{...strength,work_sets:-1}],/格式无效/],[[{...strength,directions:[]}],/格式无效/],[[{...strength,kind:'unknown'}],/格式无效/],
  ]){
    day.items=items;
    assert.match(ideaDayIssue(day),message);
    assert.throws(()=>draftVenueIdea(data,'i',structuredClone(day),'方案',null),message);
  }
  day.items=[strength];const stale=structuredClone(day);day.items[0].work_sets=2;
  assert.throws(()=>draftVenueIdea(data,'i',stale,'方案',null),/训练日已更新/);
  assert.throws(()=>draftVenueIdea(data,'missing',day,'方案',null),/训练日已更新/);
  assert.throws(()=>draftVenueIdea(data,'i',day,'方案','missing'),/健身房已删除/);
  assert.throws(()=>draftVenueIdea(data,'i',day,'   ',null),/方案名称/);
  const fresh=draftVenueIdea(data,'i',structuredClone(day),'方案',null);assert.equal(fresh.plan.items[0].work_sets,2);
  assert.equal(fresh.plan.gym_id,null);assert.equal(fresh.plan.gym_name,'');
});
