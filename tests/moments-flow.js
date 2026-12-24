import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {testDevice} from './test-device.js';

const btn=(p,s)=>p.getByRole('button',{name:s,exact:true}).last();
const snapshot=p=>p.evaluate(async()=>{const s=await (await import('/storage.js')).load();return {data:s.data,revision:s.revision,paths:[...s.media.keys()]};});
const openEditor=p=>btn(p,'添加瞬间').click();
const originalGym='Original Synthetic Gym · '+ '超长场馆名'.repeat(10);

async function editorLayout(p) {
  const initial=p.viewportSize();
  for (const [width,large] of [[320,false],[375,false],[390,false],[430,false],[390,true]]) {
    await p.setViewportSize({width,height:initial.height});
    await p.evaluate(large=>document.documentElement.style.fontSize=large?'22px':'',large);
    const g=await p.locator('.moment-edit-fields').evaluate(row=>{
      const rect=n=>n.getBoundingClientRect().toJSON();
      const [date,gym]=row.querySelectorAll('input[type=date],select');
      return {row:rect(row),date:rect(date),gym:rect(gym),labels:[...row.children].map(rect),
        scroll:row.scrollWidth,client:row.clientWidth};
    });
    const {date:a,gym:b,labels:[l,r]}=g, near=(x,y)=>Math.abs(x-y)<=1;
    assert(near(a.height,b.height) && a.height>=44 && near(a.width,b.width),'equal touch boxes');
    assert(near(a.x,l.x) && near(b.x,r.x) && near(a.right,l.right) && near(b.right,r.right));
    assert(g.scroll<=g.client+1 && a.x>=g.row.x-1 && b.right<=g.row.right+1,'controls within the sheet');
    // Outer boxes alone missed an actual iPhone bug: measure the rasterized
    // date and select glyph positions inside their own control screenshots.
    const center=async(loc,isSelect)=>{
      const screenshot=(await loc.screenshot({scale:'css'})).toString('base64');
      return p.evaluate(async ({screenshot,isSelect})=>{
        const url=URL.createObjectURL(new Blob([Uint8Array.from(atob(screenshot),s=>s.charCodeAt(0))],{type:'image/png'}));
        try {
          const img=new Image();img.src=url;await img.decode();
          const canvas=Object.assign(document.createElement('canvas'),{width:img.naturalWidth,height:img.naturalHeight});
          const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);
          const {width:w,height:h}=canvas, px=ctx.getImageData(0,0,w,h).data;
          let top=h,bottom=-1;
          // Ignore the rounded perimeter and native dropdown indicator.
          for(let y=1;y<h-1;y++)for(let x=8;x<w-(isSelect?36:16);x++){
            const i=(y*w+x)*4;
            if(Math.max(px[i],px[i+1],px[i+2])<120){top=Math.min(top,y);bottom=Math.max(bottom,y);}
          }
          return {ink:bottom>=top,offset:(top+bottom+1-h)/2,top,bottom,h};
        } finally {URL.revokeObjectURL(url);}
      },{screenshot,isSelect});
    };
    const dc=await center(p.locator('.moment-edit-fields input[type=date]'),false);
    const gc=await center(p.locator('.moment-edit-fields select'),true);
    assert(dc.ink&&gc.ink&&Math.abs(dc.offset)<=Math.max(3.5,dc.h*.075)&&Math.abs(gc.offset)<=Math.max(3.5,gc.h*.075)&&Math.abs(dc.offset-gc.offset)<=3,
      'actual control glyphs centered: '+JSON.stringify({width,large,dc,gc}));
    if(width===320 || large) assert(near(a.x,b.x) && b.y>a.bottom && r.y>=a.bottom+8,'stack without clipping');
    else assert(near(l.y,r.y) && near(a.y,b.y) && near(a.bottom,b.bottom) && near(b.x-a.right,12),'aligned controls with real gutter');
  }
  await p.evaluate(()=>document.documentElement.style.removeProperty('font-size'));
  await p.setViewportSize(initial);
}
async function viewerLayout(p) {
  const initial=p.viewportSize();
  for (const [width,height] of [[320,720],[375,812],[390,844],[430,932],[390,510],[844,390]]) {
    await p.setViewportSize({width,height});
    const g=await p.locator('.moment-viewer').evaluate(d=>{
      const r=n=>n.getBoundingClientRect().toJSON(),body=d.querySelector('.body');
      return {dialog:r(d),bar:r(d.querySelector('.bar')),stage:r(d.querySelector('.moment-stage')),
        media:r(d.querySelector('.moment-stage :is(img,video)')),controls:r(d.querySelector('.moment-controls')),
        buttons:[...d.querySelectorAll('.moment-controls button')].map(r),
        dialogScroll:d.scrollHeight,dialogClient:d.clientHeight,bodyScroll:body.scrollHeight,bodyClient:body.clientHeight};
    });
    assert(g.dialog.top>=-1 && g.dialog.bottom<=height+1);
    assert(g.bar.bottom<=g.stage.top+1&&g.stage.height>0&&g.stage.bottom<=g.controls.top+1);
    assert(g.media.top>=g.stage.top-1&&g.media.bottom<=g.stage.bottom+1&&g.controls.bottom<=g.dialog.bottom+1,
      'entire viewer image/video and bottom controls fit, including a tall venue title');
    assert(g.buttons.every(b=>b.width>=44&&b.height>=44&&b.bottom<=height+1));
    assert(g.dialogScroll<=g.dialogClient+1&&g.bodyScroll<=g.bodyClient+1,'viewer never scrolls arrows offscreen');
  }
  await p.setViewportSize(initial);
}
// Only unrelated gym setup/renaming is seeded. All moment writes use the actual editor.
async function setSyntheticGym(p, renamed=false) {
  await p.evaluate(async ({renamed,originalGym})=>{
    const {load,edit}=await import('/storage.js');
    await edit(await load(),d=>{
      const name=renamed?'Renamed Test Gym':originalGym,city=renamed?'New City':'Original City';
      if(renamed) Object.assign(d.gyms.find(g=>g.id==='test-gym'),{name,city});
      else d.gyms.push({id:'test-gym',name,city,cover_image:null});
    });
  },{renamed,originalGym});
  await p.reload();await p.locator('body[data-offline=ready]').waitFor();await btn(p,'历程').click();
}

