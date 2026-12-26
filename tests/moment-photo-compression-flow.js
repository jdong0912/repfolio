import assert from 'node:assert/strict';
import {testDevice} from './test-device.js';

const button=(p,name)=>p.getByRole('button',{name,exact:true}).last();
const asBuffer=async blob=>Buffer.from(await blob.arrayBuffer());
function turnClockwise(jpeg) {
  // EXIF/TIFF little endian, Orientation #274 = 6; all camera data are synthetic.
  const orientation=Buffer.from('ffe1002245786966000049492a0008000000010012010300010000000600000000000000','hex');
  return Buffer.concat([jpeg.subarray(0,2),orientation,jpeg.subarray(2)]);
}

export async function photoCompressionFlow({browser,options,open,openBackup,pick,saved,exportBackup}) {
  const ctx=await testDevice(browser,options);
  try {
    const p=await open(ctx);await button(p,'历程').click();await button(p,'瞬间').click();
    const raw=await p.evaluate(()=>{
      function make(w,h,format,pattern) {
        const c=document.createElement('canvas');c.width=w;c.height=h;
        const x=c.getContext('2d'),im=x.createImageData(w,h); let seed=5;
        for(let i=0;i<w*h;i++){
          const v=pattern ? ((seed=(Math.imul(seed,1664525)+1013904223)>>>0)>>>27) : 0;
          const first=i%w<w/2;
          im.data[i*4]=(first?170:25)+v;im.data[i*4+1]=40+v;
          im.data[i*4+2]=(first?25:170)+v;im.data[i*4+3]=pattern===2 && first?70:255;
        }
        x.putImageData(im,0,0);
        return c.toDataURL(format,.99).split(',')[1];
      }
      return [
        make(3072,384,'image/jpeg',1), // oriented before scaling
        make(2700,200,'image/png',1),   // genuine conversion to JPEG
        make(2880,32,'image/png',2),    // transparency must survive
        make(2560,40,'image/jpeg',1),   // inclusive no-reencode boundary
        make(2561,1,'image/png',0),     // a JPEG is larger than this source
      ];
    });
    // A nearly opaque single pixel is still transparency, even if resizing would
    // average its alpha to 255. Inspect this at source size or preserve the input.
    const tinyAlpha=await p.evaluate(async()=>{
      const c=document.createElement('canvas');c.width=2700;c.height=200;
      const x=c.getContext('2d'),a=x.createImageData(c.width,c.height);
      for(let i=0;i<a.data.length;i+=4) {a.data[i]=i%251;a.data[i+2]=i%239;a.data[i+3]=255;}
      a.data[3+4*1301]=254;x.putImageData(a,0,0);
      const source=await new Promise(ok=>c.toBlob(ok,'image/png'));
      const stored=(await(await import('/moment-media.js')).prepareMoment(source)).files[0][1];
      return [stored===source,stored.type,stored.size===source.size];
    });
    assert.deepEqual(tinyAlpha,[true,'image/png',true]);
    const formats=['jpeg','png','png','jpeg','png'];
    const files=raw.map((b,i)=>({name:i+'.'+formats[i],mimeType:'image/'+formats[i],buffer:Buffer.from(b,'base64')}));
    files[0].buffer=turnClockwise(files[0].buffer);
    const sizes=(page=p)=>page.locator('.moment-edit-row figcaption').allTextContents();
    const sizeText=n=>n<1048576?Math.round(n/1024).toLocaleString('zh-CN')+' KB':(Math.round(n*10/1048576)/10).toLocaleString('zh-CN')+' MB';
    const choose=async items=>p.locator('.moment-editor input[type=file]').setInputFiles(items);
    // Cancel after successful conversion and fail a mixed selection after its first file.
    await button(p,'添加瞬间').click();await choose([files[0]]);
    await p.locator('.moment-edit-row').waitFor();
    const prior=await sizes();assert.equal(prior.length,1);
    await choose([files[1],{name:'broken.jpg',mimeType:'image/jpeg',buffer:Buffer.from('broken')}]);
    await p.getByRole('alert').filter({hasText:'损坏'}).waitFor();
    assert.equal(await p.locator('.moment-edit-row').count(),1);assert.deepEqual(await sizes(),prior);
    await button(p,'取消').click();await saved(p);
    assert.deepEqual(await p.evaluate(async()=>{const s=await(await import('/storage.js')).load();return [s.media.size,s.data.moments?.length??0];}),[0,0]);
    await button(p,'添加瞬间').click();await choose(files);await p.locator('.moment-edit-row').nth(4).waitFor();
    // Keep a decoded original when the optional JPEG encoder fails. It remains untouched
    // even after later edit/reopen/restore (same guarantee as a pre-upgrade stored original).
    await p.evaluate(()=>{
      const real=HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob=function(cb,type,q){
        if(q===.88){HTMLCanvasElement.prototype.toBlob=real;cb(null);return;}
        return real.call(this,cb,type,q);
      };
    });
    await choose([files[0]]);await p.locator('.moment-edit-row').nth(5).waitFor();
    const draftSizes=await sizes();assert.equal(draftSizes.length,6);
    const viewport=p.viewportSize();
    for(const width of [320,390,430,440]) {
      await p.setViewportSize({width,height:width===440?956:viewport.height});
      assert(await p.locator('.moment-edit-row').first().evaluate(row=>{
        const rect=n=>n.getBoundingClientRect(),pic=rect(row.querySelector('img')),cap=rect(row.querySelector('figcaption')),end=rect(row.lastElementChild);
        return cap.top>=pic.bottom && Math.abs((cap.left+cap.right)-(pic.left+pic.right))<2 && end.right<=rect(row).right+1;
      }),'caption stays under its own photo and controls fit');
      assert(await p.locator('.moment-edit-row').evaluateAll(rows => rows.length === 6 && rows.every(row => {
        const { right } = row.getBoundingClientRect();
        const label = row.querySelector('span').getBoundingClientRect();
        const targets = [...row.querySelectorAll('button')].map(button => button.getBoundingClientRect());
        return targets.length === 3 && targets.every((box, i) =>
          box.width >= 44 && box.height >= 44 && box.right <= right + 1 &&
          (targets[i - 1] ?? label).right < box.left);
      })), 'move and remove symbols keep separate touch targets on every media row');
    }
    await p.setViewportSize(viewport);
    await button(p,'保存').click();await saved(p);
    assert(await p.locator('.moment-tile').evaluateAll(tiles=>tiles.length===6 && tiles.every(tile=>{
      const box=tile.getBoundingClientRect(), img=tile.querySelector('img');
      return box.width>=44 && box.height>=44 && box.height<=innerHeight &&
        getComputedStyle(img).objectFit==='contain';
    })), 'even the one-pixel panorama and tall portrait keep visible, tappable frames');
    await button(p,'查看照片 1').click();
    const corners=await p.locator('.moment-stage img').evaluate(async image=>{
      await image.decode();
      // Decoding can settle before the viewer paints. Allow one frame to
      // present the decoded photo, then sample once at each resolution.
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const c=document.createElement('canvas');c.width=4;c.height=20;
      const ctx=c.getContext('2d');ctx.drawImage(image,0,0,4,20);
      const pixel=(x,y)=>[...ctx.getImageData(x,y,1,1).data];
      const scaled=[pixel(2,3),pixel(2,17)];
      // Check the same pixel centers before downsampling, too. Preserve both
      // readings on failure so an orientation error can be distinguished from a scaling error.
      c.width=image.naturalWidth;c.height=image.naturalHeight;
      ctx.drawImage(image,0,0);
      const native=[3,17].map(y=>pixel(Math.floor(2.5*c.width/4),Math.floor((y+.5)*c.height/20)));
      return {size:[c.width,c.height],scaled,native};
    });
    assert.deepEqual(corners.size,[320,2560]);
    for(const [top,bottom] of [corners.scaled,corners.native]){
      assert(top[0]>top[2]+100 && bottom[2]>bottom[0]+100,'upright corner colors '+JSON.stringify(corners));
      assert(top[3]===255 && bottom[3]===255,'opaque JPEG samples '+JSON.stringify(corners));
    }
    await button(p,'关闭').click();await saved(p);
    const first=await exportBackup(p),{items}=first.snapshot.data.moments[0];
    assert.equal(items.length,6);assert.deepEqual(draftSizes,items.map(it=>sizeText(first.snapshot.media.get(it.path).size+first.snapshot.media.get(it.thumb).size)));

    for(const [i,[w,h]] of [[320,2560],[2560,190]].entries()){
      const it=items[i],blob=first.snapshot.media.get(it.path);
      assert.deepEqual([it.width,it.height],[w,h]);assert(it.path.endsWith('.jpg') && blob.type==='image/jpeg');
      assert(blob.size<files[i].buffer.length && blob.size>0);assert(first.snapshot.media.has(it.thumb));
    }
    for(const [i,fileIndex] of [[2,2],[3,3],[4,4],[5,0]]){
      const it=items[i],blob=first.snapshot.media.get(it.path);
      assert.equal(blob.type,files[fileIndex].mimeType);
      assert.deepEqual(await asBuffer(blob),files[fileIndex].buffer,'rejection, transparency, boundary and unprofitable conversions are lossless');
    }
    assert.deepEqual([items[5].width,items[5].height],[384,3072]);
    const fresh=await testDevice(browser,options);
    try {
      const r=await open(fresh);await openBackup(r);await pick(r,first.bytes);await button(r,'确认导入').click();await saved(r);
      await r.reload();await r.locator('body[data-offline=ready]').waitFor();await button(r,'历程').click();await button(r,'瞬间').click();
      await button(r,'编辑这个瞬间').click();assert.deepEqual(await sizes(r),draftSizes);
      await button(r,'后移第 1 项').click();assert.deepEqual(await sizes(r),[draftSizes[1],draftSizes[0],...draftSizes.slice(2)]);
      await button(r,'移除第 1 项').click();assert.deepEqual(await sizes(r),[draftSizes[0],...draftSizes.slice(2)]);
      await button(r,'取消').click();await saved(r);
      await button(r,'编辑这个瞬间').click();assert.deepEqual(await sizes(r),draftSizes);await button(r,'保存').click();await saved(r);
      const second=await exportBackup(r);assert.deepEqual(second.snapshot.data,first.snapshot.data);
      assert.equal(second.snapshot.media.size,first.snapshot.media.size);
      for(const [path,b] of first.snapshot.media) assert.deepEqual(await asBuffer(second.snapshot.media.get(path)),await asBuffer(b));
    } finally {await fresh.close();}
    console.log('Journal photo soft compression: orientation, pixels, geometry, byte preservation, atomic draft and complete restore verified');
  } finally {await ctx.close();}
}
