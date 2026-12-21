// One-time conversion for local installations. ZIP imports use the v7 contract
// only; neither new writes nor exports use the old type fields.
import { check, displayVariant, equipmentUses, references, title, version } from './model.js';

const standalone = Object.freeze({ dumbbell: 'dumbbell', barbell: 'barbell', ez_bar: 'barbell', landmine: 'other' });
const bench = 'equipment-back-extension-bench';

function joined(name, use) {
  if (!use || use.startsWith(name)) return use || name;
  return /\p{Script=Han}$/u.test(name) && /^\p{Script=Han}/u.test(use) ? name + use : name + ' ' + use;
}

export function upgradeLocalCatalog(raw, media) {
  if (raw?.version === version) return { data: raw, media };
  check(Number.isInteger(raw?.version) && raw.version >= 1 && raw.version <= 6,
    '无法打开此版本的本机资料；原数据未修改');
  const data = structuredClone(raw);
  data.gyms ??= [];
  data.gym_equipment ??= [];
  data.version = version;
  const former = new Map();
  data.equipment = data.equipment.filter((equipment) => {
    if (equipment.free_weight || equipment.id === bench) {
      former.set(equipment.id, equipment);
      return false;
    }
    if (equipment.cable_station === true) {
      equipment.type = 'cable';
    } else {
      equipment.type = 'equipment';
      equipment.default_action_id ??= equipmentUses(data, equipment)[0]?.id;
    }
    delete equipment.cable_station;
    delete equipment.free_weight;
    return true;
  });
  const converted = new Set();
  data.actions = data.actions.filter((action) => {
    const owner = former.get(action.equipment_id);
    if (owner && action.archived) return false;
    if (action.equipment_id == null || owner) {
      if (owner) {
        converted.add(action.id);
        action.name = owner.id === bench && (action.id === 'action-back-extension-bench-default' || !displayVariant(action.variant))
          ? '山羊挺身' : joined(owner.name, displayVariant(action.variant));
      }
      action.type = owner ? (standalone[owner.free_weight] ?? 'other') : 'other';
      action.equipment_id = null;
      delete action.variant;
      delete action.archived;
    } else {
      delete action.name;
    }
    return true;
  });
  data.gym_equipment = data.gym_equipment.filter((link) => !former.has(link.equipment_id));
  for (const workout of data.workouts ?? []) for (const action of workout.actions) {
    if (converted.has(action.action_id) && former.has(action.equipment_id)) action.equipment_id = null;
  }
  const used = references(data);
  return { data, media: new Map([...media].filter(([path]) => used.has(path))) };
}
