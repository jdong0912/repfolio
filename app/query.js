import { parts, title } from './model.js';

const normalize = (value) => value.trim().normalize('NFC').toLowerCase();
const order = Object.keys(parts);

// Filter at action granularity first. A machine appears once with all matching variants.
// Pick the earliest remaining primary part and keep input order for ties.
export function query(data, { text = '', part = '', gym = '', brand = '' } = {}) {
  const needle = normalize(text);
  const inGym = new Set(
    data.gym_equipment.filter((l) => l.gym_id === gym).map((l) => l.equipment_id)
  );
  const byMachine = new Map();
  const rows = [];
  for (const action of data.actions) {
    if (part && part !== action.muscle_tags[0]) continue;
    if (gym && !inGym.has(action.equipment_id)) continue;
    if (action.equipment_id == null) {
      if (!brand) add(null, [action]);
      continue;
    }
    if (!byMachine.has(action.equipment_id)) byMachine.set(action.equipment_id, []);
    byMachine.get(action.equipment_id).push(action);
  }
  for (const equipment of data.equipment) {
    if (brand && equipment.brand !== brand) continue;
    add(equipment, byMachine.get(equipment.id) || []);
  }
  function add(equipment, candidates) {
    if (!candidates.length) return;
    const label = equipment ? title(equipment) : candidates[0].name;
    const actions = candidates.filter((a) =>
      normalize([label, a.variant].filter(Boolean).join(' ')).includes(needle)
    );
    if (!actions.length) return;
    const rank = order.findIndex((key) => actions.some((a) => a.muscle_tags[0] === key));
    rows.push({ equipment, actions, label, rank, part: order[rank] });
  }
  rows.sort((a, b) => a.rank - b.rank);
  rows.forEach((row, i) => {
    row.boundary = i > 0 && row.part !== rows[i - 1].part;
  });
  return rows;
}
