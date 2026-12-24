import { displayVariant, newId } from './model.js';
import { query } from './query.js';
import { actionTarget, workoutActionKey } from './workout-model.js';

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