export async function momentsFlow({browser,options,open,openBackup,pick,saved,exportBackup}) {
  const ctx=await testDevice(browser,options);
  try {
    const p=await open(ctx);await btn(p,'历程').click();
    await p.getByRole('region',{name:'瞬间',exact:true}).getByRole('heading',{name:'瞬间',exact:true}).waitFor();
    const initial=await snapshot(p);assert(!initial.data.moments);
    const capture=async(name,loc)=>{if(process.env.MOMENT_SCREENSHOTS) await loc.screenshot({path:process.env.MOMENT_SCREENSHOTS+'/'+name+'.png'});};
    await capture('empty',p.locator('.moment-album'));
    const images=await p.evaluate(()=>{
      return [[195,240,'#687954'],[240,160,'#ae7148'],[250,180,'#475d74'],[201,240,'#627078']].map(([w,h,col])=>{
        const c=document.createElement('canvas');c.width=w;c.height=h;
        const x=c.getContext('2d');x.fillStyle=col;x.fillRect(0,0,w,h);
        x.fillStyle='#f1dbbb';x.beginPath();x.arc(w*.66,h*.35,w*.17,0,Math.PI*2);x.fill();
        return c.toDataURL('image/png').split(',')[1];
      });
    });
    const allPhotos=images.map((b,i)=>({name:i+'.png',mimeType:'image/png',buffer:Buffer.from(b,'base64')}));
    const photos=allPhotos.slice(0,3);
    await openEditor(p);await btn(p,'保存').click();await p.getByRole('alert').filter({hasText:'请选择日期'}).waitFor();
    await p.locator('.moment-editor input[type=file]').setInputFiles(photos);
    await p.locator('.moment-edit-row').nth(2).waitFor();await capture('create',p.locator('.moment-editor'));await btn(p,'取消').click();await saved(p);
    assert.deepEqual(await snapshot(p),initial);
    await setSyntheticGym(p);
    await openEditor(p);const date=p.getByLabel('日期',{exact:true});
    await date.fill('2030-04-02');
    assert.equal(await date.inputValue(),'2030-04-02');
    await date.fill('');
    assert.equal(await date.evaluate(n=>n.validity.valueMissing),true);
    await date.fill('2030-04-02');
    await p.locator('.moment-editor').getByRole('combobox',{name:'健身房',exact:true}).selectOption('test-gym');
    await p.locator('.moment-editor h2').focus();
    await editorLayout(p);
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
    const editTargetPlaced=await btn(p,'编辑这个瞬间').boundingBox();
    assert(editTargetPlaced.width>=44&&editTargetPlaced.height>=44,'placed edit tap target');
    await btn(p,'查看照片 1').click();await viewerLayout(p);await capture('viewer-photo',p.locator('.moment-viewer'));
    await btn(p,'下一张').click();await btn(p,'关闭').click();await saved(p);
    await setSyntheticGym(p,true);
    await btn(p,'编辑这个瞬间').click();await capture('edit',p.locator('.moment-editor'));await editorLayout(p);await btn(p,'后移第 1 项').click();await btn(p,'保存').click();await saved(p);
    let state=await snapshot(p);assert.equal(state.data.moments[0].gym_name,originalGym);assert.equal(state.data.moments[0].city,'Original City');assert.equal(state.data.moments[0].items[0].path,committed.data.moments[0].items[1].path);
    await openEditor(p);await p.getByLabel('日期',{exact:true}).fill('2030-04-02');await p.locator('.moment-editor').getByRole('combobox',{name:'健身房',exact:true}).selectOption('test-gym');
    const engine=browser.browserType().name(), ext=engine==='chromium'?'webm':'mp4';
    const video=await readFile(new URL('./synthetic-moment.'+ext,import.meta.url));
    await p.locator('.moment-editor input[type=file]').setInputFiles({name:'clip.'+ext,mimeType:'video/'+ext,buffer:video});
    await p.locator('.moment-edit-row').waitFor();
    const videoSize=await p.locator('.moment-media-size').innerText();
    await btn(p,'保存').click();await saved(p);assert.equal((await snapshot(p)).data.moments.length,1);
    assert.equal(await p.evaluate(async()=>{
      const {load}=await import('/storage.js'),{displayMediaSize}=await import('/capacity-overview.js'),s=await load(),v=s.data.moments[0].items.at(-1);
      return displayMediaSize(s.media.get(v.path).size+s.media.get(v.thumb).size);
    }),videoSize);
    await btn(p,'查看视频 4').click();await viewerLayout(p);await capture('viewer-video',p.locator('.moment-viewer'));
    await p.locator('.moment-stage video').evaluate(async v=>{await v.play();v.pause();});
    await btn(p,'关闭').click();await saved(p);
    await btn(p,'编辑这个瞬间').click();
    await p.locator('.moment-editor input[type=file]').setInputFiles({name:'bad.jpg',mimeType:'image/jpeg',buffer:Buffer.from('broken')});
    await p.getByRole('alert').filter({hasText:'损坏'}).waitFor();
    assert.equal(await p.locator('.moment-edit-row').count(),4);
    await btn(p,'取消').click();await saved(p);
    const backup=await exportBackup(p);assert.equal(backup.snapshot.data.moments[0].items.length,4);
    for(const photo of photos) assert([...backup.snapshot.media.values()].some(blob=>blob.size===photo.buffer.length));
    {const item=backup.snapshot.data.moments[0].items.at(-1);assert.deepEqual(Buffer.from(await backup.snapshot.media.get(item.path).arrayBuffer()),video);}
    const fresh=await testDevice(browser,options);
    try {const restored=await open(fresh);await openBackup(restored);await pick(restored,backup.bytes);
      await btn(restored,'确认导入').click();await saved(restored);await btn(restored,'历程').click();
      assert.deepEqual((await snapshot(restored)).data,backup.snapshot.data);
    } finally {await fresh.close();}
    await btn(p,'历程').click();await btn(p,'编辑这个瞬间').click();await btn(p,'删除这个瞬间').click();
    await btn(p,'取消').click();assert.equal((await snapshot(p)).paths.length,8);
    await btn(p,'删除这个瞬间').click();await btn(p,'删除瞬间').click();await saved(p);
    console.log('Moment creation/edits/gallery/complete ZIP',engine,'verified video:',ext);
    state=await snapshot(p);assert(!state.data.moments);assert.equal(state.paths.length,0);
    await openEditor(p);
    const addPhotos=async(files,count)=>{
      await p.locator('.moment-editor input[type=file]').setInputFiles(files);
      await p.locator('.moment-edit-row').nth(count-1).waitFor();
      await btn(p,'保存').click();await saved(p);
    };
    await addPhotos([photos[0],allPhotos[3]],2);
    const pairGeometry=async index=>{
      const pair=p.locator('.moment-n2').nth(index);
      await pair.scrollIntoViewIfNeeded();
      await p.waitForFunction(i=>[...document.querySelectorAll('.moment-n2')[i].querySelectorAll('img')].every(img=>img.complete && img.naturalWidth),index,{timeout:10000});
      return pair.locator('img').evaluateAll(imgs=>imgs.map(img=>{const box=img.getBoundingClientRect();
        return {top:box.top,bottom:box.bottom,aspect:box.width/box.height,natural:img.naturalWidth/img.naturalHeight};}));
    };
    for(const width of [320,390,430]) {
      await p.setViewportSize({width,height:820});const [a,b]=await pairGeometry(0);
      assert(Math.abs(a.top-b.top)<1 && Math.abs(a.bottom-b.bottom)<1,'similar photos meet both edges');
      assert([a,b].every(i=>Math.abs(i.aspect-i.natural)<.012),'whole images retain their proportions');
    }
    const editTarget=await btn(p,'编辑这个瞬间').boundingBox();
    assert(editTarget.width>=44&&editTarget.height>=44,'unplaced edit tap target');
    await btn(p,'编辑这个瞬间').click();await addPhotos([photos[0],photos[1]],4);
    const [a,b]=await pairGeometry(1);
    assert(a.top-b.top>=5 && a.top-b.top<=7,'unlike photos retain the intentional stagger');
  } finally {await ctx.close();}
}
