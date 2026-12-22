// Accept only non-interlaced, 8-bit RGB/RGBA PNG without ancillary chunks.
// The sender re-encodes source photos into this format, which removes metadata and
// avoids remote image fetches or content sniffing. Bound chunks, dimensions, and inflate output.
const signature = [137,80,78,71,13,10,26,10];
const table = Uint32Array.from({length:256},(_,i) => {
  for (let bit = 0; bit < 8; bit++) i = (i & 1) ? (0xedb88320 ^ (i >>> 1)) : i >>> 1;
  return i >>> 0;
});
function crc(bytes) {
  let sum = 0xffffffff;
  for (const b of bytes) sum = table[(sum ^ b)&255] ^ (sum >>> 8);
  return (sum ^ 0xffffffff) >>> 0;
}
function check(condition) { if (!condition) throw new Error('Invalid PNG'); }
export async function validatePng(bytes) {
  check(bytes.length <= 384*1024 && bytes.length >= 57 && signature.every((b,i) => bytes[i]===b));
  const view = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  let offset = 8, count = 0, ended = false, width, height, channels;
  const parts = []; let compressedLength = 0;
  while (offset < bytes.length) {
    check(++count <= 64 && offset+12 <= bytes.length);
    const length = view.getUint32(offset); const type = String.fromCharCode(...bytes.subarray(offset+4,offset+8));
    const start = offset+8, end = start+length;
    check(end+4 <= bytes.length && crc(bytes.subarray(offset+4,end)) === view.getUint32(end));
    if (count===1) {
      check(type==='IHDR' && length===13);
      width=view.getUint32(start); height=view.getUint32(start+4);
      channels = bytes[start+9]===2 ? 3 : bytes[start+9]===6 ? 4 : 0;
      check(width>0 && width<=768 && height>0 && height<=768 && channels && bytes[start+8]===8 && bytes[start+10]===0 && bytes[start+11]===0 && bytes[start+12]===0);
    } else if (type==='IDAT') {
      check(length>0 && !ended); parts.push(bytes.subarray(start,end)); compressedLength+=length;
    } else if (type==='IEND') {
      check(length===0 && parts.length && end+4===bytes.length); ended=true;
    } else check(false);
    offset=end+4;
  }
  check(ended);
  const compressed = new Uint8Array(compressedLength); let pos=0;
  for (const part of parts) { compressed.set(part,pos); pos+=part.length; }
  const reader=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  const rowBytes=width*channels+1, expected=height*rowBytes; let length=0;
  try {
    while (true) {
      const {value,done}=await reader.read(); if(done) break;
      // Filters 0-4 are the complete defined image scanline encodings. All channel values are legal.
      check(length+value.length<=expected);
      let rowStart=(rowBytes-length%rowBytes)%rowBytes;
      for (;rowStart<value.length;rowStart+=rowBytes) check(value[rowStart]<=4);
      length+=value.length;
    }
    check(length===expected);
  } catch (error) { await reader.cancel().catch(()=>{}); throw error; }
  finally { reader.releaseLock(); }
  return {width,height};
}
