import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {openAsBlob,createWriteStream} from 'node:fs';
import {mkdtemp as makeDir, rm as removeDir, unlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {pack,unpack} from '../app/archive.js';
import {capacityFixture} from './capacity-fixture.js';
import {testDevice} from './test-device.js';

const btn=(p,name)=>p.getByRole('button',{name,exact:true}).last();
export async function largeBackupFlow({browser,options,open,openBackup,saved}) {
  // Full iOS-style user entry. CI uses >64 MiB, isolated large-device run
  // selects 300+ MiB. The archive is written to disk as a stream, not IPC data.
  const size=Number(process.env.REPFOLIO_TEST_LARGE_MIB||'72');
  const count=Math.ceil(size/18);
  const fixture=capacityFixture(count,18);
  const dir=await makeDir(join(tmpdir(),'repfolio-archive-capacity-')), source=join(dir,'synthetic.zip');
  const ctx=await testDevice(browser,options);
  try {
    const zip=await pack(fixture);
    await pipeline(Readable.fromWeb(zip.stream()),createWriteStream(source));
    const p=await open(ctx);await openBackup(p);
    if(process.env.CAPACITY_DEBUG){p.on("console",msg=>console.log("page console:",msg.text()));p.on("pageerror",console.log);}
    const picker=p.locator('dialog[open] input[type=file]').last();
    await picker.setInputFiles(source);
    const confirmation=btn(p,'确认导入');
    try {await confirmation.waitFor({timeout:90000});} catch(e){console.log('Large backup confirmation never appeared',await p.locator('dialog[open]').allTextContents());throw e;}
    // Canceling a fully verified large ZIP must leave both stores untouched.
    await btn(p,'取消').click();
    assert(await picker.isEnabled());
    await picker.setInputFiles(source);await confirmation.waitFor({timeout:90000});
    // Abort after one successful media put. No state or orphan media survives.
    await p.evaluate(()=>{
      const orig=IDBObjectStore.prototype.put;
      let mediaWrites=0;
      IDBObjectStore.prototype.put=function(...args){
        const req=orig.apply(this,args);
        if(this.name==='media'&&++mediaWrites===2){
          IDBObjectStore.prototype.put=orig;this.transaction.abort();
        }
        return req;
      };
    });
    await confirmation.click();await p.getByRole('alert').filter({hasText:'保存失败'}).waitFor({timeout:90000});
    const blank=await p.evaluate(async()=>{const x=await(await import('/storage.js')).load();return [x.revision,x.media.size,x.data.moments?.length??0]});
    assert.deepEqual(blank,[0,0,0]);
    await confirmation.click();await p.locator('dialog[open]').first().waitFor({state:'detached',timeout:120000});
    await unlink(source); // Original selected file is no longer available.
    await p.reload();await p.locator('body[data-offline=ready]').waitFor({timeout:90000});
    await openBackup(p);await p.waitForFunction(()=>document.querySelector('.backup-capacity')?.dataset.bytes);const estimated=Number(await p.locator('.backup-capacity').getAttribute('data-bytes'));await btn(p,'生成完整备份').click();
    const link=p.locator('a[download]');try {await link.waitFor({timeout:120000});}catch(e){console.log('No download',await p.locator('dialog[open]').allTextContents());throw e;}
    const dl=p.waitForEvent('download',{timeout:120000});await link.click();const output=await dl;
    const path=await output.path();const full=await openAsBlob(path,{type:'application/zip'});
    assert(full.size>64*1024*1024);assert.equal(estimated,full.size);
    const recovered=await unpack(full,async()=>{});
    assert.deepEqual(recovered.data,fixture.data);
    const expected=new Map();
    const digest=async b=>{const hash=createHash('sha256');for await(const chunk of b.stream())hash.update(chunk);return hash.digest('hex')};
    for(const [name,file] of fixture.media){
      if(!expected.has(file)) expected.set(file,await digest(file));
      assert.equal(recovered.manifest.files[name],expected.get(file));
      assert.equal(await digest(recovered.media.get(name)),expected.get(file));
    }
    await btn(p,'关闭').click();await saved(p);
    console.log('large actual UI canceled/aborted/restored/reopened/exported',browser.browserType().name(),full.size,'bytes');
  } finally {await ctx.close();await removeDir(dir,{recursive:true,force:true});}
}
