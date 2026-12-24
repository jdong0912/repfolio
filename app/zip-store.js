// Repfolio's ZIP v1 STORE-only dialect. Build with immutable Blob parts, and
// inspect bounded slices; never allocate an ArrayBuffer for the whole archive.
import { ZipPassThrough } from 'fflate';
import { check, maxBytes, maxMetadataBytes } from './model.js';
const encoder = new TextEncoder(), decoder = new TextDecoder('utf-8', {fatal:true});
const localBytes=30, centralBytes=46, endBytes=22;
export function storeArchiveSize(sizes){
  let total=endBytes;
  for(const [name,size] of sizes) total+=localBytes+centralBytes+2*encoder.encode(name).length+size;
  return total;
}
const signatures = {local:0x04034b50, central:0x02014b50, end:0x06054b50};
const view = bytes => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const words = (length, sig) => {
  const bytes = new Uint8Array(length), v = view(bytes);
  v.setUint32(0,sig,true);
  return {bytes,u16:(at,n)=>v.setUint16(at,n,true),u32:(at,n)=>v.setUint32(at,n,true)};
};
const read = async (blob, begin, end) => {
  check(Number.isSafeInteger(begin) && Number.isSafeInteger(end) && begin>=0 && end>=begin && end<=blob.size,'备份目录无效');
  const bytes = new Uint8Array(await blob.slice(begin,end).arrayBuffer());
  check(bytes.length===end-begin,'备份文件读取失败');
  return bytes;
};
const bad = '备份目录无效或超出文件数量限制';
const unsupported = '备份包含不支持的文件或压缩方式';
const maxDirectoryBytes = 2 * 1024 * 1024;
const maxNameBytes = 200;
const maxMediaBytes = 24 * 1024 * 1024;

// A native SHA operation needs contiguous bytes. Bound each individual read
// (24 MiB media / 64 MiB metadata) and discard it before reading another entry.
export async function fingerprint(blob, name) {
  check(blob.size <= (name.startsWith('media/') || name.startsWith('moments/') ? maxMediaBytes : maxMetadataBytes), '单个备份条目过大');
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const crc = new ZipPassThrough(name);
  crc.ondata = () => {};
  crc.push(bytes,true);
  const sum = await crypto.subtle.digest('SHA-256',bytes);
  return { crc:crc.crc >>> 0, sha:Array.from(new Uint8Array(sum),b=>b.toString(16).padStart(2,'0')).join('') };
}
export function storeWriter() {
  const parts=[], central=[], names=new Set();
  let offset=0, directorySize=0, metadataSize=0;
  function append(name, blob, crc) {
    const path=encoder.encode(name);
    check(path.length>0 && path.length<=maxNameBytes && !names.has(name) && names.size<4096,bad);
    names.add(name);
    if(!name.startsWith('media/')&&!name.startsWith('moments/')){
      metadataSize+=blob.size;check(metadataSize<=maxMetadataBytes+2*1024*1024,'记录资料过多，无法完整备份');
    }
    const local=words(localBytes,signatures.local);
    local.u16(4,20); // required version; STORE, flags zero; ASCII paths
    local.u16(12,33); // DOS date 1980-01-01 (ZIP's earliest valid date)
    local.u32(14,crc); local.u32(18,blob.size); local.u32(22,blob.size); local.u16(26,path.length);
    const item=words(centralBytes,signatures.central);
    item.u16(4,20); item.u16(6,20); item.u16(14,33);
    item.u32(16,crc); item.u32(20,blob.size); item.u32(24,blob.size);
    item.u16(28,path.length); item.u32(42,offset);
    parts.push(local.bytes,path,blob);
    central.push(item.bytes,path);
    offset+=localBytes+path.length+blob.size;directorySize+=centralBytes+path.length;
    check(offset+directorySize+endBytes<=maxBytes,'文件超出备份容量');
  }
  function finish() {
    const end=words(endBytes,signatures.end);
    end.u16(8,names.size);end.u16(10,names.size);end.u32(12,directorySize);end.u32(16,offset);
    return new Blob([...parts,...central,end.bytes],{type:'application/zip'});
  }
  return {append,finish};
}

export async function readStore(file, allowedPath) {
  check(file.size>22 && file.size<=maxBytes,'请使用 512 MB 以内的 Repfolio 备份');
  const endAt=file.size-22, end=view(await read(file,endAt,file.size));
  const count=end.getUint16(10,true), size=end.getUint32(12,true), start=end.getUint32(16,true);
  check(end.getUint32(0,true)===signatures.end && end.getUint16(4,true)===0 &&
    end.getUint16(6,true)===0 && end.getUint16(8,true)===count && count>0 && count<=4096 &&
    end.getUint16(20,true)===0 && size<=maxDirectoryBytes && start+size===endAt,bad);
  const directory=await read(file,start,endAt), v=view(directory), entries=new Map(), ranges=[];
  let at=0, metadataSize=0;
  for(let i=0;i<count;i++){
    check(at+46<=directory.length && v.getUint32(at,true)===signatures.central,bad);
    const flags=v.getUint16(at+8,true), method=v.getUint16(at+10,true);
    const crc=v.getUint32(at+16,true), packed=v.getUint32(at+20,true), full=v.getUint32(at+24,true);
    const length=v.getUint16(at+28,true), extra=v.getUint16(at+30,true), comment=v.getUint16(at+32,true);
    const localAt=v.getUint32(at+42,true);
    check((flags===0 || flags===0x800) && method===0 && packed===full && extra===0 && comment===0 &&
      v.getUint16(at+34,true)===0 && length>0 && length<=maxNameBytes && at+46+length<=directory.length,unsupported);
    const name=decoder.decode(directory.subarray(at+46,at+46+length));
    check(allowedPath(name) && !entries.has(name) && localAt+30+length+full<=start,unsupported);
    const media=name.startsWith('media/')||name.startsWith('moments/');
    check(full<=(media?maxMediaBytes:maxMetadataBytes),'单个备份条目过大');
    if(!media){metadataSize+=full;check(metadataSize<=maxMetadataBytes+2*1024*1024,'记录资料过多，无法完整恢复');}
    const header=await read(file,localAt,localAt+30+length), h=view(header);
    check(h.getUint32(0,true)===signatures.local && h.getUint16(6,true)===flags &&
      h.getUint16(8,true)===method && h.getUint32(14,true)===crc &&
      h.getUint32(18,true)===packed && h.getUint32(22,true)===full &&
      h.getUint16(26,true)===length && h.getUint16(28,true)===0 &&
      decoder.decode(header.subarray(30))===name,'ZIP 校验失败');
    const payloadStart=localAt+30+length, payloadEnd=payloadStart+full;
    entries.set(name,{blob:file.slice(payloadStart,payloadEnd),crc});
    ranges.push([localAt,payloadEnd]);at+=46+length;
  }
  // Require exactly one disjoint local-header/payload range for each central
  // entry. No hidden bytes/gaps, overlapping ranges, aliases or off-file reads.
  check(at===directory.length,bad);
  ranges.sort((a,b)=>a[0]-b[0]);
  let next=0;
  for(const [begin,end] of ranges){check(begin===next && end>begin,bad);next=end;}
  check(next===start,bad);
  return entries;
}
