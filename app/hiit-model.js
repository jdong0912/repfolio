// HIIT identities, icon identifiers and personal photos are independent of
// strength catalog actions and of one another. Keep preset IDs permanent.
const presets = Object.freeze([
  ['rower', '划船机'],
  ['ski-erg', '滑雪机'],
  ['bike', '单车'],
  ['assault-bike', 'Assault Bike'],
  ['sprint', '冲刺'],
  ['kettlebell-swing', '壶铃摇摆'],
  ['burpee-broad-jump', 'Burpee 跳远'],
  ['ladder-drill', 'Ladder Drill'],
  ['wall-ball', 'Wall Ball'],
  ['single-arm-kettlebell-sit-up', '单手壶铃仰卧起坐'],
  ['kettlebell-plank-pull-through', '壶铃 Plank Pull-through'],
  ['kettlebell-russian-twist', '壶铃俄罗斯转体'],
  ['skater-jump', 'Skater Jump'],
].map(([key, name]) => Object.freeze({ id: 'hiit-' + key, name, icon_key: key, image: null })));

// Missing data means this installation has never customized its library.
// An explicitly stored empty array means the owner deleted every exercise.
export const hiitExercises = data => Object.hasOwn(data, 'hiit_exercises')
  ? data.hiit_exercises : presets;

const normalized = value => value.normalize('NFKC').trim().toLowerCase();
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
const iconAssets = Object.freeze({});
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
  return data.hiit_exercises ??= presets.map(row => ({ ...row }));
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
