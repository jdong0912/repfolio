import { momentTypes } from './moment-model.js';

const MiB = 1024 * 1024;
const fail = msg => { throw new Error(msg); };
export async function verifyMomentFile(blob, ext) {
  if (blob.size <= 0 || blob.size > 24 * MiB) fail('单个媒体文件需在 24 MB 以内');
  const b = new Uint8Array(await blob.slice(0, 32).arrayBuffer());
  const s = String.fromCharCode(...b);
  const valid = ext === 'jpg' ? b[0] === 255 && b[1] === 216 && b[2] === 255 :
    ext === 'png' ? s.startsWith('\x89PNG\r\n\x1a\n') : ext === 'webp' ? s.startsWith('RIFF') && s.slice(8,12) === 'WEBP' :
    ['heic','heif','avif'].includes(ext) ? s.slice(4,8) === 'ftyp' &&
      (ext === 'avif' ? /avif|avis/.test(s.slice(8)) : /heic|heix|hevc|hevx|mif1|msf1/.test(s.slice(8))) :
    ext === 'webm' ? b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3 :
    (ext === 'mp4' || ext === 'mov') && s.slice(4,8) === 'ftyp' && !/^(avif|avis|hei.|mif1|msf1)$/.test(s.slice(8,12));
  // Check container ends before accepting a file with a valid-looking prefix.
  // This is codec-independent so restoring an intact clip does not depend on this browser playing it.
  const tail = new Uint8Array(await blob.slice(-12).arrayBuffer());
  let complete = valid;
  if (ext === 'jpg') complete &&= tail.at(-2) === 255 && tail.at(-1) === 217;
  if (ext === 'png') complete &&= String.fromCharCode(...tail.slice(4,8)) === 'IEND';
  if (ext === 'webp') complete &&= b.length >= 12 && new DataView(b.buffer).getUint32(4,true) + 8 === blob.size;
  if (complete && ['mp4','mov','avif','heic','heif'].includes(ext)) {
    // Walk only the top-level header (no EXIF, GPS, time or metadata decoding).
    const seen = new Set(); let offset = 0, count = 0;
    while (offset + 8 <= blob.size && ++count <= 4096) {
      const h = new Uint8Array(await blob.slice(offset,offset+16).arrayBuffer()), v = new DataView(h.buffer);
      let size = v.getUint32(0), header = 8;
      if (size === 1) { if(h.length<16) break; size=Number(v.getBigUint64(8)); header=16; }
      if (size === 0) size=blob.size-offset;
      if (size<header || size>blob.size-offset || !Number.isSafeInteger(size)) break;
      seen.add(String.fromCharCode(...h.slice(4,8))); offset+=size;
    }
    complete = offset === blob.size && (ext === 'mp4'||ext === 'mov' ? seen.has('moov') && seen.has('mdat') : seen.has('meta'));
  }
  if (!complete) fail('不支持此文件格式或文件已损坏');
}
function waitFor(node, name, activate) {
  return new Promise((ok, bad) => {
    const controller = new AbortController();
    const done = err => { clearTimeout(timer); controller.abort(); err ? bad(err) : ok(); };
    const timer = setTimeout(() => done(new Error('无法读取此媒体，请换用兼容格式')), 12000);
    node.addEventListener(name, () => done(), {signal:controller.signal,once:true});
    node.addEventListener('error', () => done(new Error('当前设备无法解码此媒体')), {signal:controller.signal,once:true});
    try { activate(); } catch(e) {done(e);}
  });
}
export async function prepareMoment(file) {
  const ext = Object.keys(momentTypes).find(e => momentTypes[e] === file.type) ??
    (!file.type ? file.name?.toLowerCase().match(/\.(jpg|jpeg|png|webp|heic|heif|avif|mp4|mov|webm)$/)?.[1]?.replace('jpeg','jpg') : null);
  if (!ext) fail('请选择当前设备可显示的照片或可播放的短视频');
  await verifyMomentFile(file, ext);
  const type = momentTypes[ext], blob = file.type === type ? file : file.slice(0,file.size,type);
  const video = type.startsWith('video/'), node = document.createElement(video ? 'video' : 'img');
  const url = URL.createObjectURL(blob);
  try {
    if (video) {
      node.muted = true; node.playsInline = true; node.preload = 'auto';
      await waitFor(node, 'loadeddata', () => { node.src = url; node.load(); });
      if (!Number.isFinite(node.duration) || node.duration <= 0 || node.duration > 120) fail('请选择两分钟以内的短视频');
      if (node.duration > .1) await waitFor(node, 'seeked', () => { node.currentTime = Math.min(.15,node.duration / 2); });
    } else { await waitFor(node, 'load', () => {node.src = url;}); }
    const width = video ? node.videoWidth : node.naturalWidth, height = video ? node.videoHeight : node.naturalHeight;
    if (!width || !height || width * height > 64000000) fail('图片或视频分辨率过高');
    const scale = Math.min(1,840 / Math.max(width,height)), canvas = document.createElement('canvas');
    canvas.width = Math.max(1,Math.round(width * scale)); canvas.height = Math.max(1,Math.round(height * scale));
    const ctx = canvas.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(node,0,0,canvas.width,canvas.height);
    const preview = await new Promise(ok => canvas.toBlob(ok,'image/jpeg',.83));
    if (!preview || preview.size > 2 * MiB) fail('无法创建预览');
    const path = 'moments/' + crypto.randomUUID() + '.' + ext, thumb = 'moments/' + crypto.randomUUID() + '.jpg';
    return {item:{path,thumb,width,height}, files:[[path,blob],[thumb,preview]]};
  } finally {
    if (video) { node.pause(); node.removeAttribute('src'); node.load(); }
    URL.revokeObjectURL(url);
  }
}
