// Built-ins belong to the app shell, not IndexedDB or starter/backup definitions.
// IDs are durable references: never reuse one for another movement.
const original = [
  ['lat-wide-overhand', '正握宽距高位下拉', 'back'],
  ['lat-narrow-underhand', '反手窄距高位下拉', 'back'],
  ['lat-narrow-neutral', '对握窄距高位下拉', 'back'],
  ['lat-wide-neutral', '对握宽距高位下拉', 'back'],
  ['row-narrow-neutral', '窄距对握坐姿划船', 'back'],
  ['row-wide-neutral', '宽距对握坐姿划船', 'back'],
  ['row-narrow-overhand', '窄距正握坐姿划船', 'back'],
  ['row-wide-overhand', '宽距正握坐姿划船', 'back'],
  ['row-single-arm', '单臂坐姿划船', 'back'],
  ['lateral-raise', '侧平举', 'shoulders'],
  ['rear-delt-fly', '后束飞鸟', 'shoulders'],
  ['face-pull', '面拉', 'shoulders'],
  ['fly-mid', '夹胸·中', 'chest'],
  ['fly-high', '夹胸·上', 'chest'],
  ['fly-low', '夹胸·下', 'chest'],
];
const builtins = (definitions) => definitions.map(([id, name, part]) =>
  Object.freeze({ id: 'cable-' + id, name, part, isPreset: true }));
// Only the original v8 built-ins were always reserved in stored data. Promoted
// definitions are reserved for new writes, but never invalidate old backups.
export const cableOriginalBuiltins = Object.freeze(builtins(original));
const promoted = builtins([
  ['custom-triceps-extension', '臂屈伸', 'triceps'],
  ['custom-single-arm-triceps-extension', '单臂臂屈伸', 'triceps'],
  ['custom-straight-bar-curl', '直杆弯举', 'biceps'],
  ['custom-bayesian-curl', 'Bayesian Curl', 'biceps'],
  ['custom-overhead-triceps-extension', '过头臂屈伸', 'triceps'],
  ['custom-between-legs-front-raise', '胯下前平举', 'shoulders'],
]);
export const cableBuiltins = Object.freeze([...cableOriginalBuiltins, ...promoted]);
export const genericCableStation = Object.freeze({
  id: 'equipment-cable-station-unbranded', name: 'Generic Cable Station', type: 'cable',
});
export const catalogEquipment = (data) => [...data.equipment, genericCableStation];
export const isCableStation = (equipment) => equipment?.type === 'cable';
export const normalizeCableName = (name) => name.normalize('NFKC').trim().toLowerCase();
export function cableDirectory(data) {
  const stored = data.cable_definitions ?? [];
  if (!stored.length) return cableBuiltins;
  const byId = new Map(stored.map((definition) => [definition.id, definition]));
  const included = new Set();
  const directory = [];
  for (const preset of cableBuiltins) {
    const existing = byId.get(preset.id);
    // Never reassign a persisted ID to a movement with different semantics.
    if (existing && (normalizeCableName(existing.name) !== normalizeCableName(preset.name) ||
        existing.part !== preset.part)) continue;
    directory.push(preset);
    included.add(preset.id);
  }
  for (const definition of stored) {
    if (!included.has(definition.id)) directory.push({ ...definition, isPreset: false });
  }
  return directory;
}

// Never infer ownership from labels, brands or gym links. The virtual Generic
// station represents no particular installation and has no station-specific notes.
export function cableNoteScopes(data, stationId, definitionId) {
  const station = data.cable_station_notes?.find(n =>
    n.equipment_id === stationId && n.definition_id === definitionId);
  const shared = data.cable_metadata?.find(n => n.definition_id === definitionId);
  return { station: station?.notes ?? '', shared: shared?.notes ?? '' };
}

export function cableUses(data, equipment, directory = cableDirectory(data)) {
  const metadata = new Map((data.cable_metadata ?? []).map((row) => [row.definition_id, row]));
  return directory.map(({ id, name, part, isPreset }) => ({
    // Persisted action IDs cannot contain colons, so this projection is unambiguous.
    id: 'cable-use:' + equipment.id + ':' + id,
    equipment_id: equipment.id,
    cable_definition_id: id,
    variant: name,
    isPreset,
    muscle_tags: [part],
    notes: metadata.get(id)?.notes ?? '',
  }));
}
