import { validWorkoutDate } from './workout-model.js';

export const momentTypes = Object.freeze({
  jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic:'image/heic', heif:'image/heif', avif:'image/avif', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm',
});
export const momentPath = p => typeof p === 'string' && /^moments\/[A-Za-z0-9_-]{1,160}\.(jpg|png|webp|heic|heif|avif|mp4|mov|webm)$/.test(p);
export const momentMime = p => momentTypes[p.split('.').pop()];
const goodId = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,160}$/.test(v);
const require = (c, m = '回忆录格式或附件无效') => { if (!c) throw new Error(m); };
export function momentPaths(data) {
  return (data.moments ?? []).flatMap(g => g.items.flatMap(i => [i.path, i.thumb]));
}
export function validateMoments(data, media) {
  if (!Object.hasOwn(data, 'moments')) return;
  require(Array.isArray(data.moments) && data.moments.length > 0);
  const ids = new Set(), paths = new Set(), groups = new Set();
  for (const g of data.moments) {
    require(g && goodId(g.id) && !ids.has(g.id) && validWorkoutDate(g.date) && g.date.length === 10);
    ids.add(g.id);
    require(g.gym_id === null ? g.gym_name === '' && g.city === '' :
      goodId(g.gym_id) && typeof g.gym_name === 'string' && g.gym_name.trim() && typeof g.city === 'string');
    const key = JSON.stringify([g.date, g.gym_id]);
    require(!groups.has(key) && Array.isArray(g.items) && g.items.length > 0);
    groups.add(key);
    for (const i of g.items) {
      require(i && momentPath(i.path) && momentPath(i.thumb) && i.thumb.endsWith('.jpg') && i.path !== i.thumb);
      for (const p of [i.path, i.thumb]) {
        require(!paths.has(p) && media.has(p) && media.get(p).type === momentMime(p) && media.get(p).size > 0);
        paths.add(p);
      }
      require(Number.isInteger(i.width) && Number.isInteger(i.height) && i.width > 0 && i.height > 0 &&
        i.width * i.height <= 64000000 && media.get(i.path).size <= 24 * 1024 * 1024 && media.get(i.thumb).size <= 2 * 1024 * 1024);
    }
  }
}
// Groups deliberately use a detached venue snapshot: removing a gym cannot erase a visit.
export function momentVenue(original, id, venues) {
  if (!id) return {gym_id:null,gym_name:'',city:''};
  if (id === original?.gym_id) return {gym_id:id,gym_name:original.gym_name,city:original.city};
  const venue=venues.find(g=>g.id===id);
  require(venue, '健身房已变更，请重新选择');
  return {gym_id:id,gym_name:venue.name,city:venue.city ?? ''};
}
export function writeMoment(data, media, original, next, files = new Map()) {
  const rows = data.moments ?? [];
  const previous = rows.find(x => x.id === next.id);
  require(original ? previous && JSON.stringify(previous) === JSON.stringify(original) : !previous, '回忆已更新，请重新打开');
  require(next.items.length && validWorkoutDate(next.date), '请选择日期并添加照片或视频');
  const other = rows.find(g => g.id !== next.id && g.date === next.date && g.gym_id === next.gym_id);
  if (original && other) throw new Error('这一天在此地点已有回忆，请在原分组中添加');
  if (next.gym_id && original?.gym_id !== next.gym_id)
    require(data.gyms.some(g => g.id === next.gym_id), '健身房已变更，请重新选择');
  if (!data.moments) data.moments = rows;
  if (other) other.items.push(...next.items); // Additive, preserves the original and its order.
  else if (previous) Object.assign(previous, next);
  else rows.push(next);
  for (const [p, f] of files) { require(momentPath(p) && !media.has(p)); media.set(p, f); }
}
export function deleteMoment(data, original) {
  const i = data.moments?.findIndex(g => g.id === original.id) ?? -1;
  require(i !== -1 && JSON.stringify(data.moments[i]) === JSON.stringify(original), '回忆已更新，请重新打开');
  data.moments.splice(i, 1);
  if (!data.moments.length) delete data.moments;
}
export const isVideoMoment = item => momentMime(item.path).startsWith('video/');
