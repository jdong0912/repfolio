import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {testDevice} from './test-device.js';
import {capacityFixture} from './capacity-fixture.js';
import {estimateArchive,pack} from '../app/archive.js';

const btn=(p,name)=>p.getByRole('button',{name,exact:true}).last();
const panel=p=>p.locator('.backup-capacity');
async function reported(p) {
  await p.waitForFunction(()=>document.querySelector('.backup-capacity')?.dataset.bytes);
  return Number(await panel(p).getAttribute('data-bytes'));
}
export async function capacityOverviewFlow({browser,options,open,openBackup,pick,saved}){
  const snapshot=capacityFixture(1,9);
  const image=await readFile(new URL('./capacity-preview.jpg',import.meta.url));
  const photo={path:'moments/photo.jpg',thumb:'moments/photo-preview.jpg',width:96,height:64};
  snapshot.data.moments[0].items.push(photo);
  const partsForPhoto=[image.subarray(0,2)];
  for(let i=0;i<32;i++)partsForPhoto.push(new Uint8Array([255,239,255,255]),new Uint8Array(65533));
  partsForPhoto.push(image.subarray(2));
  const photoFile=new Blob(partsForPhoto,{type:'image/jpeg'});
  snapshot.media.set(photo.path,photoFile);
  snapshot.media.set(photo.thumb,new Blob([image],{type:'image/jpeg'}));
  const file=await pack(snapshot), bytes=Buffer.from(await file.arrayBuffer());
  const ctx=await testDevice(browser,options);
  try{
    const a=await open(ctx),b=await open(ctx);await openBackup(a);
    const empty=await reported(a);assert(empty>0);
    assert.equal(await panel(a).locator('.backup-capacity-row').count(),0);
    // Opening and revising an overview may only use the state store and
    // already-loaded Blob.size values. Instrument the genuinely stale tab.
    await a.evaluate(()=>{
      const native=IDBDatabase.prototype.transaction;
      IDBDatabase.prototype.transaction=function(stores,...args){
        if(Array.from(typeof stores==='string'?[stores]:stores).includes('media'))throw Error('overview must not read media store');
        return native.call(this,stores,...args);
      };
      for(const method of ['arrayBuffer','slice','stream','text'])Blob.prototype[method]=()=>{throw Error('overview must not read media bytes')};
      const post=BroadcastChannel.prototype.postMessage;
      BroadcastChannel.prototype.postMessage=function(message){
        if(message?.kind==='request')window.lastCapacityRequest=message;
        return post.call(this,message);
      };
    });
    await openBackup(b);await pick(b,bytes);await btn(b,'确认导入').click();await saved(b);
    await openBackup(b);
    const expected=await reported(b);
    await a.waitForFunction(n=>Number(document.querySelector('.backup-capacity')?.dataset.bytes)===n,expected);
    assert(expected>empty);
    const verify=()=>b.locator('.backup-capacity').evaluate(n=>[...n.querySelectorAll('.backup-capacity-row')].map(r=>[r.dataset.kind,Number(r.dataset.bytes)]));
    let parts=Object.fromEntries(await verify());
    assert.equal(parts.photos,image.length+photoFile.size);
    const clip=snapshot.data.moments[0].items[0];assert.equal(parts.videos,snapshot.media.get(clip.path).size+snapshot.media.get(clip.thumb).size);
    assert.equal(Object.values(parts).reduce((a,b)=>a+b,0),expected);
    for(const width of [320,390,430]){
      await b.setViewportSize({width,height:844});
      const fit=await panel(b).evaluate(n=>{const r=n.getBoundingClientRect();return [r.left,r.right,n.scrollWidth,n.clientWidth];});
      assert(fit[0]>=0&&fit[1]<=width&&fit[2]<=fit[3]);
      if(process.env.CAPACITY_SCREENSHOTS){
        await b.locator('dialog[open]').last().screenshot({path:process.env.CAPACITY_SCREENSHOTS+'/capacity-'+width+'.png'});
      }
    }
    await btn(b,'生成完整备份').click();const link=b.locator('a[download]');await link.waitFor();
    const dl=b.waitForEvent('download');await link.click();const actual=await readFile(await (await dl).path());
    assert.equal(actual.length,expected);
    await btn(b,'关闭').click();await saved(b);
    await btn(b,'历程').click();await btn(b,'瞬间').click();await btn(b,'编辑这个瞬间').click();await btn(b,'删除这个瞬间').click();await btn(b,'删除瞬间').click();await saved(b);
    await openBackup(b);const deleted=await reported(b);
    assert(deleted<expected);assert.equal(await panel(b).locator('.backup-capacity-row').count(),0);
    await a.waitForFunction(n=>Number(document.querySelector('.backup-capacity')?.dataset.bytes)===n,deleted);
    // Simulate an older client that commits without broadcasting a summary,
    // then closes. The stale tab must not show a false current total.
    await b.evaluate(async()=>{
      const {load,edit}=await import('/storage.js');
      await edit(await load(),d=>{d.newExtension='older client';});
    });
    const previousRequest=await a.evaluate(()=>window.lastCapacityRequest);
    assert(previousRequest?.id);
    // Hold a new state-only revision probe open. Deliver a response to the
    // preceding request while the new probe is unresolved. Old digits must
    // not reappear during this intentionally delayed cross-window read.
    await a.evaluate(id=>{
      const prior=IDBDatabase.prototype.transaction;
      window.delayedProbe={hold:true,started:false,delivered:false};
      IDBDatabase.prototype.transaction=function(stores,...args){
        const tx=prior.call(this,stores,...args);
        if(stores==='state'&&args[0]==='readonly'&&!window.delayedProbe.started){
          window.delayedProbe.started=true;
          const state=tx.objectStore('state');
          function keep(){if(window.delayedProbe.hold)state.getKey('current').onsuccess=keep;}
          keep();
        }
        return tx;
      };
      const observer=new BroadcastChannel('repfolio-capacity-v1');
      observer.onmessage=e=>{
        if(e.data?.kind==='response'&&e.data.id===id){window.delayedProbe.delivered=true;observer.close();}
      };
      window.dispatchEvent(new Event('focus'));
    },previousRequest.id);
    await a.waitForFunction(()=>window.delayedProbe.started,undefined,{polling:25});
    await panel(a).getByText('正在核对资料容量',{exact:true}).waitFor();
    await b.evaluate(({request,total})=>{
      const channel=new BroadcastChannel('repfolio-capacity-v1');
      channel.postMessage({kind:'response',id:request.id,revision:request.revision,value:{total,parts:[0,0,total]}});
      channel.close();
    },{request:previousRequest,total:deleted});
    // The observer was registered after the real capacity channel; message
    // destinations in the same agent receive in channel creation order.
    await a.waitForFunction(()=>window.delayedProbe.delivered,undefined,{polling:25});
    assert.equal(await panel(a).getAttribute('data-bytes'),null,'stale response during pending probe');
    await a.evaluate(()=>{window.delayedProbe.hold=false;});
    await b.close();
    await panel(a).getByText('资料已更新，重新打开 Repfolio 后查看',{exact:true}).waitFor();
    await btn(a,'关闭').click();await saved(a);await openBackup(a);
    await panel(a).getByText('资料已更新，重新打开 Repfolio 后查看',{exact:true}).waitFor();
    assert.equal(await panel(a).getAttribute('data-bytes'),null);
    await btn(a,'关闭').click();await saved(a);
    console.log('Capacity overview: exact ZIP, restored and deleted data, cross-tab summary and honest stale fallback',browser.browserType().name());
  }finally{await ctx.close();}
}
