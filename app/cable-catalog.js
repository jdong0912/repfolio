// Built-ins belong to the app shell, not IndexedDB or starter/backup definitions.
// IDs are durable references: never reuse one for another movement.
const definitions = [
  ['lat-wide-overhand', '高位下拉', '正握宽距高位下拉', 'back'],
  ['lat-narrow-underhand', '高位下拉', '反手窄距高位下拉', 'back'],
  ['lat-narrow-neutral', '高位下拉', '对握窄距高位下拉', 'back'],
  ['lat-wide-neutral', '高位下拉', '对握宽距高位下拉', 'back'],
  ['row-narrow-neutral', '坐姿划船', '窄距对握坐姿划船', 'back'],
  ['row-wide-neutral', '坐姿划船', '宽距对握坐姿划船', 'back'],
  ['row-narrow-overhand', '坐姿划船', '窄距正握坐姿划船', 'back'],
  ['row-wide-overhand', '坐姿划船', '宽距正握坐姿划船', 'back'],
  ['row-single-arm', '坐姿划船', '单臂坐姿划船', 'back'],
  ['lateral-raise', '肩部', '侧平举', 'shoulders'],
  ['rear-delt-fly', '肩部', '后束飞鸟', 'shoulders'],
  ['face-pull', '肩部', '面拉', 'shoulders'],
  ['fly-mid', '胸部', '夹胸·中', 'chest'],
  ['fly-high', '胸部', '夹胸·上', 'chest'],
  ['fly-low', '胸部', '夹胸·下', 'chest'],
];
export const cableBuiltins = Object.freeze(definitions.map(([id, group, name, part]) =>
  Object.freeze({ id: 'cable-' + id, group, name, part })));
export const genericCableStation = Object.freeze({
  id: 'equipment-cable-station-unbranded', name: 'Generic Cable Station', type: 'cable',
});
export const catalogEquipment = (data) => [...data.equipment, genericCableStation];
export const isCableStation = (equipment) => equipment?.type === 'cable';
export const normalizeCableName = (name) => name.normalize('NFKC').trim().toLowerCase();
export const cableDirectory = (data) => [
  ...cableBuiltins,
  ...(data.cable_definitions ?? []).map((definition) => ({ ...definition, group: '其他' })),
];

export function cableUses(data, equipment, directory = cableDirectory(data)) {
  const metadata = new Map((data.cable_metadata ?? []).map((row) => [row.definition_id, row]));
  return directory.map(({ id, group, name, part }) => ({
    // Persisted action IDs cannot contain colons, so this projection is unambiguous.
    id: 'cable-use:' + equipment.id + ':' + id,
    equipment_id: equipment.id,
    cable_definition_id: id,
    variant: name,
    group,
    muscle_tags: [part],
    notes: metadata.get(id)?.notes ?? '',
    image: metadata.get(id)?.image ?? null,
  }));
}
