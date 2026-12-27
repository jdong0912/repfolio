import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { unzipSync } from 'fflate';
import { unpack } from '../app/archive.js';
import { testDevice } from './test-device.js';

const preset = ['划船机','滑雪机','单车','Assault Bike','冲刺','壶铃摇摆','Burpee 跳远','Ladder Drill','药球投掷',
  '壶铃单手仰卧起坐','壶铃 Plank Pull-through','壶铃俄罗斯转体','Skater Jump','农夫行走','Box Jump','负重箭步蹲','药球砸地'];
const panel = p => p.locator('dialog[open]').last();
const btn = (target, name) => target.getByRole('button', { name, exact: true }).last();
const rows = p => p.locator('#hiit-rows .hiit-exercise-row');
const row = (p, name) => p.locator('#hiit-rows').getByRole('button', { name, exact: true });
const search = p => p.locator('#hiit-search');
const rowId = (p, name) => row(p,name).getAttribute('data-exercise-id');
const idList = p => rows(p).evaluateAll(nodes => nodes.map(n=>n.dataset.exerciseId));
const iconSrc = (p, name) => row(p,name).locator('img').getAttribute('src');
const assertArtwork = async (p,name,src='/icon-hiit.svg') => {
  const artwork = row(p,name).locator('img');
  assert.equal(await artwork.getAttribute('src'),src);
  assert.ok(await artwork.evaluate(async img=>{ await img.decode(); return img.naturalWidth>0; }));
};
const imageWidth = i=>i.evaluate(async img=>{await img.decode();return img.naturalWidth;});
const save = async (p,saved) => {await btn(panel(p),'保存').tap();await saved(p);};
const edit = async (p,name) => {await row(p,name).tap();await panel(p).getByLabel('动作名称',{exact:true}).waitFor();};
const upload = async (p,path) => {
  const form=panel(p);
  const previous=await form.locator('.preview img').evaluateAll(imgs=>imgs[0]?.getAttribute('src')??null);
  await form.locator('input[name=hiitPhoto]').setInputFiles(path);
  // The shared photoField only publishes a preview after successful decode
  // and leaves the dialog inert during validation.
  await form.locator('.preview img[src^="blob:"]').waitFor();
  await p.waitForFunction(previous=>{
    const dialog=[...document.querySelectorAll('dialog[open]')].at(-1);
    return dialog?.ariaBusy!=='true' && dialog?.querySelector('.preview img')?.getAttribute('src')!==previous;
  },previous);
};
// The picker changes only the parent edit draft, not the persisted row.
const chooseArtwork = async (p,key) => {
  await panel(p).locator('[data-illustration-picker]').tap();
  await panel(p).locator('[data-illustration-key="'+key+'"]').tap();
};
const compare = new Intl.Collator('zh-Hans-u-co-pinyin',{sensitivity:'base'}).compare;

