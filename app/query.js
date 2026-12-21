import { displayVariant, freeWeightTitle, freeWeightTypes, parts, title } from './model.js';
import { cableDirectory, cableUses, isCableStation } from './cable-catalog.js';

const normalize = (value) => value.trim().normalize('NFC').toLowerCase();
const order = Object.keys(parts);
const freeWeightOrder = Object.keys(freeWeightTypes);
const otherActionsTitle = '其他动作';
export const catalogTypes = Object.freeze({
  fixed: '固定器械',
  free_weight: freeWeightTitle,
  other: otherActionsTitle,
});
const groupOrder = [null, freeWeightTitle, otherActionsTitle];
// Compatibility for the already-issued starter equipment. Group its view
// without turning it into an equipment-free action or changing any links.
const backExtensionBenchId = 'equipment-back-extension-bench';
const brandKey = (brand) => brand?.trim().normalize('NFKC').toLowerCase() || '';

export function freeWeightActionTitle(equipmentLabel, action) {
  const variant = displayVariant(action.variant);
  if (!variant || variant.startsWith(equipmentLabel)) return variant || equipmentLabel;
  const join = /\p{Script=Han}$/u.test(equipmentLabel) && /^\p{Script=Han}/u.test(variant) ? '' : ' ';
  return equipmentLabel + join + variant;
}

function compareRows(a, b) {
  if (a.group !== b.group) return groupOrder.indexOf(a.group) - groupOrder.indexOf(b.group);
  if (a.group === freeWeightTitle) {
    const byKind = freeWeightOrder.indexOf(a.freeWeight) - freeWeightOrder.indexOf(b.freeWeight);
    if (byKind) return byKind;
  }
  if (a.rank !== b.rank) return a.rank - b.rank;
  // Keep standalone actions first and unbranded equipment after named brands.
  if (!a.equipment || !b.equipment) return Number(Boolean(a.equipment)) - Number(Boolean(b.equipment));
  if (!a.brand || !b.brand) return Number(Boolean(b.brand)) - Number(Boolean(a.brand));
  return a.brand < b.brand ? -1 : a.brand > b.brand ? 1 : 0;
}

// Filter at action granularity first. A machine appears once with all matching variants.
// Pick the earliest remaining primary part and keep input order for ties.
export function query(data, { text = '', part = '', gym = '', brand = '', type = '' } = {}) {
  const needle = normalize(text);
  const categoryNeedle = needle.replace(/\s+/g, '');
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
  for (const equipment of data.equipment) {
    if ((brand && equipment.brand !== brand) || (gym && !inGym.has(equipment.id))) continue;
    if (isCableStation(equipment)) {
      directory ??= cableDirectory(data);
      add(equipment, cableUses(data, equipment, directory).filter((a) => !part || a.muscle_tags[0] === part));
    } else add(equipment, byMachine.get(equipment.id) || []);
  }
  function add(equipment, candidates) {
    if (!candidates.length) return;
    const label = equipment ? title(equipment) : candidates[0].name;
    const freeWeight = equipment?.free_weight;
    const rowType = freeWeight ? 'free_weight'
      : !equipment || equipment.id === backExtensionBenchId ? 'other' : 'fixed';
    if (type && rowType !== type) return;
    const group = rowType === 'fixed' ? null : catalogTypes[rowType];
    const categoryText = freeWeight ? freeWeightTitle + ' ' + freeWeightTypes[freeWeight] : group;
    const categoryMatch = categoryText && normalize(categoryText).replace(/\s+/g, '').includes(categoryNeedle);
    const actions = categoryMatch ? candidates : candidates.filter((a) =>
      normalize([label, a.variant].filter(Boolean).join(' ')).includes(needle)
      || (freeWeight && normalize(freeWeightActionTitle(label, a)).includes(needle))
    );
    if (!actions.length) return;
    const rank = order.findIndex((key) => actions.some((a) => a.muscle_tags[0] === key));
    rows.push({ equipment, actions, label, rank, part: order[rank], brand: brandKey(equipment?.brand), freeWeight, group });
  }
  rows.sort(compareRows);
  rows.forEach((row, i) => {
    row.boundary = !row.group && i > 0 && row.part !== rows[i - 1].part;
    row.groupStart = Boolean(row.group && row.group !== rows[i - 1]?.group);
  });
  return rows;
}
