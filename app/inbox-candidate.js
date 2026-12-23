// A narrow, untrusted wire format. The relay, sender and browser use this same
// parser. No external URLs, catalog IDs, history or arbitrary fields cross it.
import { check, parts, newId, validPath, isRecord, validate } from './model.js';

export const maxImageBytes = 384 * 1024;
export const maxImageEdge = 1600;
export const maxCandidateBytes = 544 * 1024;
export const candidateIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const receiptTagPattern = /^"[0-9a-f]{64}"$/;
const validReceiptTag = tag => typeof tag === 'string' && receiptTagPattern.test(tag);
const invalid = '器械候选资料格式无效';
const badPhoto = '候选图片格式无效或尺寸过大';
const allowedKeys = (record, keys, optional = []) =>
  isRecord(record) && keys.every(key => Object.hasOwn(record, key)) &&
  Object.keys(record).every(key => keys.includes(key) || optional.includes(key));
const label = (value, max) => typeof value === 'string' &&
  value.trim().length > 0 && value.length <= max &&
  !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value);
const normalized = str => String(str ?? '').normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
const imageTypes = ['image/jpeg', 'image/png'];

export function imageBytes(image) {
  check(allowedKeys(image, ['mime', 'base64']) && imageTypes.includes(image.mime), badPhoto);
  const b64 = image.base64;
  check(typeof b64 === 'string' && b64.length > 0 &&
    b64.length <= Math.ceil(maxImageBytes / 3) * 4 && b64.length % 4 === 0 &&
    /^[A-Za-z0-9+/]+={0,2}$/.test(b64), badPhoto);
  const binary = atob(b64);
  check(binary.length <= maxImageBytes && btoa(binary) === b64, badPhoto);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

// Reject oversized dimensions before passing bytes to an image decoder. PNG
// animations are not part of this wire format. The browser still performs a
// full decode and re-encodes pixels: these header checks are only a preflight.
export function imageDimensions(bytes, mime) {
  check(bytes instanceof Uint8Array && bytes.length <= maxImageBytes, badPhoto);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let width, height;
  const matches = (start, sequence) => sequence.every((byte, i) => bytes[start + i] === byte);
  if (mime === 'image/png') {
    check(matches(0, [137,80,78,71,13,10,26,10]), badPhoto);
    let offset = 8, first = true, foundEnd = false, foundData = false;
    while (offset + 12 <= bytes.length) {
      const length = view.getUint32(offset);
      const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
      const end = offset + 12 + length;
      check(end <= bytes.length && /^[A-Za-z]{4}$/.test(type), badPhoto);
      if (first) {
        check(type === 'IHDR' && length === 13, badPhoto);
        width = view.getUint32(offset + 8);
        height = view.getUint32(offset + 12);
        first = false;
      } else {
        check(type !== 'IHDR' && !['acTL','fcTL','fdAT'].includes(type), badPhoto);
      }
      if (type === 'IDAT') foundData = true;
      if (type === 'IEND') {
        check(length === 0 && end === bytes.length && foundData, badPhoto);
        foundEnd = true;
        break;
      }
      offset = end;
    }
    check(foundEnd, badPhoto);
  } else if (mime === 'image/jpeg') {
    check(matches(0, [255,216]) && matches(bytes.length - 2, [255,217]), badPhoto);
    // Only the common baseline/extended/progressive encodings; reject other
    // frame types (lossless, hierarchical, arithmetic etc.) at the boundary.
    let offset = 2, foundScan = false, foundEnd = false, scanning = false;
    while (offset < bytes.length) {
      if (scanning) {
        // Entropy-coded bytes may include stuffed FF00 and restart markers.
        // Scan to each real marker, including markers between progressive
        // scans, so a malicious late second frame cannot evade the limit.
        while (offset < bytes.length && bytes[offset] !== 255) offset++;
      }
      check(bytes[offset++] === 255, badPhoto);
      while (bytes[offset] === 255) offset++;
      const marker = bytes[offset++];
      if (scanning && (marker === 0 || (marker >= 208 && marker <= 215))) continue;
      scanning = false;
      if (marker === 217) {
        check(offset === bytes.length && foundScan, badPhoto);
        foundEnd = true;
        break;
      }
      check(marker !== 0 && marker !== 216 && !(marker >= 208 && marker <= 215) &&
        offset + 2 <= bytes.length, badPhoto);
      const length = view.getUint16(offset), end = offset + length;
      check(length >= 2 && end <= bytes.length, badPhoto);
      if ([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker)) {
        check([192,193,194].includes(marker) && width === undefined &&
          !foundScan && length >= 8 && bytes[offset + 2] === 8, badPhoto);
        height = view.getUint16(offset + 3);
        width = view.getUint16(offset + 5);
      }
      if (marker === 218) {
        check(width !== undefined, badPhoto);
        foundScan = scanning = true;
      }
      offset = end;
    }
    check(foundScan && foundEnd, badPhoto);
  } else {
    throw new Error(badPhoto);
  }
  check(width > 0 && width <= maxImageEdge && height > 0 && height <= maxImageEdge, badPhoto);
  return { width, height };
}

export function validateCandidate(raw) {
  const cable = raw?.version === 2 && raw.kind === 'cable';
  check((cable || raw?.version === 1) &&
    allowedKeys(raw, ['version','id','brand','name','model',cable ? 'kind' : 'actions','image'], ['gym']) &&
    typeof raw.id === 'string' && candidateIdPattern.test(raw.id) &&
    label(raw.brand, 80) && label(raw.name, 120) && label(raw.model, 80) &&
    (!Object.hasOwn(raw, 'gym') || label(raw.gym, 120)) &&
    (cable || (Array.isArray(raw.actions) && raw.actions.length >= 1 && raw.actions.length <= 8)), invalid);
  const names = new Set();
  for (const [index, action] of (raw.actions ?? []).entries()) {
    check(allowedKeys(action, ['muscle'], index === 0 ? ['name'] : []) ||
      allowedKeys(action, ['name','muscle']), invalid);
    check(typeof action.muscle === 'string' && Object.hasOwn(parts, action.muscle), invalid);
    if (!Object.hasOwn(action, 'name')) {
      check(index === 0, invalid);
      continue;
    }
    check(label(action.name, 96) && !names.has(normalized(action.name)), invalid);
    names.add(normalized(action.name));
  }
  imageDimensions(imageBytes(raw.image), raw.image.mime);
  // Return only the accepted vocabulary, without carrying unknown properties
  // or object identities. Original spelling is preserved, apart from trim.
  const clean = {
    version: raw.version, id: raw.id, brand: raw.brand.trim(), name: raw.name.trim(),
    model: raw.model.trim(), ...(cable ? {kind:'cable'} : {actions: raw.actions.map(action => Object.hasOwn(action, 'name') ?
      { name: action.name.trim(), muscle: action.muscle } : { muscle: action.muscle })}),
    image: { mime: raw.image.mime, base64: raw.image.base64 },
  };
  if (Object.hasOwn(raw, 'gym')) clean.gym = raw.gym.trim();
  return clean;
}

export function candidateStatus(data, candidate, receiptTag) {
  const gymMatches = candidate.gym ? data.gyms.filter(g => normalized(g.name) === normalized(candidate.gym)) : [];
  const receipts = data.equipment.filter(e => e.inbox_candidate_id === candidate.id);
  if (receipts.length) {
    const receipt = receipts[0];
    const state = receipts.length === 1 && validReceiptTag(receiptTag) &&
      receipt.inbox_candidate_tag === receiptTag ? 'imported' : 'conflict';
    return { state, equipment: receipt, gymMatches };
  }
  const duplicate = data.equipment.find(e =>
    normalized(e.brand) === normalized(candidate.brand) && normalized(e.model) === normalized(candidate.model));
  if (duplicate) return { state: 'duplicate', equipment: duplicate, gymMatches };
  return { state: 'new', gymMatches };
}

// This path only runs in the browser. Full decode, bounded dimensions and
// pixel re-encoding strip metadata and trailing or ancillary content before
// storing the image locally. Preserve PNG alpha and JPEG's native format.
export async function prepareCandidate(raw) {
  const candidate = validateCandidate(raw);
  const blob = new Blob([imageBytes(candidate.image)], { type: candidate.image.mime });
  const url = URL.createObjectURL(blob);
  const image = new Image();
  let canvas;
  try {
    image.src = url;
    await image.decode();
    const width = image.naturalWidth, height = image.naturalHeight;
    check(width > 0 && width <= maxImageEdge && height > 0 && height <= maxImageEdge, badPhoto);
    canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    check(ctx, badPhoto);
    ctx.drawImage(image, 0, 0);
    const file = await new Promise(resolve => canvas.toBlob(resolve, blob.type, 0.9));
    check(file instanceof Blob && file.type === blob.type && file.size > 0 &&
      file.size <= 10 * 1024 * 1024, badPhoto);
    const { photoSelection } = await import('./photos.js');
    const photo = await photoSelection(file);
    return { candidate, photo };
  } catch {
    throw new Error(badPhoto);
  } finally {
    URL.revokeObjectURL(url);
    if (canvas) canvas.width = canvas.height = 0;
  }
}

// A pure mutation of the caller's draft; the existing storage.edit() must
// validate and commit the entire draft/media pair in one revision-checked
// transaction before the caller acknowledges receipt to the relay.
export function appendCandidate(data, media, prepared, { gymId = null, receiptTag } = {}) {
  check(validReceiptTag(receiptTag), '器械候选版本无效，未添加');
  const candidate = validateCandidate(prepared.candidate);
  const status = candidateStatus(data, candidate, receiptTag);
  check(status.state !== 'conflict', '器械候选版本已变更，未添加');
  if (status.state === 'imported') return status.equipment.id;
  check(status.state !== 'duplicate', '已有相同品牌和型号的器械，未添加');
  check(gymId === null || status.gymMatches.some(g => g.id === gymId),
    '候选健身房关联已变更，未添加');
  const photo = prepared.photo;
  check(photo?.file instanceof Blob && photo.file.type === candidate.image.mime &&
    photo.file.size > 0 && photo.file.size <= 10 * 1024 * 1024 &&
    validPath(photo.key) && !media.has(photo.key), badPhoto);
  const equipmentId = newId();
  const actions = (candidate.actions ?? []).map(({name, muscle}) => ({
    id: newId(), equipment_id: equipmentId, variant: name ?? null, muscle_tags: [muscle], notes: '',
  }));
  data.equipment.push({
    id: equipmentId, type: candidate.kind ?? 'equipment', brand: candidate.brand, name: candidate.name,
    model: candidate.model, ...(actions.length ? {default_action_id:actions[0].id} : {}), image: photo.key,
    // A relay id is not the equipment id. The receipt remains on normal edits
    // and in complete backups so an interrupted acknowledgement is harmless.
    inbox_candidate_id: candidate.id, inbox_candidate_tag: receiptTag,
  });
  data.actions.push(...actions);
  media.set(photo.key, photo.file);
  if (gymId !== null) data.gym_equipment.push({ gym_id: gymId, equipment_id: equipmentId });
  validate(data, media);
  return equipmentId;
}
