import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {zipSync} from 'fflate';
import {pack,unpack,estimateArchive} from '../app/archive.js';
import {readStore} from '../app/zip-store.js';
import {validate,maxBytes} from '../app/model.js';
import {capacityFixture} from './capacity-fixture.js';

test('near-512 MiB complete backup: bounded entry reads, original hashes, size cap and overlimit fail closed', async()=>{
  // Payload is 506 MiB, made of independent ZIP entries with shared immutable
  // synthetic fixture backing. Detect regression to whole-ZIP reads directly.
  const snap=capacityFixture(), native=Blob.prototype.arrayBuffer;
  let high=0;
  Blob.prototype.arrayBuffer=function(){
    high=Math.max(high,this.size);
    assert(this.size<=24*1024*1024,'large archive was materialized');
    return native.call(this);
  };
  try{
    const start=performance.now(),zip=await pack(snap);
    assert(zip.size>505*1024*1024 && zip.size<maxBytes);assert.equal(estimateArchive(snap).total,zip.size);
    const recovered=await unpack(zip,async()=>{});
    assert.deepEqual(recovered.data,snap.data);
    assert.equal(recovered.media.size,snap.media.size);
    const sha=async b=>createHash('sha256').update(new Uint8Array(await b.arrayBuffer())).digest('hex');
    const checked=new Map();
    for(const [path,blob] of snap.media){
      if(!checked.has(blob)) checked.set(blob,await sha(blob));
      assert.equal(recovered.manifest.files[path],checked.get(blob));
      assert.equal(await sha(recovered.media.get(path)),checked.get(blob));
    }
    const oversized=capacityFixture(23,23);
    assert.throws(()=>validate(oversized.data,oversized.media),/512 MB/);
    const tooBig=new Blob([zip,zip.slice(0,12*1024*1024)]);
    await assert.rejects(unpack(tooBig),/512 MB/);
    console.log('Near-limit ZIP',zip.size,'largest arrayBuffer',high,'elapsed ms',Math.round(performance.now()-start));
  }finally{Blob.prototype.arrayBuffer=native;}
});

test('strict STORE directory parser rejects traversal, alias, overlap, inconsistent lengths, CRC, flags and truncated archives',async()=>{
  const base=zipSync({'a':new Uint8Array([1,2,3]),'b':new Uint8Array([4,5])},{level:0});
  const end=base.length-22,start=new DataView(base.buffer).getUint32(end+16,true), second=start+47;
  const run=bytes=>readStore(new Blob([bytes]),x=>x==='a'||x==='b');
  assert.deepEqual([...await run(base)].map(([name,e])=>[name,e.blob.size]),[['a',3],['b',2]]);
  for(const change of [
    v=>v.setUint32(second+42,0,true), // duplicate local offset
    v=>v.setUint32(second+42,1,true),
    v=>v.setUint32(start+24,999,true),
    v=>v.setUint32(start+20,0xffffffff,true),
    v=>v.setUint16(start+8,8,true), // unsupported descriptors
    v=>v.setUint16(start+10,8,true), // compressed data
    v=>v.setUint16(start+30,65535,true),
    v=>v.setUint16(end+4,1,true),
    v=>v.setUint32(end+12,0xffffffff,true),
    v=>v.setUint8(start+46,47), // slash path
    v=>v.setUint8(second+46,97), // duplicate central name
    v=>v.setUint32(14,0,true), // mismatched CRC
    v=>v.setUint16(28,1,true), // hidden local extra
  ]) {
    const bad=base.slice();change(new DataView(bad.buffer));
    await assert.rejects(run(bad));
  }
  await assert.rejects(run(base.slice(0,-1)));
});
