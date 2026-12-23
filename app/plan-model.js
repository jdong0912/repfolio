// Deliberately independent of the exercise catalog, actual workouts and dates.
// Stable storage keys, not UI labels. Broad choices work without a subdivision.
export const planParts = Object.freeze({
  chest: '胸', shoulders: '肩', side_delts: '肩中束', rear_delts: '肩后束', rotator_cuff: '肩袖',
  back: '背', biceps: '二头', triceps: '三头', lower_body: '下肢', quads: '股四',
  hamstrings: '股二', glutes: '臀', lower_back: '下背', core: '核心',
});
// Timed plan kinds are not workout-record types and never contribute sets.
export const timedPlanKinds = Object.freeze({cardio:'有氧',conditioning:'心肺训练'});
export const isTimedPlanKind = kind => typeof kind === 'string' && Object.hasOwn(timedPlanKinds,kind);
const validName = value => typeof value === 'string' && value.trim() && value.length <= 160;
const integer = (v, min) => Number.isSafeInteger(v) && v >= min && v <= 9999;
// A view preference, not a property of the idea. Version-8 extensions are
// opaque: never validate or replace an unrecognized value in this namespace.
export const planSelectionKey = 'x-repfolio-plan-selection-v1';
export const planPinKey = 'x-repfolio-plan-pin-v1';
const selectionTag = 'repfolio/current-training-idea@1';
const pinTag = 'repfolio/pinned-training-idea@1';
function preferenceKind(key,value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      (value.id !== null && typeof value.id !== 'string')) return;
  const base = key.replace(/_+$/,'');
  if (base === planSelectionKey && value.format === selectionTag) return base;
  if (base === planPinKey && value.format === pinTag) return base;
}
export const isPlanPreference = (key,value) => Boolean(preferenceKind(key,value));
const findSlot = (data,base) => Object.keys(data).find(k => preferenceKind(k,data[k]) === base);
export const emptyPlanPreference = (key,value) => isPlanPreference(key,value) && Object.keys(value).length === 2 &&
  (preferenceKind(key,value) === planSelectionKey || value.id === null);
function referencedIdea(data,base) {
  const key = findSlot(data,base);
  return key && data.training_ideas?.find(i=>i.id===data[key].id);
}
export function primaryIdea(data) {
  return referencedIdea(data,planSelectionKey) ?? data.training_ideas?.[0];
}
export const pinnedIdea = data => referencedIdea(data,planPinKey);
function setReference(data,base,tag,id,defaultId) {
  let key = findSlot(data,base);
  if (!key) {
    if (id === null || id === defaultId) return;
    key = base;
    while (Object.hasOwn(data,key)) key += '_'; // preserve even a pre-existing foreign extension
    data[key] = {format:tag,id};
  } else if (id === null && Object.keys(data[key]).length === 2) delete data[key];
  else data[key].id = id; // retain nested extension properties
}
export const selectIdea = (data,id) => setReference(data,planSelectionKey,selectionTag,id,data.training_ideas?.[0]?.id);
export const pinIdea = (data,id) => setReference(data,planPinKey,pinTag,id);
export function validatePlans(ideas) {
  const require = test => { if (!test) throw new Error('训练思路格式无效，请检查名称、组数和主力部位'); };
  const rows = (arr, visit) => {
    require(Array.isArray(arr));
    const ids = new Set();
    for (const row of arr) {
      require(row && typeof row === 'object' && !Array.isArray(row) && typeof row.id === 'string' &&
        /^[a-zA-Z0-9_-]{1,160}$/.test(row.id) && row.id.trim() === row.id && !ids.has(row.id));
      ids.add(row.id);
      visit(row);
    }
  };
  rows(ideas, idea => {
    require(validName(idea.name) && (!Object.hasOwn(idea,'cycle_days') || integer(idea.cycle_days,1)));
    rows(idea.days, day => {
      require(validName(day.name));
      rows(day.items, item => {
        if (isTimedPlanKind(item.kind)) {
          require(validName(item.name) && integer(item.minutes,1) && !['directions','warmup_sets','work_sets'].some(k => Object.hasOwn(item,k)));
        } else {
          require(item.kind === 'strength' && !Object.hasOwn(item,'minutes') &&
            integer(item.warmup_sets,0) && integer(item.work_sets,0));
          rows(item.directions,d => require(validName(d.name) && typeof d.part === 'string' && Object.hasOwn(planParts,d.part)));
          require(item.directions.length > 0);
        }
      });
    });
  });
}
export const planItemLabel = item => item.kind === 'strength' ? item.directions.map(d => d.name).join(' / ') : item.name;

export function planCapacity(days) {
  const result = { working:0, warmup:0, minutes:0, conditioningMinutes:0, parts:new Map(), choices:new Map() };
  for (const day of days) for (const item of day.items) {
    if (isTimedPlanKind(item.kind)) {
      if (item.kind === 'conditioning') result.conditioningMinutes += item.minutes;
      else result.minutes += item.minutes;
      continue;
    }
    result.working += item.work_sets;
    result.warmup += item.warmup_sets;
    if (!item.work_sets) continue;
    const keys = [...new Set(item.directions.map(d => d.part))].sort();
    const map = keys.length === 1 ? result.parts : result.choices, key = keys.join('|');
    map.set(key,(map.get(key) ?? 0) + item.work_sets);
  }
  return result;
}
