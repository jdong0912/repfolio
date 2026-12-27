// HIIT identities, icon identifiers and personal photos are independent of
// strength catalog actions and of one another. Keep preset IDs permanent.
const presetRevision = 2;
const wallBallName = '药球投掷';
// Keep release cohorts separate: absence of the revision on a materialized
// directory is the original 13-preset release, not an invitation to reseed.
const initialPresets = [
  ['rower', '划船机'],
  ['ski-erg', '滑雪机'],
  ['bike', '单车'],
  ['assault-bike', 'Assault Bike'],
  ['sprint', '冲刺'],
  ['kettlebell-swing', '壶铃摇摆'],
  ['burpee-broad-jump', 'Burpee 跳远'],
  ['ladder-drill', 'Ladder Drill'],
  ['wall-ball', wallBallName],
  ['single-arm-kettlebell-sit-up', '壶铃单手仰卧起坐'],
  ['kettlebell-plank-pull-through', '壶铃 Plank Pull-through'],
  ['kettlebell-russian-twist', '壶铃俄罗斯转体'],
  ['skater-jump', 'Skater Jump'],
];
const additionsV2 = [
  ['farmers-walk', '农夫行走'],
  ['box-jump', 'Box Jump'],
  ['weighted-lunge', '负重箭步蹲'],
  ['medicine-ball-slam', '药球砸地'],
];
const asPreset = ([key, name]) => Object.freeze({ id: 'hiit-' + key, name, icon_key: key, image: null });
const newPresets = Object.freeze(additionsV2.map(asPreset));
const presets = Object.freeze([...initialPresets.map(asPreset), ...newPresets]);

const normalized = value => value.normalize('NFKC').trim().toLowerCase();

// A materialized v1 directory gets only the new cohort, not the original
// defaults it may have edited or removed. Read-only projection keeps old
// backups and installed snapshots byte-for-byte unchanged until an actual
// HIIT mutation. Same-ID or same-name personal rows always win.
export function hiitExercises(data) {
  if (!Object.hasOwn(data, 'hiit_exercises')) return presets;
  if ((data.hiit_exercise_preset_revision ?? 1) >= presetRevision) return data.hiit_exercises;
  // Localize only the exact original Wall Ball preset name. Keep personal
  // names, custom photos and opaque fields.
  const rows = data.hiit_exercises.map(row =>
    row.id === 'hiit-wall-ball' && row.icon_key === 'wall-ball' && row.name === 'Wall Ball'
      ? { ...row, name: wallBallName } : row);
  const ids = new Set(rows.map(row => row.id));
  const names = new Set(rows.map(row => normalized(row.name)));
  return [...rows, ...newPresets.filter(row => !ids.has(row.id) && !names.has(normalized(row.name)))];
}
const collation = new Intl.Collator('zh-Hans-u-co-pinyin', { sensitivity: 'base' });
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
export function filteredExercises(data, query = '') {
  const term = normalized(query);
  return hiitExercises(data)
    .filter(row => normalized(row.name).includes(term))
    .sort((a, b) => collation.compare(normalized(a.name), normalized(b.name)) ||
      compare(normalized(a.name), normalized(b.name)) || compare(a.id, b.id));
}

// Registry of trusted bundled assets, keyed separately from the editable name
// and stable exercise identity. Future icons can be added without migrating
// personal rows. Unknown keys (for example from newer apps) retain the fallback.
const iconAssets = Object.freeze(Object.fromEntries(
  presets.map(({ icon_key }) => [icon_key, `/hiit-${icon_key}.svg`])
));
export const exerciseIcon = row => Object.hasOwn(iconAssets, row.icon_key)
  ? iconAssets[row.icon_key] : '/icon-hiit.svg';

const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,160}$/.test(value)
  && value.trim() === value;
const validName = value => typeof value === 'string' && !!value.trim() && value.length <= 160;
const validImage = value => value === null || (typeof value === 'string'
  && /^media\/[A-Za-z0-9_-]{1,160}\.(jpg|png|webp)$/.test(value) && value.trim() === value);
const requireValid = condition => {
  if (!condition) throw new Error('HIIT 动作格式无效');
};
export function validateHiitExercises(rows) {
  requireValid(Array.isArray(rows));
  const ids = new Set();
  for (const row of rows) {
    requireValid(row && typeof row === 'object' && !Array.isArray(row) &&
      validId(row.id) && !ids.has(row.id) && validName(row.name) &&
      validId(row.icon_key) && validImage(row.image));
    ids.add(row.id);
  }
}

// Materialize only after a confirmed edit; validation and publication of the
// resulting draft (including any photo changes) use the normal atomic commit.
function materialize(data) {
  if (!Object.hasOwn(data, 'hiit_exercises') ||
      (data.hiit_exercise_preset_revision ?? 1) < presetRevision) {
    data.hiit_exercises = hiitExercises(data).map(row => ({ ...row }));
    data.hiit_exercise_preset_revision = presetRevision;
  }
  return data.hiit_exercises;
}

export function saveExercise(data, { id, name, icon_key, image }) {
  if (!validId(id)) throw new Error('HIIT 动作格式无效');
  if (typeof name !== 'string' || !validName(name.trim())) throw new Error('请填写动作名称（最多 160 字符）');
  const previous = hiitExercises(data).find(row => row.id === id);
  const row = {
    ...previous, id, name: name.trim(),
    icon_key: icon_key === undefined ? previous?.icon_key ?? 'default' : icon_key,
    image: image === undefined ? previous?.image ?? null : image,
  };
  validateHiitExercises([row]);
  const rows = materialize(data);
  const index = rows.findIndex(entry => entry.id === id);
  if (index < 0) rows.push(row);
  else rows[index] = row;
  return row;
}

export function deleteExercise(data, id) {
  if (!hiitExercises(data).some(row => row.id === id)) throw new Error('动作已不存在');
  const rows = materialize(data);
  rows.splice(rows.findIndex(row => row.id === id), 1);
}
