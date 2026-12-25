import { check, displayVariant, newId, validateVenuePlans } from './model.js';
import { query } from './query.js';
import { actionTarget, workoutActionKey } from './workout-model.js';
import { isTimedPlanKind, planItemLabel, validatePlans } from './plan-model.js';

export { validateVenuePlans } from './model.js';

export function venuePlanCandidates(data, gymId) {
  const linked = gymId === null ? null : new Set(data.gyms.some(g => g.id === gymId)
    ? data.gym_equipment.filter(link => link.gym_id === gymId).map(link => link.equipment_id) : []);
  const candidates = new Map();
  for (const row of query(data)) {
    if (linked && row.equipment && !linked.has(row.equipment.id)) continue;
    for (const action of row.actions) candidates.set(workoutActionKey(actionTarget(row, action)), { row, action });
  }
  return candidates;
}

export function venueCandidateSnapshot(row, action) {
  return {
    id: newId(), ...actionTarget(row, action),
    type: row.type, name: row.label, use: displayVariant(action.variant),
  };
}

export function venueCandidateState(data, plan, candidate, directory = venuePlanCandidates(data, null)) {
  const match = directory.get(workoutActionKey(candidate));
  if (!match || match.row.type !== candidate.type) {
    return {name: candidate.name, use: candidate.use, status: '动作已不可用'};
  }
  const outOfGym = plan.gym_id !== null && candidate.equipment_id !== null &&
    !data.gym_equipment.some(link => link.gym_id === plan.gym_id && link.equipment_id === candidate.equipment_id);
  return {name: match.row.label, use: displayVariant(match.action.variant),
    status: outOfGym ? '不再属于本馆' : ''};
}

export const venuePlanTotals = plan => plan.items.reduce((totals, item) => ({
  working: totals.working + item.work_sets, warmup: totals.warmup + item.warmup_sets,
}), {working: 0, warmup: 0});


// Phase two is a one-time template copy, not a stored relationship. Only
// supported, nonempty strength days can be copied; never drop timed rows.
export function ideaDayIssue(day) {
  if (!day || !Array.isArray(day.items)) return '训练日已不可用';
  if (!day.items.length) return '还没有训练项';
  if (day.items.some(item => isTimedPlanKind(item?.kind))) return '含按时长计量的训练项，当前方案暂不支持';
  try { validatePlans([{id:'source',name:'source',days:[day]}]); }
  catch { return '训练日格式无效'; }
  return '';
}

export function draftVenueIdea(data, ideaId, sourceDay, name, gymId) {
  const day = data.training_ideas?.find(i=>i.id===ideaId)?.days.find(d=>d.id===sourceDay?.id);
  check(day && JSON.stringify(day)===JSON.stringify(sourceDay),'训练日已更新，请重新选择');
  const issue=ideaDayIssue(day);check(!issue,issue);
  const gym=data.gyms.find(g=>g.id===gymId);
  check(gymId===null||gym,'健身房已删除，请重新选择');
  check(typeof name==='string'&&name.trim()&&name.length<=160,'请填写方案名称');
  return {
    references:day.items.map(planItemLabel),
    plan:{id:newId(),name:name.trim(),gym_id:gymId,gym_name:gym?.name??'',items:day.items.map(item=>({
      id:newId(),warmup_sets:item.warmup_sets,work_sets:item.work_sets,candidates:[],
    }))},
  };
}

// Draft-only validation is stricter than reading a saved historical plan:
// every selection must still resolve in the current catalog and venue.
export function completeVenueDraft(data, plan) {
  const gym=data.gyms.find(g=>g.id===plan.gym_id);
  check(plan.gym_id===null||gym,'健身房已删除，请重新创建方案');
  check(plan.items.length&&plan.items.every(item=>item.candidates.length),'请为全部训练项选择动作');
  const allowed=venuePlanCandidates(data,plan.gym_id);
  check(plan.items.every(item=>item.candidates.every(c=>allowed.get(workoutActionKey(c))?.row.type===c.type)),
    '候选动作已更新，请重新选择');
  const result=structuredClone({id:plan.id,name:plan.name,gym_id:plan.gym_id,gym_name:gym?.name??'',
    items:plan.items.map(({id,warmup_sets,work_sets,candidates})=>({id,warmup_sets,work_sets,candidates}))});
  validateVenuePlans([result]);
  // Ever saved shape remains the ordinary venue plan. Source IDs, names
  // and direction descriptors live only in the draft controller.
  return result;
}
