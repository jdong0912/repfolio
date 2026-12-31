import { momentPaths, momentPath, validateMoments } from './moment-model.js';
import { validatePlans, emptyPlanPreference } from './plan-model.js';
import { cableBuiltins, cableDirectory, cableOriginalBuiltins, catalogEquipment, genericCableStation, isCableStation, normalizeCableName } from './cable-catalog.js';
import { validateCardio } from './cardio-model.js';
import { validateHiitExercises } from './hiit-model.js';
import { validateWods } from './wod-model.js';
import { validWorkoutDate, validateWorkouts, workoutImages } from './workout-model.js';

// The catalog format is independent of the IndexedDB and ZIP versions.
// Only known fields change on edit. Never reconstruct a stored record from a form.
export const parts = Object.freeze({
  chest: '胸',
  shoulders: '肩',
  back: '背',
  biceps: '二头',
  triceps: '三头',
  core: '核心',
  lower_body: '下肢',
});
// The picker and filter share these exact identifiers and labels.
export const catalogTypes = Object.freeze({
  dumbbell: '哑铃',
  barbell: '杠铃',
  smith: '史密斯',
  cable: '绳索',
  equipment: '器械',
  other: '其他',
});
export const catalogTypeOrder = Object.freeze(['equipment', 'cable', 'dumbbell', 'barbell', 'smith', 'other']);
export const equipmentTypes = Object.freeze(['cable', 'equipment']);
export const standaloneTypes = Object.freeze(Object.keys(catalogTypes).filter((type) => !equipmentTypes.includes(type)));
export const collections = ['equipment', 'actions', 'gyms', 'gym_equipment'];
export const version = 8;
export const empty = () => ({ version, equipment: [], actions: [], gyms: [], gym_equipment: [] });
// Import is deliberately initialization only; a past revision is not library content.
const isDayOrderMap = value => isRecord(value) && Object.prototype.toString.call(value) === '[object Object]';
const metadata = new Set(['version', 'format', 'schema_version', 'catalog_revision', 'status']);
export const importUnavailable = '本机已有资料，只能在空白库导入。已有资料不会被覆盖。';
export function canImport({ data, media }) {
  return media.size === 0 && !Object.hasOwn(data, 'hiit_exercises') &&
    (!Object.hasOwn(data, 'hiit_wods') || (Array.isArray(data.hiit_wods) && data.hiit_wods.length === 0)) && collections.every((key) => data[key].length === 0) &&
    (data.cable_definitions?.length ?? 0) === 0 && (data.cable_metadata?.length ?? 0) === 0 &&
    (data.cable_station_notes?.length ?? 0) === 0 && (data.calendar_color_rules?.length ?? 0) === 0 &&
    (!Object.hasOwn(data, 'session_day_order') || (isDayOrderMap(data.session_day_order) &&
      Object.entries(data.session_day_order).every(([date, refs]) => date.length === 10 && validWorkoutDate(date) && Array.isArray(refs) && refs.length === 0))) &&
    Object.keys(data).every((key) => metadata.has(key) || collections.includes(key) || emptyPlanPreference(key,data[key]) ||
      key === 'cable_definitions' || key === 'cable_metadata' || key === 'cable_station_notes' || key === 'workouts' || key === 'cardio' || key === 'gym_order' || key === 'calendar_color_rules' || key === 'session_day_order' || key === 'calendar_plans' || key === 'training_ideas' || key === 'training_plans' || key === 'hiit_wods') &&
    (!Object.hasOwn(data, 'calendar_plans') || (Array.isArray(data.calendar_plans) && data.calendar_plans.length === 0)) &&
    (!Object.hasOwn(data, 'training_ideas') || (Array.isArray(data.training_ideas) && data.training_ideas.length === 0)) &&
    (!Object.hasOwn(data, 'training_plans') || (Array.isArray(data.training_plans) && data.training_plans.length === 0)) &&
    (data.cardio?.length ?? 0) === 0 &&
    (data.workouts?.length ?? 0) === 0;
}
// Imported action labels may use leading dashes as decoration in each slash-delimited segment.
export const displayVariant = (variant = '') => {
  const label = (variant ?? '').replace(/(^|\/)([ \t]*)[-–—][ \t]+/g, '$1$2');
  return /^[\s–—-]*$/.test(label) ? '' : label;
};

