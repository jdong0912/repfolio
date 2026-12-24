import { zipSync, unzipSync, ZipPassThrough } from 'fflate';
import {
  collections,
  isRecord,
  version,
  check,
  validPath,
  validate,
  maxBytes,
} from './model.js';
import { momentPath, momentMime } from './moment-model.js';
import { verifyMomentFile } from './moment-media.js';
import { types, verifyPhoto } from './photos.js';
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
  check(manifest.kind !== 'seed' || (customCount(data) === 0 && !data.moments?.length && !data.training_ideas?.length && !Object.keys(data).some(k=>isPlanPreference(k,data[k])) &&
    !(data.cable_metadata?.length) && !(data.cable_station_notes?.length) && !data.calendar_color_rules?.length && !data.gym_order && dayOrderCount(data) === 0 && workoutCount(data) === 0 && cardioCount(data) === 0),
  '初始资源包不能包含自建目录用法、绳索动作资料、训练记录或私人排序');
}
async function digest(bytes) {
  const sum = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(sum), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function pack({ data, media, manifest = {} }) {
  validate(data, media);
  verifySeed(manifest, data);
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
  for (const [path, blob] of media) files[path] = new Uint8Array(await blob.arrayBuffer());
  const hashes = {};
  for (const [name, bytes] of Object.entries(files)) hashes[name] = await digest(bytes);
  files['manifest.json'] = encode({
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
      ...(data.training_ideas?.length ? { training_ideas: data.training_ideas.length } : {}),
      ...(data.moments?.length ? { moments: data.moments.length } : {}),
      ...(dayOrder.length ? { session_day_order: dayOrder.length } : {}),
      workouts: workoutCount(data), cardio: cardioCount(data) },
    files: hashes,
  });
  const zip = zipSync(files, { level: 0 });
  check(zip.byteLength <= maxBytes, '文件超出备份容量');
  return new Blob([zip], { type: 'application/zip' });
}

// fflate extracts bytes without checking ZIP checksums. Verify both directory and
// local headers, including the manifest, before trusting the content hashes.
function inspectZip(bytes, end, files, names) {
  const view = new DataView(bytes.buffer);
  const u16 = (n) => view.getUint16(n, true),
    u32 = (n) => view.getUint32(n, true);
  let at = u32(end + 16);
  check(at + u32(end + 12) === end && u16(end + 8) === names.size && u16(end + 10) === names.size);
  for (const name of names) {
    const local = u32(at + 42);
    check(u32(at) === 0x02014b50 && u32(local) === 0x04034b50 && u16(local + 8) === 0);
    const localName = decoder.decode(bytes.subarray(local + 30, local + 30 + u16(local + 26)));
    check(
      localName === name &&
        u32(local + 18) === files[name].length &&
        u32(local + 22) === files[name].length
    );
    const stream = new ZipPassThrough(name);
    stream.ondata = () => {};
    stream.push(files[name], true);
    check(stream.crc >>> 0 === u32(at + 16) && u32(at + 16) === u32(local + 14), 'ZIP 校验失败');
    at += 46 + u16(at + 28) + u16(at + 30) + u16(at + 32);
  }
  check(at === end);
}

// Only accept our bounded, uncompressed ZIP dialect. Never extract paths to a filesystem.
export async function unpack(file, verify = verifyPhoto) {
  check(file.size > 0 && file.size <= maxBytes, '请使用 64 MB 以内的 Repfolio 备份');
  const names = new Set();
  const allowed = [
    'README.txt',
    'manifest.json',
    'schema.json',
    'data/catalog.json',
    ...collections.map((k) => 'data/' + k + '.json'),
  ];
  let total = 0;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(bytes.buffer);
  const end = bytes.length - 22;
  check(
    end > 0 &&
      view.getUint32(end, true) === 0x06054b50 &&
      view.getUint16(end + 10, true) <= 4096 &&
      view.getUint16(end + 8, true) === view.getUint16(end + 10, true) &&
      view.getUint32(end + 16, true) < end,
    '备份目录无效或超出文件数量限制'
  );
  const files = unzipSync(bytes, {
    filter(entry) {
      total += entry.size;
      check(
        entry.compression === 0 &&
          entry.size === entry.originalSize &&
          total <= file.size &&
          !names.has(entry.name) &&
          (allowed.includes(entry.name) || validPath(entry.name) || momentPath(entry.name)),
        '备份包含不支持的文件或压缩方式'
      );
      names.add(entry.name);
      return true;
    },
  });
  inspectZip(bytes, end, files, names);
  const json = (path) => JSON.parse(decoder.decode(files[path]));
  const manifest = json('manifest.json');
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
      check((await digest(files[name])) === manifest.files[name], '备份校验失败，文件可能损坏');
    }
  }
  const raw = json('data/catalog.json');
  check(
    isRecord(raw) &&
      raw.version === manifest.dataVersion &&
      json('schema.json')?.type === 'object' &&
      isRecord(json('schema.json').properties)
  );
  for (const table of collections) {
    check(!Object.hasOwn(raw, table));
    raw[table] = json('data/' + table + '.json');
  }
  const data = raw,
    media = new Map();
  const previews = new Set((data.moments ?? []).flatMap(g => g.items.map(i=>i.thumb)));
  for (const path of names) {
    if (momentPath(path)) {
      const blob = new Blob([files[path]], {type: momentMime(path)});
      await verifyMomentFile(blob, path.split('.').pop());
      if(previews.has(path)) await verify(blob);
      media.set(path, blob);
      continue;
    }
    if (!validPath(path)) continue;
    const blob = new Blob([files[path]], { type: types[path.split('.').pop()] });
    await verify(blob);
    media.set(path, blob);
  }
  validate(data, media);
  verifySeed(manifest, data);
  // An older v8 exporter preserves unknown catalog fields but not their counts.
  check((manifest.counts.moments ?? 0) === (data.moments?.length ?? 0), '回忆数量不符');
  if (Object.hasOwn(manifest.counts, 'training_ideas')) check(manifest.counts.training_ideas === (data.training_ideas?.length ?? 0), '训练思路数量不符');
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
