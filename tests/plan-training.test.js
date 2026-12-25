import test from 'node:test';
import assert from 'node:assert/strict';
import { launchFixture } from './plan-training-fixture.js';
import { planTrainingChoices, workoutFromPlan } from '../app/plan-training-model.js';
import { validate } from '../app/model.js';
import { workoutActionKey, localWorkoutDate } from '../app/workout-model.js';
import { pack, unpack } from '../app/archive.js';

function selections(data,plan,id='a1') {
  return new Map(planTrainingChoices(data,plan).items.map(({item,choices,defaultId})=>{
    const picked=choices.find(c=>c.candidate.id===defaultId)||choices.find(c=>c.candidate.action_id===id);
    return [item.id,{id:picked.candidate.id,outside:picked.outside}];
  }));
}
test('plan launch snapshots exactly one candidate per item, never assigns a weight, starts blank timer, and keeps duplicates/zero sets',async()=>{
  const {data,media,manifest}=launchFixture(),plan=data.training_plans[0],before=structuredClone(data);
  const view=planTrainingChoices(data,plan);
  assert.equal(view.items[0].defaultId,plan.items[0].candidates[0].id);
  assert.equal(view.items[1].defaultId,null,'two eligible concrete alternatives require choice');
  assert.equal(view.items[1].choices.find(c=>c.candidate.action_id==='a2').outside,true);
  assert.equal(view.items[1].choices.at(-1).available,false);
  for(const id of ['or-unlinked','or-deleted']){
    const remaining=planTrainingChoices(data,data.training_plans.find(p=>p.id===id)).items[0];
    assert.equal(remaining.choices.length,2);assert.equal(remaining.choices.filter(c=>c.available&&!c.outside).length,1);
    assert.equal(remaining.defaultId,null,'original OR item requires an explicit choice even if only one remains');
  }
  const now=new Date(2026,11,24,23,59);
  const w=workoutFromPlan(data,structuredClone(plan),selections(data,plan),false,now);
  assert.deepEqual(data,before,'pure conversion must not mutate data');
  assert.equal(w.name,plan.name);assert.equal(w.date,localWorkoutDate(now));assert.equal(w.created_at,now.getTime());
  assert.equal(w.gym_id,'g');assert.equal(w.gym_name,'测试馆');assert.equal(w.elapsed_ms,0);assert.equal(w.running_since,null);
  assert(!Object.hasOwn(w,'plan_id'));assert.equal(w.actions.length,5);
  assert.deepEqual(w.actions.map(a=>a.sets.map(s=>s.warmup)),[[true,true,false,false,false],[true,false,false],[false],[],[false]]);
  assert.equal(workoutActionKey(w.actions[0]),workoutActionKey(w.actions[2]));
  assert.notEqual(w.actions[0].id,w.actions[2].id);
  assert(w.actions.every(a=>a.sets.every(s=>s.weight===null&&s.reps===null&&!s.done&&s.unit===a.unit)));
  assert.equal(w.actions[0].image,'media/launch-portrait.png');assert.equal(w.actions.at(-1).equipment_id,'cs');
  const ids=[w.id,...w.actions.flatMap(a=>[a.id,...a.sets.map(s=>s.id)])];
  assert.equal(new Set(ids).size,ids.length);assert(!ids.includes(plan.id));assert(!ids.includes(plan.items[0].id));
  data.workouts.push(w);validate(data,media);
  const imported=await unpack(await pack({data,media,manifest}),async()=>{});
  assert.deepEqual(imported.data,data);
  assert.deepEqual([...imported.media.keys()],[...media.keys()]);
  for(const [key,file] of media)assert.deepEqual(await imported.media.get(key).arrayBuffer(),await file.arrayBuffer());
});

test('launch refuses stale plans/choices, unavailable actions, incomplete selection, empty plans, and a silently lost gym',()=>{
  const {data}=launchFixture(),[p,any,deleted,missing,empty]=data.training_plans,before=structuredClone(p);
  const chosen=selections(data,p);
  assert.throws(()=>workoutFromPlan(data,p,new Map()),/全部训练项/);
  const malformed=structuredClone(data);malformed.training_plans[0].items[0].work_sets=1e9;
  assert.throws(()=>workoutFromPlan(malformed,malformed.training_plans[0],chosen),/训练方案格式/);
  assert.throws(()=>workoutFromPlan(data,empty,new Map()),/没有训练项/);
  assert.throws(()=>workoutFromPlan(data,missing,new Map([[missing.items[0].id,{id:missing.items[0].candidates[0].id,outside:false}]])),/候选动作/);
  assert.throws(()=>workoutFromPlan(data,deleted,selections(data,deleted)),/健身房已更新/);
  assert.equal(workoutFromPlan(data,deleted,selections(data,deleted),true).gym_id,null);
  assert.equal(workoutFromPlan(data,any,selections(data,any)).gym_id,null);
  const outside=selections(data,p,'a2');
  assert.equal(outside.get('i2').outside,true);
  assert.equal(workoutFromPlan(data,p,outside).actions[1].equipment_id,'e2');
  data.gym_equipment.push({gym_id:'g',equipment_id:'e2'});
  assert.throws(()=>workoutFromPlan(data,p,outside),/候选动作/);
  data.actions=data.actions.filter(a=>a.id!=='a1');data.equipment=data.equipment.filter(e=>e.id!=='e1');
  assert.throws(()=>workoutFromPlan(data,p,chosen),/候选动作/);
  p.name='updated';assert.throws(()=>workoutFromPlan(data,before,chosen),/训练方案已更新/);
  assert.equal(data.workouts.length,1);
});
