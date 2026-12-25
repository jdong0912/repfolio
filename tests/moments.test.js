import test from 'node:test';
import assert from 'node:assert/strict';
import {empty, validate, references, canImport, remove} from '../app/model.js';
import {writeMoment, deleteMoment, momentPaths, momentVenue} from '../app/moment-model.js';
import {pack,unpack,estimateArchive} from '../app/archive.js';
import {deferOriginal,mediaBlob} from '../app/photos.js';
import {unzipSync,zipSync} from 'fflate';

const file=(arr,type)=>new Blob([new Uint8Array(arr)],{type});
function one(id='one',date='2030-04-01') {
  return {id,date,gym_id:null,gym_name:'',city:'',items:[{path:'moments/'+id+'.png',thumb:'moments/'+id+'-thumb.jpg',width:8,height:4}]};
}
function blobs(group) {
  return new Map(group.items.flatMap(i=>[[i.path,file([137,80,78,71,13,10,26,10,0,0,0,0,73,69,78,68,174,66,96,130],'image/png')],
    [i.thumb,file([255,216,255,0,255,217],'image/jpeg')]]));
}
test('moments append without overwriting same visit, preserve venue snapshots and keep orphan cleanup scoped',()=>{
  const d=empty(),m=new Map(),g=one();d.gyms.push({id:'gym',name:'Synthetic',city:'Test',cover_image:null});
  Object.assign(g,{gym_id:'gym',gym_name:'Synthetic',city:'Test'});writeMoment(d,m,null,g,blobs(g));
  const g2={...one('two'),gym_id:'gym',gym_name:g.gym_name,city:g.city};
  const stale=structuredClone(g);writeMoment(d,m,null,g2,blobs(g2));validate(d,m);
  assert.equal(d.moments.length,1);assert.equal(d.moments[0].items.length,2);
  assert.throws(()=>writeMoment(d,m,stale,stale),/已更新/);assert.throws(()=>deleteMoment(d,stale),/已更新/);
  remove(d,'gyms','gym');validate(d,m);assert.equal(d.moments[0].gym_name,'Synthetic');assert.equal(canImport({data:d,media:m}),false);
  const kept=structuredClone(d.moments[0]);kept.items.reverse();writeMoment(d,m,structuredClone(d.moments[0]),kept);
  assert.deepEqual(d.moments[0].items,kept.items);assert.equal(references(d).size,4);
  deleteMoment(d,structuredClone(d.moments[0]));assert.equal(Object.hasOwn(d,'moments'),false);assert.equal(momentPaths(d).length,0);
});
test('full ZIP guards missing, shared, oversized media and verifies exact private asset bytes and new counts',async()=>{
  const d=empty(),g=one(),m=blobs(g);d.moments=[g];
  const before=structuredClone(d);const blob=await pack({data:d,media:m});const restored=await unpack(blob,async()=>{});
  assert.deepEqual(d,before);assert.deepEqual(restored.data,d);assert.equal(restored.manifest.counts.moments,1);
  for(const [p,f] of m) assert.deepEqual(await restored.media.get(p).arrayBuffer(),await f.arrayBuffer());
  const z=unzipSync(new Uint8Array(await blob.arrayBuffer()));const manifest=JSON.parse(new TextDecoder().decode(z['manifest.json']));
  manifest.counts.moments=2;z['manifest.json']=new TextEncoder().encode(JSON.stringify(manifest));
  await assert.rejects(unpack(new Blob([zipSync(z,{level:0})]),async()=>{}),/瞬间数量/);
  await assert.rejects(pack({data:d,media:m,manifest:{kind:'seed'}}),/初始资源包/);
  assert.throws(()=>validate({...d,moments:[{...g,items:[...g.items,...g.items]}]},m));
  assert.throws(()=>validate(d,new Map()));assert.throws(()=>validate({...d,moments:[{...g,date:'2026-02-30'}]},m));
  const large=new Map(m);large.set(g.items[0].path,new Blob([new Uint8Array(64*1024*1024)],{type:'image/png'}));
  assert.throws(()=>validate(d,large),/备份|媒体|附件/);
  await assert.rejects(unpack(await pack({data:d,media:new Map([...m].map(([k,v])=>[k,k.endsWith('.jpg')?new Blob(['bad'],{type:v.type}):v]))})),/损坏/);
});

test('editing media does not refresh detached venue name or city after a rename',()=>{
  const old={gym_id:'a',gym_name:'Original venue',city:'Original city'};
  const venues=[{id:'a',name:'Renamed',city:'Changed'},{id:'b',name:'Other'}];
  assert.deepEqual(momentVenue(old,'a',venues),old);assert.deepEqual(momentVenue(old,'a',[]),old);
  assert.deepEqual(momentVenue(old,'b',venues),{gym_id:'b',gym_name:'Other',city:''});
  assert.deepEqual(momentVenue(old,'',venues),{gym_id:null,gym_name:'',city:''});
  assert.throws(()=>momentVenue(old,'missing',venues),/重新选择/);
});

test('journal picker stages sequentially against actual stored bytes including previews, without exposing partial selections',async()=>{
  const {prepareMomentBatch}=await import('../app/moment-media.js');
  const calls=[];
  const selection=[{size:1000,stored:8,thumb:2},{size:500,stored:5,thumb:1}];
  const prepare=async f=>{calls.push(f);return {files:[['full',{size:f.stored}],['thumb',{size:f.thumb}]]};};
  assert.equal((await prepareMomentBatch(selection,16,()=>true,prepare)).length,2); // inputs would not fit
  assert.deepEqual(calls,selection);
  calls.length=0;
  await assert.rejects(prepareMomentBatch([...selection,{size:1,stored:1,thumb:1}],15,()=>true,prepare),/512 MB/);
  assert.deepEqual(calls,selection,'overflow stops before decoding later items');
  calls.length=0;
  assert.equal(await prepareMomentBatch(selection,16,()=>calls.length===0,prepare),null);
  assert.equal(calls.length,1,'cancel while processing: no subsequent file decoded, no partial batch');
});

test('deferred media snapshots retain exact metadata and bytes and remain packable', async () => {
  const data=empty(), group=one('pending'), media=blobs(group), path=group.items[0].path;
  data.moments=[group];
  const native=media.get(path), bytes=await native.arrayBuffer(), wrapped=deferOriginal(bytes,native.type);
  media.set(path,wrapped);
  assert.equal(wrapped.size,native.size);assert.equal(wrapped.type,native.type);
  assert(!(wrapped instanceof Blob));
  // Metadata-only capacity and validation do not require a native Blob.
  validate(data,media);const expected=estimateArchive({data,media});
  const restored=await unpack(await pack({data,media}),async()=>{});
  const materialized=mediaBlob(wrapped);
  assert.equal(materialized,mediaBlob(wrapped),'only one second copy per snapshot asset');
  assert.deepEqual(await materialized.arrayBuffer(),bytes);
  assert.deepEqual(await restored.media.get(path).arrayBuffer(),bytes);
  assert.equal(estimateArchive(restored).total,expected.total);
  assert.deepEqual(restored.data,data);
});