export const title = (e) => [e.brand, e.name].filter(Boolean).join(' ');
export const gymTitle = (g) => [g.name, g.city].filter(Boolean).join(' · ');
export const newId = () => crypto.randomUUID();
export const isRecord = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = (v) => typeof v === 'string';
const optional = (v) => v == null || isText(v);
const required = (v) => isText(v) && !!v.trim();
const validId = (v) => isText(v) && /^[a-zA-Z0-9_-]{1,160}$/.test(v);
export const validPath = (v) =>
  isText(v) && /^media\/[a-zA-Z0-9_-]{1,160}\.(jpg|png|webp)$/.test(v);
export const maxBytes = 512 * 1024 * 1024;
export const maxMetadataBytes = 64 * 1024 * 1024;

export function check(condition, message = '数据格式或关联不正确，未写入') {
  if (!condition) throw new Error(message);
}

function ids(items) {
  const set = new Set();
  for (const row of items) {
    check(isRecord(row) && validId(row.id) && !set.has(row.id), '记录 ID 缺失或重复');
    set.add(row.id);
  }
  return set;
}

export function equipmentUses(data, equipment) {
  const uses = data.actions.filter((a) => a.equipment_id === equipment.id && !a.archived);
  const defaultUse = uses.find((a) => a.id === equipment.default_action_id);
  return defaultUse ? [defaultUse, ...uses.filter((a) => a.id !== defaultUse.id)] : uses;
}

export function retireUse(data, equipmentId, actionId) {
  const equipment = data.equipment.find((e) => e.id === equipmentId);
  check(equipment && !isCableStation(equipment), '关联的器械不存在');
  const defaultId = equipment.default_action_id;
  check(actionId !== defaultId, '不能删除默认用法');
  const action = data.actions.find((a) => a.id === actionId && a.equipment_id === equipmentId && !a.archived);
  check(action, '此用法已经不存在');
  action.archived = true;
}


export function addCableDefinition(data, { id, name, part }) {
  const label = name.trim();
  check(validId(id) && label.length > 0 && label.length <= 96 && Object.hasOwn(parts, part),
    '请填写用法名称和主力部位');
  const entries = [...cableBuiltins, ...(data.cable_definitions ?? [])];
  check(!entries.some((entry) => entry.id === id || normalizeCableName(entry.name) === normalizeCableName(label)),
    '目录中已有同名用法');
  (data.cable_definitions ??= []).push({ id, name: label, part });
}

// Every station uses the exact same metadata record for a directory action.
// Training history instead keeps the station and definition IDs together.
export function setCableNotes(data, definitionId, notes) {
  check(cableDirectory(data).some((entry) => entry.id === definitionId) &&
    isText(notes), '绳索动作关联无效');
  const index = data.cable_metadata?.findIndex((row) => row.definition_id === definitionId) ?? -1;
  // Legacy use images can be present in a valid backup. Editing notes must
  // not erase those archived bytes or make them visible again.
  const image = index < 0 ? null : data.cable_metadata[index].image;
  if (!notes.trim() && image == null) {
    if (index >= 0) data.cable_metadata.splice(index, 1);
    if (!data.cable_metadata?.length) delete data.cable_metadata;
    return;
  }
  const row = { definition_id: definitionId, notes, image: image ?? null };
  if (index >= 0) data.cable_metadata[index] = row;
  else (data.cable_metadata ??= []).push(row);
}

