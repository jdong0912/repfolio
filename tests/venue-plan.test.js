import test from 'node:test';
import assert from 'node:assert/strict';
import Ajv from 'ajv';
import { zipSync, unzipSync } from 'fflate';
import { empty, canImport, validate, remove, linkEquipment } from '../app/model.js';
import { venuePlanCandidates, venueCandidateSnapshot, venueCandidateState, venuePlanTotals } from '../app/venue-plan-model.js';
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