export async function hiitExerciseFlow({browser, options, open, openBackup, exportBackup, pick, saved, catalogRevision, disconnect, connect}) {
  const view={...options,viewport:{width:440,height:956}};
  const bytes=Buffer.from(await readFile(new URL('./historical/catalog-v8-first.zip.b64',import.meta.url),'utf8'),'base64');
  const expected=JSON.parse(await readFile(new URL('./historical/catalog-v8-first.expected.json',import.meta.url),'utf8'));
  assert.equal(createHash('sha256').update(bytes).digest('hex'),expected.sha256);
  const old=await unpack(new Blob([bytes]),async()=>{});
  assert.deepEqual(old.data,expected.data);
  assert.equal(createHash('sha256').update(Buffer.from(await old.media.get('media/sample.png').arrayBuffer())).digest('hex'),expected.mediaSha256);
  const image1=await readFile('dist/icon-192.png');
  const context=await testDevice(browser,view);
  const nav=async p=>{await btn(p,'HIIT').tap();await search(p).waitFor();};
  try {
    let p=await open(context);
    const initialRevision=await catalogRevision(p);
    // Reopen disconnected before the first visit. Missing precache entries
    // must not be masked by a prior online visit to the directory.
    await p.close();
    await disconnect(context);
    p=await open(context);
    await nav(p);
    await rows(p).first().waitFor();
    assert.equal(await rows(p).count(),preset.length);
    const stableIds = Object.fromEntries(await Promise.all(preset.map(async name=>[name,await rowId(p,name)])));
    assert.equal(new Set(Object.values(stableIds)).size,preset.length);
    const artwork=await rows(p).locator('img').evaluateAll(imgs=>Promise.all(imgs.map(async img=>{
      await img.decode();
      const {width,height}=img.getBoundingClientRect();
      return [img.getAttribute('src'),width,height,getComputedStyle(img).padding];
    })));
    assert.deepEqual(artwork,(await idList(p)).map(id=>['/'+id+'.svg',48,48,'0px']));
    await connect(context);
    assert.deepEqual(await idList(p),[...preset].sort(compare).map(name=>stableIds[name]));
    await search(p).fill('  '); // blank searches leave the complete flat list
    assert.equal(await rows(p).count(),preset.length);
    await search(p).fill('aSsAuLt');
    assert.deepEqual(await idList(p),[stableIds['Assault Bike']]);
    const group = p.getByRole('group', {name:'HIIT 内容',exact:true});
    const exercisesTab = btn(group,'动作'), wodTab = btn(group,'WoD');
    assert.equal(await exercisesTab.getAttribute('aria-pressed'),'true');
    const beforeSwitch = await catalogRevision(p);
    await wodTab.tap();
    assert.equal(await wodTab.getAttribute('aria-pressed'),'true');
    assert.equal(await exercisesTab.getAttribute('aria-pressed'),'false');
    assert.equal(await p.locator('#hiit-add').isVisible(),false);
    assert.equal(await search(p).isVisible(),false);
    assert.equal(await p.locator('#hiit-rows').isVisible(),false);
    assert.equal(await p.locator('#hiit-current').isVisible(),true);
    assert.equal(await p.locator('#content').evaluate(node=>node.scrollTop),0);
    await btn(p.locator('nav'),'动作').tap();await btn(p,'HIIT').tap();
    assert.equal(await wodTab.getAttribute('aria-pressed'),'true','revisiting HIIT retains current mode');
    await exercisesTab.tap();
    assert.equal(await exercisesTab.getAttribute('aria-pressed'),'true');
    assert.equal(await search(p).inputValue(),'aSsAuLt');
    assert.deepEqual(await idList(p),[stableIds['Assault Bike']]);
    assert.equal(await catalogRevision(p),beforeSwitch,'switching mode performs no writes');
    await search(p).fill('ＰＬＡＮＫ');
    assert.deepEqual(await idList(p),[stableIds['壶铃 Plank Pull-through']]);
    await search(p).fill('不存在');
    assert.equal(await rows(p).count(),0);
    await btn(p,'清空搜索').tap();
    assert.equal(await rows(p).count(),preset.length);
    assert.equal(await catalogRevision(p),initialRevision,'looking at the default list never writes data');

    // A long exercise list keeps its own position while the blank WoD is at
    // the top. Neither this UI state nor the selected mode enters a backup.
    const offset = await p.locator('#content').evaluate(node => {
      node.scrollTop=70;return node.scrollTop;
    });
    assert(offset>0);
    await wodTab.tap();
    assert.equal(await p.locator('#content').evaluate(node=>node.scrollTop),0);
    await exercisesTab.tap();
    assert.equal(await p.locator('#content').evaluate(node=>node.scrollTop),offset);
    await wodTab.tap();
    // Default artwork and presets do not prevent import of an actual released v8 backup.
    await openBackup(p);await pick(p,bytes);
    await btn(panel(p),'确认导入').tap();await saved(p);
    await nav(p);
    assert.equal(await exercisesTab.getAttribute('aria-pressed'),'true','import resets the transient mode');
    assert.deepEqual(await idList(p),[...preset].sort(compare).map(name=>stableIds[name]));

    // Create a real entry (not a strength action); verify default and uploaded artwork.
    const create='新建动作测试';
    await btn(p,'添加 HIIT 动作').tap();
    await panel(p).getByLabel('动作名称',{exact:true}).fill(create);
    await panel(p).locator('input[name=hiitPhoto]').setInputFiles({name:'bad.png',mimeType:'image/png',buffer:Buffer.from('bad image')});
    await panel(p).getByRole('alert').filter({hasText:'请选择 JPEG、PNG 或 WebP 图片'}).waitFor();
    await chooseArtwork(p,'rower');
    await upload(p,'dist/icon-192.png');
    await save(p,saved);
    const createdId=await rowId(p,create);
    assert(!Object.values(stableIds).includes(createdId));
    assert.match(await iconSrc(p,create),/^blob:/);
    assert.equal(await imageWidth(row(p,create).locator('img')),192);

    const canceledRevision=await catalogRevision(p);
    await edit(p,create);
    await panel(p).getByLabel('动作名称',{exact:true}).fill('不应保存');
    await chooseArtwork(p,'ski-erg');
    await upload(p,'dist/icon-512.png');
    await btn(panel(p),'取消').tap();
    await saved(p);
    assert.equal(await catalogRevision(p),canceledRevision);
    assert.equal(await row(p,'不应保存').count(),0);
    assert.equal(await imageWidth(row(p,create).locator('img')),192);

    const renamed='测试动作重命名';
    await edit(p,create);
    await panel(p).getByLabel('动作名称',{exact:true}).fill(renamed);
    await upload(p,'dist/icon-512.png');
    await save(p,saved);
    assert.equal(await rowId(p,renamed),createdId);
    assert.equal(await row(p,create).count(),0);
    assert.equal(await imageWidth(row(p,renamed).locator('img')),512);

    // Existing photograph removal returns to the authored SVG and actually
    // removes both inactive uploads from the complete local backup.
    await edit(p,renamed);await btn(panel(p),'移除图片').tap();await save(p,saved);
    await assertArtwork(p,renamed,'/hiit-rower.svg');
    // Rebinding while a personal image is present must retain the exact file.
    await edit(p,renamed);await upload(p,'dist/icon-192.png');await save(p,saved);
    await edit(p,renamed);await chooseArtwork(p,'ski-erg');await save(p,saved);
    assert.equal(await imageWidth(row(p,renamed).locator('img')),192);
    await edit(p,renamed);await btn(panel(p),'移除图片').tap();await save(p,saved);
    await assertArtwork(p,renamed,'/hiit-ski-erg.svg');

    // Rename a preset, keep its original identity and assign persistent artwork.
    const renamedPreset='划船机（测试）';
    await edit(p,'划船机');
    await panel(p).getByLabel('动作名称',{exact:true}).fill(renamedPreset);
    await chooseArtwork(p,'box-jump');
    await save(p,saved);
    await assertArtwork(p,renamedPreset,'/hiit-box-jump.svg');
    await edit(p,renamedPreset);
    await panel(p).locator('[data-illustration-picker]').tap();
    await panel(p).locator('[data-illustration-reset]').tap();
    await save(p,saved);
    await assertArtwork(p,renamedPreset,'/hiit-rower.svg');
    await edit(p,renamedPreset);
    await upload(p,'dist/icon-192.png');await save(p,saved);
    assert.equal(await rowId(p,renamedPreset),stableIds['划船机']);
    await edit(p,'药球投掷');
    await btn(panel(p),'删除动作').tap();
    await btn(panel(p),'取消').tap();
    assert.equal(await row(p,'药球投掷').count(),1);
    // The confirmation may return to the edit sheet or close it; both preserve the row.
    if(!await panel(p).isVisible())await edit(p,'药球投掷');
    await btn(panel(p),'删除动作').tap();
    await btn(panel(p),'删除动作').tap();await saved(p);
    assert.equal(await row(p,'药球投掷').count(),0);
    assert.equal(await rows(p).count(),preset.length);

    await p.close();
    await disconnect(context);
    p=await open(context);
    await nav(p);
    assert.equal(await rowId(p,renamed),createdId);
    assert.equal(await rowId(p,renamedPreset),stableIds['划船机']);
    assert.equal(await row(p,'药球投掷').count(),0);
    await assertArtwork(p,renamed,'/hiit-ski-erg.svg');
    assert.equal(await imageWidth(row(p,renamedPreset).locator('img')),192);
    await connect(context);
    const exported=await exportBackup(p);
    const {hiit_exercises:exercises,hiit_exercise_preset_revision:presetRevision,...unchanged}=exported.snapshot.data;
    assert.equal(presetRevision,2);
    assert.deepEqual(unchanged,old.data,'HIIT leaves other catalog tables and extension fields intact');
    assert.equal(exercises.length,preset.length);
    const bound=exercises.find(e=>e.id===createdId);
    assert.equal(bound.icon_key,'default');
    assert.equal(bound.illustration_key,'ski-erg');
    assert.equal(bound.image,null);
    const restoredPreset=exercises.find(e=>e.id===stableIds['划船机']);
    assert.equal(restoredPreset.icon_key,'rower');
    assert.equal(restoredPreset.illustration_key??null,null,'reset preserves the preset default without rebinding');
    const photo=exercises.find(e=>e.id===stableIds['划船机']).image;
    assert.match(photo,/^media\/.*\.png$/);
    assert.deepEqual(Buffer.from(await exported.snapshot.media.get(photo).arrayBuffer()),image1);
    assert.deepEqual([...exported.snapshot.media.keys()].sort(),[...old.media.keys(),photo].sort());
    for(const [path,blob] of old.media)assert.deepEqual(Buffer.from(await exported.snapshot.media.get(path).arrayBuffer()),Buffer.from(await blob.arrayBuffer()));

    // Restore through the real chooser in a separate empty device, then export
    // again to prove every substantive archived file and picture is identical.
    const fresh=await testDevice(browser,view);
    try {
      const q=await open(fresh);
      await openBackup(q);await pick(q,exported.bytes);await btn(panel(q),'确认导入').tap();await saved(q);
      await nav(q);
      assert.equal(await rowId(q,renamed),createdId);
      assert.equal(await rowId(q,renamedPreset),stableIds['划船机']);
      assert.equal(await row(q,'药球投掷').count(),0);
      await assertArtwork(q,renamed,'/hiit-ski-erg.svg');
      assert.equal(await imageWidth(row(q,renamedPreset).locator('img')),192);
      const roundtrip=await exportBackup(q);
      const before=unzipSync(exported.bytes),after=unzipSync(roundtrip.bytes);
      const substantive=files=>Object.keys(files).filter(k=>k.startsWith('data/')||k.startsWith('media/')||k.startsWith('moments/')).sort();
      assert.deepEqual(substantive(after),substantive(before));
      for(const name of substantive(before))assert.deepEqual(after[name],before[name],name);
    } finally {await fresh.close();}
  } finally {
    await connect(context);
    await context.close();
  }
  // Frozen #175 exporter output models an already-customized v1 directory.
  // The missing old presets represent intentional deletions, not an empty/new install.
  const v1Name='v8-4b54546-hiit-v1';
  const v1Bytes=Buffer.from(await readFile(new URL('./historical/'+v1Name+'.zip.b64',import.meta.url),'utf8'),'base64');
  const v1Expected=JSON.parse(await readFile(new URL('./historical/'+v1Name+'.expected.json',import.meta.url),'utf8'));
  const hash=buffer=>createHash('sha256').update(buffer).digest('hex');
  assert.equal(hash(v1Bytes),v1Expected.sha256);
  const v1=await unpack(new Blob([v1Bytes]),async()=>{});
  assert.deepEqual(v1.data,v1Expected.data);
  const upgraded=await testDevice(browser,view);
  const assertV1View=async (p,additionVisible)=>{
    assert.equal(await rows(p).count(),additionVisible?6:5);
    assert.equal(await rowId(p,'旧划船动作'),'hiit-rower');
    assert.equal(await imageWidth(row(p,'旧划船动作').locator('img')),192);
    assert.equal(await rowId(p,'ＢＯＸ ＪＵＭＰ'),'synthetic-box');
    assert.equal(await rowId(p,'旧自定义持物行走'),'hiit-farmers-walk');
    // A matching preset name or ID alone must never choose an illustration.
    await assertArtwork(p,'ＢＯＸ ＪＵＭＰ');
    await assertArtwork(p,'旧自定义持物行走');
    assert.equal(await rowId(p,'药球投掷'),'hiit-wall-ball');
    assert.equal(await row(p,'Wall Ball').count(),0);
    assert.equal(await imageWidth(row(p,'药球投掷').locator('img')),192);
    assert.equal(await rowId(p,'药球砸地'),'hiit-medicine-ball-slam');
    await assertArtwork(p,'药球砸地','/hiit-medicine-ball-slam.svg');
    assert.equal(await row(p,'农夫行走').count(),0,'stable-ID collision does not overwrite');
    assert.equal(await row(p,'Box Jump').count(),0,'normalized-name collision does not duplicate');
    assert.equal(await row(p,'划船机').count(),0,'custom name is preserved');
    assert.equal(await row(p,'滑雪机').count(),0,'removed old preset is not resurrected');
    if(additionVisible){
      assert.equal(await rowId(p,'负重箭步蹲'),'hiit-weighted-lunge');
      await assertArtwork(p,'负重箭步蹲','/hiit-weighted-lunge.svg');
    }else assert.equal(await row(p,'负重箭步蹲').count(),0,'removed new preset is not resurrected');
  };
  try {
    let p=await open(upgraded);
    await openBackup(p);await pick(p,v1Bytes);await btn(panel(p),'确认导入').tap();await saved(p);
    const restoredRevision=await catalogRevision(p);
    await nav(p);
    await assertV1View(p,true);
    assert.equal(await catalogRevision(p),restoredRevision,'legacy projection is read-only');
    // Cancel a deletion before materializing the revision-2 directory.
    await edit(p,'负重箭步蹲');await btn(panel(p),'删除动作').tap();await btn(panel(p),'取消').tap();
    if(await panel(p).isVisible())await btn(panel(p),'取消').tap();
    await saved(p);
    assert.equal(await catalogRevision(p),restoredRevision);
    await edit(p,'负重箭步蹲');
    await btn(panel(p),'删除动作').tap();await btn(panel(p),'删除动作').tap();await saved(p);
    await assertV1View(p,false);
    await p.close();await disconnect(upgraded);p=await open(upgraded);await nav(p);
    await assertV1View(p,false);
    await connect(upgraded);
    const exported=await exportBackup(p);
    const expectedRows=v1Expected.data.hiit_exercises.map(entry=>entry.id==='hiit-wall-ball'?{...entry,name:'药球投掷'}:entry);
    expectedRows.push({id:'hiit-medicine-ball-slam',name:'药球砸地',icon_key:'medicine-ball-slam',image:null});
    assert.deepEqual(exported.snapshot.data,{...v1Expected.data,hiit_exercises:expectedRows,hiit_exercise_preset_revision:2});
    assert.equal(hash(Buffer.from(await exported.snapshot.media.get('media/old-hiit.png').arrayBuffer())),v1Expected.mediaSha256);
    const fresh=await testDevice(browser,view);
    try {
      const q=await open(fresh);
      await openBackup(q);await pick(q,exported.bytes);await btn(panel(q),'确认导入').tap();await saved(q);await nav(q);
      await assertV1View(q,false);
    }finally{await fresh.close();}
  }finally {await connect(upgraded);await upgraded.close();}
  console.log('HIIT exercise library: legacy customized v1 restore, normalized collision, stable-ID collision, cancel, delete-only materialization, offline/backup persistence');
  console.log('HIIT exercise library: real default/search/create/rename/delete, validation/cancel, artwork replace/remove, stable identity, offline and ZIP restore');
}
