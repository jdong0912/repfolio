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
  // Image sequences are valid attachments, but must never become one still JPEG.
  let sequence = ext === 'webp' && s.slice(12,16) === 'VP8X' && !!(b[20] & 2);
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
    sequence = seen.has('moov') || /avis|msf1|hevc|hevx/.test(s.slice(8));
    complete = offset === blob.size && (ext === 'mp4'||ext === 'mov' ? seen.has('moov') && seen.has('mdat') : seen.has('meta'));
  }
  if (!complete) fail('不支持此文件格式或文件已损坏');
  return {sequence};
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
// Before IDAT a PNG declares animation, palette transparency and its native color type.
async function pngProfile(blob) {
  const ihdr=new Uint8Array(await blob.slice(12,26).arrayBuffer());
  if (String.fromCharCode(...ihdr.subarray(0,4))!=='IHDR') return 'keep';
  let alpha=ihdr[13]===4 || ihdr[13]===6;
  for (let pos=8, n=0; pos+12<=blob.size && n<128; n++) {
    const h=new Uint8Array(await blob.slice(pos,pos+8).arrayBuffer());
    const kind=String.fromCharCode(...h.subarray(4));
    if (kind==='acTL') return 'keep';
    if (kind==='tRNS') alpha=true;
    if (kind==='IDAT') return alpha?'inspect':'opaque';
    pos += 12 + new DataView(h.buffer).getUint32(0);
  }
  return 'keep';
}
// Inspect original pixels, not the resized result: WebKit can create fractional alpha
// on the edge of an opaque image, and resizing can erase a real one-pixel alpha detail.
function opaquePixels(node,width,height) {
  const tile=document.createElement('canvas');
  try {
    tile.width=Math.min(width,1024); tile.height=Math.min(height,256);
    if (Math.ceil(width/tile.width)*Math.ceil(height/tile.height)>512) return false;
    const ctx=tile.getContext('2d',{willReadFrequently:true});
    if (!ctx) return false;
    ctx.globalCompositeOperation='copy'; ctx.imageSmoothingEnabled=false;
    for (let y=0; y<height; y+=tile.height) for (let x=0; x<width; x+=tile.width) {
      const w=Math.min(tile.width,width-x), h=Math.min(tile.height,height-y);
      ctx.drawImage(node,x,y,w,h,0,0,w,h);
      const {data}=ctx.getImageData(0,0,w,h);
      for (let i=3; i<data.length; i+=4) if(data[i]!==255) return false;
    }
    return true;
  } finally {tile.width=tile.height=0;}
}
async function libraryPhoto(node, source, ext, width, height, sequence) {
  const keep={blob:source,ext,width,height};
  const edge=Math.max(width,height);
  if (edge<=2560 || sequence) return keep;
  const canvas=document.createElement('canvas');
  try {
    const profile=ext==='jpg'?'opaque':ext==='png'?await pngProfile(source):'inspect';
    if (profile==='keep' || (profile==='inspect' && !opaquePixels(node,width,height))) return keep;
    canvas.width=Math.max(1,Math.round(width*2560/edge));
    canvas.height=Math.max(1,Math.round(height*2560/edge));
    const ctx=canvas.getContext('2d',{alpha:false});
    if (!ctx) return keep;
    ctx.imageSmoothingEnabled=true; ctx.imageSmoothingQuality='high';
    // HTMLImageElement and its natural dimensions use the same displayed orientation.
    ctx.drawImage(node,0,0,canvas.width,canvas.height);
    const jpeg=await new Promise(ok=>canvas.toBlob(ok,'image/jpeg',.88));
    if (jpeg?.type!=='image/jpeg' || !jpeg.size || jpeg.size>=source.size) return keep;
    await verifyMomentFile(jpeg,'jpg');
    return {blob:jpeg,ext:'jpg',width:canvas.width,height:canvas.height};
  } catch {
    // This conversion is optional. The source already passed validation and decoded.
    return keep;
  } finally {
    canvas.width=canvas.height=0;
  }
}
export async function prepareMoment(file) {
  const ext = Object.keys(momentTypes).find(e => momentTypes[e] === file.type) ??
    (!file.type ? file.name?.toLowerCase().match(/\.(jpg|jpeg|png|webp|heic|heif|avif|mp4|mov|webm)$/)?.[1]?.replace('jpeg','jpg') : null);
  if (!ext) fail('请选择当前设备可显示的照片或可播放的短视频');
  const {sequence}=await verifyMomentFile(file, ext);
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
    canvas.width=canvas.height=0;
    const stored=video ? {blob,ext,width,height} : await libraryPhoto(node,blob,ext,width,height,sequence);
    const path = 'moments/' + crypto.randomUUID() + '.' + stored.ext, thumb = 'moments/' + crypto.randomUUID() + '.jpg';
    return {item:{path,thumb,width:stored.width,height:stored.height}, files:[[path,stored.blob],[thumb,preview]]};
  } finally {
    if (video) node.pause();
    node.removeAttribute('src');
    if (video) node.load();
    URL.revokeObjectURL(url);
  }
}

// Stage the complete picker selection before touching the editor's draft. Use bytes
// that will actually be kept, including previews; validation at commit still reserves
// all archive metadata/headers and enforces the complete backup limit.
export async function prepareMomentBatch(selected, remaining, active, prepare=prepareMoment) {
  const prepared=[];
  for (const file of selected) {
    if (!active()) return null;
    const next=await prepare(file);
    remaining-=next.files.reduce((total,[,blob])=>total+blob.size,0);
    if (remaining<0) fail('超出完整备份的 512 MB 容量，请减少媒体或缩短视频');
    prepared.push(next);
  }
  return active()?prepared:null;
}
