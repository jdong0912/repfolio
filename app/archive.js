import { fingerprint, storeWriter, readStore, storeArchiveSize } from './zip-store.js';
import {
  collections,
  isRecord,
  version,
  check,
  validPath,
  validate,
} from './model.js';
import { momentPath, momentMime, isVideoMoment } from './moment-model.js';
import { verifyMomentFile } from './moment-media.js';
import { types, verifyPhoto, mediaBlob } from './photos.js';
import { isPlanPreference } from './plan-model.js';
import { schema, readme } from './schema.js';

const encoder = new TextEncoder(),
  decoder = new TextDecoder('utf-8', { fatal: true });
const encode = (value) => encoder.encode(JSON.stringify(value, null, 2));
const counts = (data, media) =>
  Object.fromEntries([...collections.map((key) => [key, data[key].length]), ['media', media.size]]);
const customCount = (data) => data.cable_definitions?.length ?? 0;
const cardioCount = (data) => data.cardio?.length ?? 0;
const workoutCount = (data) => data.workouts?.length ?? 0;
// Empty preference values have no meaning and require no archive entry.
const dayOrderEntries = data => Object.entries(data.session_day_order ?? {}).filter(([, refs]) => refs.length);
const dayOrderCount = data => dayOrderEntries(data).length;
function verifySeed(manifest, data) {
  check(manifest.kind !== 'seed' || (customCount(data) === 0 && !Object.hasOwn(data, 'hiit_exercises') && !Object.hasOwn(data, 'hiit_wods') && !data.moments?.length && !data.training_ideas?.length && !data.training_plans?.length && !Object.keys(data).some(k=>isPlanPreference(k,data[k])) &&
    !(data.cable_metadata?.length) && !(data.cable_station_notes?.length) && !data.calendar_color_rules?.length && !data.calendar_plans?.length && !data.gym_order && dayOrderCount(data) === 0 && workoutCount(data) === 0 && cardioCount(data) === 0),
  '初始资源包不能包含自建目录用法、绳索动作资料、训练记录或私人排序');
}
function metadataFiles(data) {
  const files = { 'README.txt': encoder.encode(readme), 'schema.json': encode(schema) };
  const extra = { ...data };
  for (const table of collections) {
    files['data/' + table + '.json'] = encode(data[table]);
    delete extra[table];
  }
  const dayOrder = dayOrderEntries(data);
  if (dayOrder.length) extra.session_day_order = Object.fromEntries(dayOrder);
  else delete extra.session_day_order;
  files['data/catalog.json'] = encode(extra);
  return files;
}
function manifestBytes(data,media,manifest,hashes) {
  const dayOrder=dayOrderEntries(data);
  return encode({
    ...manifest,
    format: 'repfolio',
    bundleVersion: 1,
    dataVersion: version,
    complete: true,
    createdAt: new Date().toISOString(),
    schema: 'schema.json',
    counts: { ...counts(data, media), cable_definitions: customCount(data),
      cable_metadata: data.cable_metadata?.length ?? 0,
      ...(data.cable_station_notes?.length ? { cable_station_notes: data.cable_station_notes.length } : {}),
      ...(data.calendar_color_rules?.length ? { calendar_color_rules: data.calendar_color_rules.length } : {}),
      ...(Object.hasOwn(data, 'hiit_wods') ? { hiit_wods: data.hiit_wods.length } : {}),
      ...(Object.hasOwn(data, 'hiit_exercises') ? { hiit_exercises: data.hiit_exercises.length } : {}),
      ...(data.training_ideas?.length ? { training_ideas: data.training_ideas.length } : {}),
      ...(data.calendar_plans?.length ? { calendar_plans: data.calendar_plans.length } : {}),
      ...(data.training_plans?.length ? { training_plans: data.training_plans.length } : {}),
      ...(data.moments?.length ? { moments: data.moments.length } : {}),
      ...(dayOrder.length ? { session_day_order: dayOrder.length } : {}),
      workouts: workoutCount(data), cardio: cardioCount(data) },
    files: hashes,
  });
}

// Layout-only estimate: exact UTF-8 metadata and fixed-width SHA placeholders,
// plus actual Blob sizes and the same STORE header accounting used by pack.
// No decoding, checksum, original file read, or ZIP construction.
export function estimateArchive({data,media,manifest={}}) {
  const files=metadataFiles(data), sizes=new Map(), hashes={};
  const placeholder='0'.repeat(64);
  for(const [name,bytes] of Object.entries(files)){sizes.set(name,bytes.byteLength);hashes[name]=placeholder;}
  for(const [name,blob] of media){sizes.set(name,blob.size);hashes[name]=placeholder;}
  sizes.set('manifest.json',manifestBytes(data,media,manifest,hashes).byteLength);
  const total=storeArchiveSize(sizes);
  const parts=[0,0,0];
  for(const group of data.moments??[])for(const item of group.items){
    const amount=media.get(item.path).size+media.get(item.thumb).size;
    parts[isVideoMoment(item)?1:0]+=amount;
  }
  parts[2]=total-parts[0]-parts[1];
  return {total,parts};
}
export async function pack({ data, media, manifest = {} }) {
  validate(data, media);
  verifySeed(manifest, data);
  const files=metadataFiles(data);
  const hashes={}, writer=storeWriter();
  async function append(name,blob) {
    const {sha,crc}=await fingerprint(blob,name);
    hashes[name]=sha;writer.append(name,blob,crc);
  }
  for(const [name,bytes] of Object.entries(files)) await append(name,new Blob([bytes]));
  for(const [name,asset] of media) await append(name,mediaBlob(asset));
  files['manifest.json']=manifestBytes(data,media,manifest,hashes);
  const manifestBlob=new Blob([files['manifest.json']]);
  const {crc}=await fingerprint(manifestBlob,'manifest.json');
  writer.append('manifest.json',manifestBlob,crc);
  return writer.finish();
}

