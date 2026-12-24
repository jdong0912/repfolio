import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {testDevice} from './test-device.js';

const btn=(p,s)=>p.getByRole('button',{name:s,exact:true}).last();
const snapshot=p=>p.evaluate(async()=>{const s=await (await import('/storage.js')).load();return {data:s.data,revision:s.revision,paths:[...s.media.keys()]};});
const openEditor=p=>btn(p,'添加回忆').click();
export async function momentsFlow({browser,options,open,openBackup,pick,saved,exportBackup}) {
  const ctx=await testDevice(browser,options);
  try {
    const p=await open(ctx);await btn(p,'历程').click();
    const initial=await snapshot(p);assert(!initial.data.moments);
    const capture=async(name,loc)=>{if(process.env.MOMENT_SCREENSHOTS) await loc.screenshot({path:process.env.MOMENT_SCREENSHOTS+'/'+name+'.png'});};
    await capture('empty',p.locator('.moment-album'));
    const images=await p.evaluate(()=>{
      return [[195,240,'#687954'],[240,160,'#ae7148'],[250,180,'#475d74']].map(([w,h,col])=>{
        const c=document.createElement('canvas');c.width=w;c.height=h;
        const x=c.getContext('2d');x.fillStyle=col;x.fillRect(0,0,w,h);
        x.fillStyle='#f1dbbb';x.beginPath();x.arc(w*.66,h*.35,w*.17,0,Math.PI*2);x.fill();
        return c.toDataURL('image/png').split(',')[1];
      });
    });
    const photos=images.map((b,i)=>({name:i+'.png',mimeType:'image/png',buffer:Buffer.from(b,'base64')}));
    await openEditor(p);await btn(p,'保存').click();await p.getByRole('alert').filter({hasText:'请选择日期'}).waitFor();
    await p.locator('.moment-editor input[type=file]').setInputFiles(photos);
    await p.locator('.moment-edit-row').nth(2).waitFor();await capture('create',p.locator('.moment-editor'));await btn(p,'取消').click();await saved(p);
    assert.deepEqual(await snapshot(p),initial);
    await openEditor(p);await p.getByLabel('日期',{exact:true}).fill('2030-04-02');
    await p.locator('.moment-editor input[type=file]').setInputFiles(photos);
    await p.locator('.moment-edit-row').nth(2).waitFor();await btn(p,'保存').click();await saved(p);
    const committed=await snapshot(p);assert.equal(committed.data.moments.length,1);assert.equal(committed.paths.length,6);
    await p.locator('.moment-n3 img').first().scrollIntoViewIfNeeded();
    for(const width of [320,390,430]) {
      await p.setViewportSize({width,height:820});
      const geom=await p.locator('.moment-n3').evaluate(n=>{const r=n.getBoundingClientRect(),b=[...n.children].map(x=>x.getBoundingClientRect());return [r.right,r.left,b[0].height,b[1].height,b[2].top,b[1].bottom];});
      assert(geom[0]<=width && geom[1]>=0 && geom[2]>geom[3]*1.6 && geom[4]>geom[5]);
      if(process.env.MOMENT_SCREENSHOTS) await p.locator('.moment-album').screenshot({path:process.env.MOMENT_SCREENSHOTS+'/moments-'+width+'.png'});
    }
    await btn(p,'查看照片 1').click();await btn(p,'下一张').click();await btn(p,'关闭').click();await saved(p);
    await btn(p,'编辑这组回忆').click();await capture('edit',p.locator('.moment-editor'));await btn(p,'后移第 1 项').click();await btn(p,'保存').click();await saved(p);
    let state=await snapshot(p);assert.equal(state.data.moments[0].items[0].path,committed.data.moments[0].items[1].path);
    await openEditor(p);await p.getByLabel('日期',{exact:true}).fill('2030-04-02');
    const video=await readFile(new URL('./synthetic-moment.mp4',import.meta.url));
    await p.locator('.moment-editor input[type=file]').setInputFiles({name:'clip.mp4',mimeType:'video/mp4',buffer:video});
    await p.locator('.moment-edit-row, .moment-editor [role=alert]:not(:empty)').first().waitFor();
    const hasVideo=await p.locator('.moment-edit-row').count()===1;
    if(hasVideo) {
      await btn(p,'保存').click();await saved(p);assert.equal((await snapshot(p)).data.moments.length,1);
      await btn(p,'查看视频 4').click();await p.locator('.moment-stage video').evaluate(async v=>{await v.play();v.pause();});
      await btn(p,'关闭').click();await saved(p);
    } else {
      assert.match(await p.locator('.moment-editor [role=alert]').textContent(),/解码|读取/);await btn(p,'取消').click();await saved(p);
    }
    await btn(p,'编辑这组回忆').click();
    await p.locator('.moment-editor input[type=file]').setInputFiles({name:'bad.jpg',mimeType:'image/jpeg',buffer:Buffer.from('broken')});
    await p.getByRole('alert').filter({hasText:'损坏'}).waitFor();
    assert.equal(await p.locator('.moment-edit-row').count(),hasVideo?4:3);
    await btn(p,'取消').click();await saved(p);
    const backup=await exportBackup(p);assert.equal(backup.snapshot.data.moments[0].items.length,hasVideo?4:3);
    for(const photo of photos) assert([...backup.snapshot.media.values()].some(blob=>blob.size===photo.buffer.length));
    if(hasVideo) {const item=backup.snapshot.data.moments[0].items.at(-1);assert.deepEqual(Buffer.from(await backup.snapshot.media.get(item.path).arrayBuffer()),video);}
    const fresh=await testDevice(browser,options);
    try {const restored=await open(fresh);await openBackup(restored);await pick(restored,backup.bytes);
      await btn(restored,'确认导入').click();await saved(restored);await btn(restored,'历程').click();
      assert.deepEqual((await snapshot(restored)).data,backup.snapshot.data);
    } finally {await fresh.close();}
    await btn(p,'历程').click();await btn(p,'编辑这组回忆').click();await btn(p,'删除这组回忆').click();
    await btn(p,'取消').click();assert.equal((await snapshot(p)).paths.length,hasVideo?8:6);
    await btn(p,'删除这组回忆').click();await btn(p,'删除回忆').click();await saved(p);
    console.log('Moment creation/edits/gallery/complete ZIP',browser.browserType().name,'supported MP4:',hasVideo);
    state=await snapshot(p);assert(!state.data.moments);assert.equal(state.paths.length,0);
  } finally {await ctx.close();}
}
