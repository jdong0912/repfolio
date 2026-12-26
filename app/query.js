import { catalogTypes, catalogTypeOrder, displayVariant, parts, title } from './model.js';
import { cableDirectory, cableUses, catalogEquipment, isCableStation } from './cable-catalog.js';

const normalize = (value) => value.trim().normalize('NFC').toLowerCase();
const foldEquipment = value => value.normalize('NFKC').trim().toLowerCase();

// Preserve the equipment link picker's multi-word search, including its model
// field. Narrow to the matching uses when possible so the row explains the hit.
function equipmentSearch(equipment, label, candidates, terms) {
  const name = foldEquipment([label, equipment.model].filter(Boolean).join(' '));
  const uses = candidates.map(action => foldEquipment(displayVariant(action.variant)));
  const matches = candidates.filter((_, index) =>
    terms.every(term => (name + ' ' + uses[index]).includes(term)));
  if (matches.length) return matches;
  // Historically terms could span multiple uses of one machine.
  const all = name + ' ' + uses.join(' ');
  return terms.every(term => all.includes(term)) ? candidates : [];
}
const order = Object.keys(parts);
const brandKey = (brand) => brand?.trim().normalize('NFKC').toLowerCase() || '';

function compareRows(a, b) {
  if (a.type !== b.type) return catalogTypeOrder.indexOf(a.type) - catalogTypeOrder.indexOf(b.type);
  if (a.rank !== b.rank) return a.rank - b.rank;
  // Keep standalone actions first and unbranded equipment after named brands.
  if (!a.equipment || !b.equipment) return Number(Boolean(a.equipment)) - Number(Boolean(b.equipment));
  if (!a.brand || !b.brand) return Number(Boolean(b.brand)) - Number(Boolean(a.brand));
  return a.brand < b.brand ? -1 : a.brand > b.brand ? 1 : 0;
}

// Filter at action granularity first. A machine appears once with all matching variants.
// Pick the earliest remaining primary part and keep input order for ties.
export function query(data, { text = '', part = '', gym = '', brand = '', type = '', scope = null, equipmentPicker = false } = {}) {
  const needle = normalize(text);
  const categoryNeedle = needle.replace(/\s+/g, '');
  const equipmentTerms = equipmentPicker ? foldEquipment(text).split(/\s+/).filter(Boolean) : null;
  const inGym = new Set(
    data.gym_equipment.filter((l) => l.gym_id === gym).map((l) => l.equipment_id)
  );
  const byMachine = new Map();
  const rows = [];
  for (const action of data.actions) {
    if (action.archived) continue;
    if (part && part !== action.muscle_tags[0]) continue;
    if (gym && !inGym.has(action.equipment_id)) continue;
    if (action.equipment_id == null) {
      if (!brand) add(null, [action]);
      continue;
    }
    if (!byMachine.has(action.equipment_id)) byMachine.set(action.equipment_id, []);
    byMachine.get(action.equipment_id).push(action);
  }
  let directory;
  for (const equipment of catalogEquipment(data)) {
    if ((brand && equipment.brand !== brand) || (gym && !inGym.has(equipment.id))) continue;
    if (isCableStation(equipment)) {
      directory ??= cableDirectory(data);
      add(equipment, cableUses(data, equipment, directory).filter((a) => !part || a.muscle_tags[0] === part));
    } else add(equipment, byMachine.get(equipment.id) || []);
  }
  function add(equipment, candidates) {
    if (equipmentPicker && !equipment) return;
    if (scope) candidates = candidates.filter(action => scope(equipment, action));
    if (!candidates.length) return;
    const label = equipment ? title(equipment) : candidates[0].name;
    const rowType = equipment?.type ?? candidates[0].type;
    if (type && rowType !== type) return;
    const group = catalogTypes[rowType];
    const categoryMatch = normalize(catalogTypes[rowType]).replace(/\s+/g, '').includes(categoryNeedle);
    const actions = categoryMatch ? candidates : equipmentPicker ? equipmentSearch(equipment, label, candidates, equipmentTerms) : candidates.filter((a) =>
      normalize([label, a.variant].filter(Boolean).join(' ')).includes(needle)
    );
    if (!actions.length) return;
    const rank = order.findIndex((key) => actions.some((a) => a.muscle_tags[0] === key));
    rows.push({ equipment, actions, label, rank, part: order[rank], brand: brandKey(equipment?.brand), type: rowType, group, directAction: !equipment });
  }
  rows.sort(compareRows);
  rows.forEach((row, i) => {
    row.boundary = row.type === 'equipment' && rows[i - 1]?.type === row.type && row.part !== rows[i - 1].part;
    row.groupStart = Boolean(row.group && row.group !== rows[i - 1]?.group);
  });
  return rows;
}