// Only a present, concrete station and a current definition may receive edits.
export function setCableStationNotes(data, equipmentId, definitionId, notes) {
  check(data.equipment.some(e => e.id === equipmentId && isCableStation(e)) &&
    cableDirectory(data).some(d => d.id === definitionId) && isText(notes), '绳索器械或动作不存在');
  const rows = data.cable_station_notes;
  const i = rows?.findIndex(n => n.equipment_id === equipmentId && n.definition_id === definitionId) ?? -1;
  if (!notes.trim()) {
    if (i !== -1) rows.splice(i, 1);
    if (!rows?.length) delete data.cable_station_notes;
  } else if (i !== -1) rows[i].notes = notes;
  else (data.cable_station_notes ??= []).push({ equipment_id: equipmentId, definition_id: definitionId, notes });
}

function legacyPhotoReferences(data) {
  return new Set(
    [
      ...data.equipment.map((e) => e.image),
      ...data.actions.map((a) => a.image),
      ...(data.cable_metadata ?? []).map((row) => row.image),
      ...data.gyms.map((g) => g.cover_image),
      ...workoutImages(data),
    ].filter((p) => p != null)
  );
}

function ordinaryReferences(data) {
  return new Set([...legacyPhotoReferences(data), ...(data.hiit_exercises ?? []).map(row => row.image).filter(Boolean)]);
}

export function references(data) {
  return new Set([...ordinaryReferences(data), ...momentPaths(data)]);
}

const planAmount = value => Number.isSafeInteger(value) && value >= 0 && value <= 9999;
const venueRequire = value => { if (!value) throw new Error('训练方案格式无效'); };
function venueRows(value, visit) {
  venueRequire(Array.isArray(value));
  const ids = new Set();
  for (const row of value) {
    venueRequire(isRecord(row) && validId(row.id) && row.id.trim() === row.id && !ids.has(row.id));
    ids.add(row.id);
    visit(row);
  }
}

// References may be stale after catalog edits, including in older v8 clients.
// Validate the identity shape, not the current availability of its owners.
export function validateVenuePlans(plans) {
  venueRows(plans, plan => {
    venueRequire(required(plan.name) && plan.name.length <= 160 &&
      (plan.gym_id === null ? plan.gym_name === '' : validId(plan.gym_id) && required(plan.gym_name)));
    venueRows(plan.items, item => {
      venueRequire(planAmount(item.warmup_sets) && planAmount(item.work_sets));
      const targets = new Set();
      venueRows(item.candidates, candidate => {
        const {type, equipment_id, action_id, cable_definition_id} = candidate;
        venueRequire(required(candidate.name) && typeof candidate.use === 'string' && Object.hasOwn(catalogTypes, type));
        if (type === 'cable') venueRequire(validId(equipment_id) && action_id === null && validId(cable_definition_id));
        else if (type === 'equipment') venueRequire(validId(equipment_id) && validId(action_id) && cable_definition_id === null);
        else venueRequire(equipment_id === null && validId(action_id) && cable_definition_id === null);
        const key = JSON.stringify([equipment_id,action_id,cable_definition_id]);
        venueRequire(!targets.has(key));
        targets.add(key);
      });
      venueRequire(item.candidates.length > 0);
    });
  });
}

