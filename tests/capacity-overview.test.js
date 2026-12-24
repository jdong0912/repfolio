import assert from 'node:assert/strict';
import test from 'node:test';
import {empty,maxBytes} from '../app/model.js';
import { estimateArchive,pack } from '../app/archive.js';
import { displayCapacity,displayMediaSize } from '../app/capacity-overview.js';
import {capacityFixture} from './capacity-fixture.js';
import {readFileSync} from 'node:fs';

test('capacity is exact ZIP layout math, with photo and video previews attributed once; no media reads',async()=>{
  const snapshot=capacityFixture(2,1);
  const pic=new Blob([readFileSync(new URL('./capacity-preview.jpg',import.meta.url))],{type:'image/jpeg'});
  snapshot.data.moments[0].items.push({path:'moments/photo.jpg',thumb:'moments/photo-thumb.jpg',width:96,height:64});
  snapshot.media.set('moments/photo.jpg',pic);snapshot.media.set('moments/photo-thumb.jpg',pic);
  snapshot.data.title='场馆 · 🏋️';
  snapshot.data.session_day_order={'2026-01-01':[]};
  snapshot.manifest={kind:'backup',extension:{name:'私人测试',unknown:[1,2,3]}};
  const original=Object.fromEntries(['arrayBuffer','stream','slice','text'].map(k=>[k,Blob.prototype[k]]));
  let result;
  try {
    for(const k of Object.keys(original))Blob.prototype[k]=()=>{throw new Error('overview must not read or construct media');};
    result=estimateArchive(snapshot);
    assert.equal(result.parts[0],pic.size*2);
    const clips=snapshot.data.moments[0].items.slice(0,2);
    assert.equal(result.parts[1],clips.reduce((n,i)=>n+snapshot.media.get(i.path).size+snapshot.media.get(i.thumb).size,0));
    assert(result.parts[2]>snapshot.media.get('media/sample.png').size);
    assert.equal(result.total,result.parts.reduce((n,x)=>n+x,0));
  }finally{Object.assign(Blob.prototype,original);}
  assert.equal((await pack(snapshot)).size,result.total);
  const display=displayCapacity(result);
  const numeric=s=>Number(s.replaceAll(',',''));
  assert.equal(Math.round(numeric(display.total)*10),display.parts.reduce((a,b)=>a+Math.round(numeric(b)*10),0));
  assert.equal(numeric(display.limit),maxBytes/1024/1024);
  // Empty data still has required metadata and ZIP headers.
  const emptySnapshot={data:empty(),media:new Map()};
  const size=estimateArchive(emptySnapshot);
  assert.deepEqual(size.parts,[0,0,size.total]);
  assert.equal(size.total,(await pack(emptySnapshot)).size);
  assert.equal(displayCapacity(size).unit,'KB');
  assert.equal(numeric(displayCapacity(size).total),Math.round(size.total/1024));
  const tiny={total:35248+1432+234415,parts:[234415,1432,35248]};
  const tinyDisplay=displayCapacity(tiny);
  assert.equal(tinyDisplay.unit,'KB');
  assert.equal(numeric(tinyDisplay.parts[1]),1);
  assert.equal(numeric(tinyDisplay.total),tinyDisplay.parts.reduce((a,b)=>a+numeric(b),0));
  assert.equal(displayCapacity(result).unit,'MB');
});

test('per-media sizes and the capacity panel use identical rounding and units',()=>{
  const mib=1024*1024;
  for(const [n,want] of [[1,'0 KB'],[511,'0 KB'],[512,'1 KB'],[1536,'2 KB'],[mib-1,'1,024 KB'],[mib,'1 MB'],[mib*1.05,'1.1 MB'],[24*mib,'24 MB']]){
    const bytes=Math.round(n), panel=displayCapacity({total:bytes,parts:[bytes,0,0]});
    assert.equal(displayMediaSize(bytes),want);assert.equal(want,panel.total+' '+panel.unit);
  }
});