// ZIP payloads stay as Blob slices, even after verification.
export async function unpack(file, verify = verifyPhoto) {
  const allowed = [
    'README.txt',
    'manifest.json',
    'schema.json',
    'data/catalog.json',
    ...collections.map((k) => 'data/' + k + '.json'),
  ];
  const files=await readStore(file,name=>allowed.includes(name)||validPath(name)||momentPath(name));
  const names=new Set(files.keys());
  check(allowed.every(name=>files.has(name)),'备份不完整');
  async function verified(name) {
    const entry=files.get(name);
    const f=await fingerprint(entry.blob,name);
    check(f.crc===entry.crc,'ZIP 校验失败');return f.sha;
  }
  const json=async path=>JSON.parse(decoder.decode(await files.get(path).blob.arrayBuffer()));
  await verified('manifest.json');
  const manifest=await json('manifest.json');
  check(
    isRecord(manifest) &&
      manifest.format === 'repfolio' &&
      manifest.bundleVersion === 1 &&
      manifest.dataVersion === version,
    '不支持此备份版本，请使用新版 Repfolio 生成的资源包或备份'
  );
  check(
    typeof manifest.createdAt === 'string' &&
      Number.isFinite(Date.parse(manifest.createdAt)) &&
      manifest.complete === true &&
      manifest.schema === 'schema.json' &&
      isRecord(manifest.files) &&
      isRecord(manifest.counts) &&
      Object.keys(manifest.files).length === names.size - 1 &&
      allowed.every((n) => names.has(n)),
    '备份不完整'
  );
  for (const name of names) {
    if (name !== 'manifest.json') {
      check((await verified(name)) === manifest.files[name], '备份校验失败，文件可能损坏');
    }
  }
  const raw = await json('data/catalog.json');
  const declared = await json('schema.json');
  check(
    isRecord(raw) &&
      raw.version === manifest.dataVersion &&
      declared?.type === 'object' &&
      isRecord(declared.properties)
  );
  for (const table of collections) {
    check(!Object.hasOwn(raw, table));
    raw[table] = await json('data/' + table + '.json');
  }
  const data = raw,
    media = new Map();
  const previews = new Set((data.moments ?? []).flatMap(g => g.items.map(i=>i.thumb)));
  for (const path of names) {
    if (momentPath(path)) {
      const blob = files.get(path).blob.slice(0, files.get(path).blob.size, momentMime(path));
      await verifyMomentFile(blob, path.split('.').pop());
      if(previews.has(path)) await verify(blob);
      media.set(path, blob);
      continue;
    }
    if (!validPath(path)) continue;
    const blob = files.get(path).blob.slice(0, files.get(path).blob.size, types[path.split('.').pop()]);
    await verify(blob);
    media.set(path, blob);
  }
  validate(data, media);
  verifySeed(manifest, data);
  // An older v8 exporter preserves unknown catalog fields but not their counts.
  check((manifest.counts.moments ?? 0) === (data.moments?.length ?? 0), '瞬间数量不符');
  if (Object.hasOwn(manifest.counts, 'hiit_wods')) check(Object.hasOwn(data, 'hiit_wods') && manifest.counts.hiit_wods === data.hiit_wods.length, 'HIIT WOD 数量不符');
  if (Object.hasOwn(manifest.counts, 'hiit_exercises')) check(Object.hasOwn(data, 'hiit_exercises') && manifest.counts.hiit_exercises === data.hiit_exercises.length, 'HIIT 动作数量不符');
  if (Object.hasOwn(manifest.counts, 'training_ideas')) check(manifest.counts.training_ideas === (data.training_ideas?.length ?? 0), '训练思路数量不符');
  if (Object.hasOwn(manifest.counts, 'calendar_plans')) check(manifest.counts.calendar_plans === (data.calendar_plans?.length ?? 0), '日历计划数量不符');
  if (Object.hasOwn(manifest.counts, 'training_plans')) check(manifest.counts.training_plans === (data.training_plans?.length ?? 0), '训练方案数量不符');
  if (Object.hasOwn(manifest.counts, 'session_day_order')) {
    check(manifest.counts.session_day_order === dayOrderCount(data), '当天训练排序日期数量不符');
  }
  if (Object.hasOwn(manifest.counts, 'calendar_color_rules')) {
    check(manifest.counts.calendar_color_rules === (data.calendar_color_rules?.length ?? 0), '日历颜色规则数量不符');
  }
  if (Object.hasOwn(manifest.counts, 'cable_station_notes')) {
    check(manifest.counts.cable_station_notes === (data.cable_station_notes?.length ?? 0), '绳索器械备注数量不符');
  }
  check(manifest.counts.workouts === workoutCount(data), '训练记录数量不符');
  check(manifest.counts.cardio === cardioCount(data), '有氧记录数量不符');
  check(manifest.counts.cable_definitions === customCount(data) &&
    manifest.counts.cable_metadata === (data.cable_metadata?.length ?? 0), '目录用法或动作资料数量不符');
  for (const [key, count] of Object.entries(counts(data, media))) {
    check(manifest.counts[key] === count, '备份数量不符');
  }
  return { data, media, manifest };
}
