import { check, validateVenuePlans } from './model.js';
import { createWorkout, createWorkoutSet, workoutAction, workoutActionKey } from './workout-model.js';
import { venuePlanCandidates, venueCandidateState } from './venue-plan-model.js';

// This index is only a launch-time view; never rewrite a plan or give a
// training record a source-plan relationship. Missing targets stay visible.
export function planTrainingChoices(data, plan) {
  const directory=venuePlanCandidates(data,null);
  const gym=plan.gym_id===null?null:data.gyms.find(g=>g.id===plan.gym_id);
  const missingGym=plan.gym_id!==null&&!gym;
  return {
    gym, missingGym,
    items:plan.items.map(item=>{
      const choices=item.candidates.map(candidate=>{
        const match=directory.get(workoutActionKey(candidate));
        const available=match?.row.type===candidate.type;
        const state=venueCandidateState(data,plan,candidate,directory);
        // A removed gym has its own explicit acknowledgement. A valid gym
        // with a now-unlinked machine requires a deliberate radio choice.
        const outside=available&&!missingGym&&state.status==='不再属于本馆';
        return {candidate,match:available?match:null,available,outside,
          ...state,status:missingGym&&available?'':state.status};
      });
      const eligible=choices.filter(c=>c.available&&!c.outside);
      return {item,choices,defaultId:choices.length===1&&eligible.length===1?eligible[0].candidate.id:null};
    }),
  };
}

// Re-resolve the exact source plan and concrete choices INSIDE the serialized
// write, so a stale preview cannot create a partly valid or modified workout.
export function workoutFromPlan(data,expected,selections,acceptedMissingGym=false,now=new Date()) {
  const plan=data.training_plans?.find(row=>row.id===expected.id);
  check(plan&&JSON.stringify(plan)===JSON.stringify(expected),'训练方案已更新，请重新选择');
  validateVenuePlans([plan]);
  check(plan.items.length>0,'还没有训练项');
  const {gym,missingGym,items}=planTrainingChoices(data,plan);
  check(missingGym===acceptedMissingGym,'健身房已更新，请重新选择');
  check(selections instanceof Map&&selections.size===items.length,'请为全部训练项选择一个动作');
  const w=createWorkout(now);
  w.name=plan.name;
  w.gym_id=gym?.id??null;
  w.gym_name=gym?.name??'';
  for(const {item,choices} of items) {
    const selected=selections.get(item.id);
    const picked=choices.find(c=>c.candidate.id===selected?.id);
    check(picked?.available&&picked.outside===selected.outside,'候选动作已更新，请重新选择');
    const entry=workoutAction(picked.match.row,picked.match.action);
    // An intentional duplicate target in a different training item is a
    // distinct entry, with its own stable ID and its own exact set counts.
    for(const [warmup,count] of [[true,item.warmup_sets],[false,item.work_sets]]) {
      for(let i=0;i<count;i++) {
        const set=createWorkoutSet(entry);
        set.warmup=warmup;
        entry.sets.push(set);
      }
    }
    w.actions.push(entry);
  }
  return w;
}