export function validate(data, media) {
  check(
    isRecord(data) && data.version === version && collections.every((k) => Array.isArray(data[k]))
  );
  if (Object.hasOwn(data, 'calendar_plans')) {
    check(Array.isArray(data.calendar_plans), '日历计划格式无效');
    const dates = new Set();
    for (const plan of data.calendar_plans) {
      check(isRecord(plan) && validWorkoutDate(plan.date) && plan.date.length === 10 && !dates.has(plan.date) &&
        required(plan.theme) && plan.theme.length <= 120 &&
        (plan.gym_id === null ? plan.gym_name === '' : validId(plan.gym_id) && required(plan.gym_name)), '日历计划格式无效');
      dates.add(plan.date);
    }
  }
  if (Object.hasOwn(data, 'calendar_color_rules')) {
    const rules = data.calendar_color_rules;
    check(Array.isArray(rules), '日历颜色规则格式无效');
    ids(rules);
    for (const rule of rules) check(required(rule.pattern) && rule.pattern.length <= 120 && required(rule.color),
      '日历颜色规则格式无效');
  }
  if (Object.hasOwn(data, 'hiit_wods')) validateWods(data.hiit_wods);
  if (Object.hasOwn(data, 'hiit_exercises')) validateHiitExercises(data.hiit_exercises);
  if (Object.hasOwn(data, 'hiit_exercise_preset_revision'))
    check(Object.hasOwn(data, 'hiit_exercises') && Number.isSafeInteger(data.hiit_exercise_preset_revision) &&
      data.hiit_exercise_preset_revision >= 1, 'HIIT 预设版本格式无效');
  if (Object.hasOwn(data, 'training_ideas')) validatePlans(data.training_ideas);
  if (Object.hasOwn(data, 'training_plans')) validateVenuePlans(data.training_plans);
  validateWorkouts(data);
  validateCardio(data);
  if (Object.hasOwn(data, 'session_day_order')) {
    const order = data.session_day_order;
    const error = '当天训练排序格式无效';
    check(isDayOrderMap(order), error);
    // Old v8 clients understand neither this preference nor its references.
    // The referenced session may therefore have been deleted or moved. Accept
    // those stale references, but never show them for a different date or type.
    for (const [date, refs] of Object.entries(order)) {
      check(date.length === 10 && validWorkoutDate(date) && Array.isArray(refs) &&
        Array.from(refs).every(ref => typeof ref === 'string' && /^(strength|cardio):[A-Za-z0-9_-]{1,160}$/.test(ref) && ref.trim() === ref) &&
        new Set(refs).size === refs.length, error);
    }
  }
  const equipment = ids(data.equipment);
  const gyms = ids(data.gyms);
  if (Object.hasOwn(data, 'gym_order')) {
    const order = data.gym_order;
    // Missing gyms can result from edits in an older v8 client. Do not let an
    // obsolete display preference make an otherwise valid backup unreadable.
    check(isRecord(order) && order.version === 1 && Object.keys(order).length === 2 &&
      Array.isArray(order.ids) && order.ids.every(validId) && new Set(order.ids).size === order.ids.length,
    '健身房排序格式无效');
  }
  ids(data.actions);
  const byId = new Map(data.actions.map((a) => [a.id, a]));
  const machines = new Map(data.equipment.map((e) => [e.id, e]));
  check(!Object.hasOwn(data, 'cable_definitions') || Array.isArray(data.cable_definitions), '用法目录无效');
  const definitionIds = new Set(cableOriginalBuiltins.map((entry) => entry.id));
  const definitionNames = new Set(cableOriginalBuiltins.map((entry) => normalizeCableName(entry.name)));
  for (const def of data.cable_definitions ?? []) {
    check(isRecord(def) && validId(def.id) && !definitionIds.has(def.id) && required(def.name) &&
      def.name.length <= 96 && isText(def.part) && Object.hasOwn(parts, def.part) && !definitionNames.has(normalizeCableName(def.name)),
      '目录用法无效或有重复');
    definitionIds.add(def.id);
    definitionNames.add(normalizeCableName(def.name));
  }
  for (const preset of cableBuiltins) definitionIds.add(preset.id);
  check(!Object.hasOwn(data, 'cable_notes') &&
    (!Object.hasOwn(data, 'cable_metadata') || Array.isArray(data.cable_metadata)), '绳索动作资料无效');
  const cableMetadataIds = new Set();
  for (const row of data.cable_metadata ?? []) {
    check(isRecord(row) && definitionIds.has(row.definition_id) && isText(row.notes) &&
      (row.image === null || validPath(row.image)) && (row.notes.trim() || row.image) &&
      Object.keys(row).length === 3, '绳索动作资料关联无效');
    check(!cableMetadataIds.has(row.definition_id), '绳索动作资料重复');
    cableMetadataIds.add(row.definition_id);
  }
  check(!Object.hasOwn(data, 'cable_station_notes') || Array.isArray(data.cable_station_notes), '绳索器械备注无效');
  const stationNoteKeys = new Set();
  for (const row of data.cable_station_notes ?? []) {
    // Missing IDs can be left by older v8 clients deleting catalog entries.
    // Retain their text for the original IDs (including detached workouts).
    check(isRecord(row) && validId(row.equipment_id) && row.equipment_id !== genericCableStation.id &&
      (!machines.has(row.equipment_id) || isCableStation(machines.get(row.equipment_id))) &&
      validId(row.definition_id) && required(row.notes), '绳索器械备注关联无效');
    const key = row.equipment_id + ':' + row.definition_id;
    check(!stationNoteKeys.has(key), '绳索器械备注重复');
    stationNoteKeys.add(key);
  }
  check(!equipment.has(genericCableStation.id), '通用绳索站由应用内置');
  for (const e of data.equipment) {
    check(
      required(e.name) && optional(e.brand) && optional(e.model),
      '请填写器械名称并检查品牌和型号'
    );
    check(equipmentTypes.includes(e.type) && !Object.hasOwn(e, 'cable_station') &&
      !Object.hasOwn(e, 'free_weight'), '器械类型无效');
    if (isCableStation(e)) {
      check(!Object.hasOwn(e, 'default_action_id'), 'Cable Station 不设置默认用法');
    } else {
      const action = byId.get(e.default_action_id);
      check(validId(e.default_action_id) && action?.equipment_id === e.id && !action.archived,
        '器械必须有有效的默认用法');
    }
  }
  for (const gym of data.gyms) {
    check(required(gym.name) && optional(gym.city) && optional(gym.notes), '请填写健身房名称');
  }
  const covered = new Set(),
    variants = new Set();
  for (const a of data.actions) {
    check(optional(a.notes) && optional(a.variant) && optional(a.name) &&
      !Object.hasOwn(a, 'thumbnail'));
    check(!Object.hasOwn(a, 'archived') || typeof a.archived === 'boolean');
    check(
      Array.isArray(a.muscle_tags) &&
        a.muscle_tags.length === 1 &&
        isText(a.muscle_tags[0]) &&
        Object.hasOwn(parts, a.muscle_tags[0]),
      '请选择一个主力部位'
    );
    check(!isCableStation(machines.get(a.equipment_id)), 'Cable Station 的用法由目录统一提供');
    if (a.equipment_id === null) {
      check(required(a.name), '请填写动作名称');
      check(standaloneTypes.includes(a.type) && !Object.hasOwn(a, 'variant') &&
        !Object.hasOwn(a, 'archived') && !Object.hasOwn(a, 'brand') &&
        !Object.hasOwn(a, 'model'), '独立动作类型或字段无效');
    } else {
      check(!Object.hasOwn(a, 'type') && !Object.hasOwn(a, 'name'), '器械用法沿用所属器械的类型');
      check(equipment.has(a.equipment_id), '关联的器械不存在');
      if (a.archived) continue;
      const key = a.equipment_id + ':' + (a.variant ?? '').trim();
      check(!variants.has(key), '同一器械的动作变式不能重复');
      variants.add(key);
      covered.add(a.equipment_id);
    }
  }
  check(covered.size === data.equipment.filter((e) => !isCableStation(e)).length, '每台器械至少需要一个动作');
  const catalogIds = new Set(catalogEquipment(data).map(row => row.id));
  const pairs = new Set();
  for (const link of data.gym_equipment) {
    check(isRecord(link) && gyms.has(link.gym_id) && catalogIds.has(link.equipment_id));
    const key = link.gym_id + ':' + link.equipment_id;
    check(!pairs.has(key), '健身房关联重复');
    pairs.add(key);
  }
  // Prior v8 readers must reject (rather than partially understand) a HIIT
  // photo library. Sharing a path with an older entity could otherwise let
  // the old reader delete its last known owner and collect still-needed bytes.
  if (data.hiit_exercises?.some(row => row.image)) {
    const legacy = legacyPhotoReferences(data);
    check(data.hiit_exercises.every(row => !legacy.has(row.image)), 'HIIT 图片不能与其他资料共用同一路径');
  }
  check([...ordinaryReferences(data)].every(validPath), '图片缺失或引用无效');
  validateMoments(data, media);
  const paths = references(data);
  check(
    paths.size === media.size && [...paths].every((p) => (validPath(p) || momentPath(p)) && media.has(p)),
    '图片缺失或引用无效'
  );
  check(media.size <= 4088, '图片数量过多，无法完整备份');
  const bytes = [...media.values()].reduce((sum, file) => sum + file.size, 0);
  const metadataBytes=new Blob([JSON.stringify(data,null,2)]).size;
  check(metadataBytes<=maxMetadataBytes,'记录资料过多，无法完整备份');
  // Upper bound for all split JSON, manifest hashes, ZIP local/central headers
  // and filenames (even maximum-length permitted paths).
  check(bytes+metadataBytes < maxBytes - 1024 * 1024 - media.size * 1024,
    '资料超出完整备份的 512 MB 容量，请减少媒体');

}

