import { readFileSync } from 'node:fs';
import { fixture } from './fixture.js';

const MiB=1024*1024;
// Legal STORE padding inside a synthetic MP4 free box. Original is a tiny
// silent clip generated in #120. A file remains decodable; no private data.
function paddedVideo(mib) {
  const original=readFileSync(new URL('./synthetic-moment.mp4',import.meta.url));
  const extra=new Uint8Array(mib*MiB-original.length);
  new DataView(extra.buffer).setUint32(0,extra.length);
  extra.set([102,114,101,101],4);
  return new Blob([original,extra],{type:'video/mp4'});
}
export function capacityFixture(count=22, size=23) {
  const { data, media }=fixture();
  // Tiny valid image as preview: use actual PNG for ordinary catalog,
  // and a synthetically generated valid JPEG fixture for moment poster.
  const preview=new Blob([readFileSync(new URL('./capacity-preview.jpg',import.meta.url))],{type:'image/jpeg'});
  const video=paddedVideo(size);
  data.moments=[{id:'capacity',date:'2026-01-01',gym_id:null,gym_name:'',city:'',items:[]}];
  for(let i=0;i<count;i++){
    const path='moments/v'+i+'.mp4',thumb='moments/t'+i+'.jpg';
    data.moments[0].items.push({path,thumb,width:96,height:64});
    media.set(path,video);media.set(thumb,preview);
  }
  return {data,media};
}