// Pure draft mutations, committed only after validation and IndexedDB completion.
export function upsert(items, row) {
  const i = items.findIndex((x) => x.id === row.id);
  if (i < 0) items.push(row);
  else items[i] = { ...items[i], ...row };
}

function setLinks(data, anchor, id, other, selected) {
  const equipment = catalogEquipment(data);
  const primary = anchor === 'gym_id' ? data.gyms : equipment;
  const targets = anchor === 'gym_id' ? equipment : data.gyms;
  const validTargets = new Set(targets.map((row) => row.id));
  check(primary.some((row) => row.id === id) && [...selected].every((target) => validTargets.has(target)));
  const kept = new Set();
  data.gym_equipment = data.gym_equipment.filter((link) => {
    if (link[anchor] !== id) return true;
    if (!selected.has(link[other])) return false;
    // Keep existing row properties and order; future link metadata must survive.
    kept.add(link[other]);
    return true;
  });
  for (const target of selected) {
    if (!kept.has(target)) data.gym_equipment.push({ [anchor]: id, [other]: target });
  }
}

export function linkGyms(data, equipmentId, selectedGymIds) {
  setLinks(data, 'equipment_id', equipmentId, 'gym_id', selectedGymIds);
}

export function linkEquipment(data, gymId, selectedEquipmentIds) {
  setLinks(data, 'gym_id', gymId, 'equipment_id', selectedEquipmentIds);
}

// Saved workouts use detached labels and stable identity; catalog removal never cascades into them.
export function remove(data, kind, id) {
  if (kind === 'gyms') {
    data.gyms = data.gyms.filter((g) => g.id !== id);
    if (data.gym_order) {
      const remaining = new Set(data.gyms.map(gym => gym.id));
      data.gym_order.ids = data.gym_order.ids.filter(gymId => remaining.has(gymId));
      if (!data.gyms.length) delete data.gym_order;
    }
    data.gym_equipment = data.gym_equipment.filter((g) => g.gym_id !== id);
  } else if (kind === 'equipment') {
    check(id !== genericCableStation.id, '通用绳索站由应用内置');
    data.equipment = data.equipment.filter((e) => e.id !== id);
    data.actions = data.actions.filter((a) => a.equipment_id !== id);
    data.gym_equipment = data.gym_equipment.filter((g) => g.equipment_id !== id);
  } else {
    check(kind === 'actions');
    const action = data.actions.find((a) => a.id === id);
    if (action?.equipment_id != null) retireUse(data, action.equipment_id, id);
    else data.actions = data.actions.filter((a) => a.id !== id);
  }
}
