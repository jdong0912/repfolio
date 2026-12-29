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
const counts = p => p.getByRole('group',{name:'HIIT 内容',exact:true}).locator('.hiit-segment-count').allTextContents();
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
  const assertEditorHeader=async(q,title,initialFocus=true)=>{
    const editor=q.getByRole('dialog',{name:title,exact:true});
    await editor.waitFor();
    assert(await editor.evaluate((d,{title,initialFocus})=>{
      const bar=d.querySelector(':scope > .bar'),heading=bar.querySelector('h2');
      const cancel=bar.querySelector('.bar-tools button:first-child'),save=bar.querySelector('#wod-save');
      const r=bar.getBoundingClientRect(),h=heading.getBoundingClientRect(),a=cancel.getBoundingClientRect(),b=save.getBoundingClientRect();
      return heading.textContent===title&&d.getAttribute('aria-labelledby')===heading.id&&
        (!initialFocus||document.activeElement===heading)&&cancel.textContent==='取消'&&save.textContent==='保存'&&
        Math.abs(h.left+h.width/2-r.left-r.width/2)<.1&&
        Math.abs(a.left-r.left)<.1&&Math.abs(b.right-r.right)<.1&&
        a.width>=44&&a.height>=44&&b.width>=44&&b.height>=44&&a.right<=h.left&&h.right<=b.left&&
        r.height===69&&h.height<=20.5&&heading.scrollWidth<=heading.clientWidth+1&&
        getComputedStyle(cancel,'::before').backgroundImage==='none'&&getComputedStyle(cancel,'::before').backgroundColor==='rgba(0, 0, 0, 0)'&&
        getComputedStyle(save,'::before').backgroundImage.includes('linear-gradient');
    },{title,initialFocus}),'WOD editor has true centered title, clear primary action and separated 44px controls');
  };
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
    const exercisesTab = btn(group,'动作'), wodTab = btn(group,'WOD');
    assert.deepEqual(await counts(p),['17','0'],'the filtered exercise list does not change full-library totals');
    // The approved mixed glyphs use an outline and two filled details. The
    // decorative SVGs must retain the segment's accessible text and color.
    const checkGlyph = async (control,detail) => assert(await control.locator('svg').evaluate((svg,detail)=>{
      const {width,height}=svg.getBoundingClientRect(), style=getComputedStyle(svg);
      const children=[...svg.children];
      return svg.getAttribute('aria-hidden')==='true' && svg.getAttribute('focusable')==='false' &&
        width===17 && height===17 && style.strokeWidth==='1.8px' && style.color===getComputedStyle(svg.parentElement).color &&
        children.map(n=>n.localName).join(',')===['path',detail,detail].join(',') &&
        getComputedStyle(children[0]).stroke===style.color && getComputedStyle(children[0]).fill==='none' &&
        children.slice(1).every(n=>getComputedStyle(n).fill===style.color && getComputedStyle(n).stroke==='none');
    },detail),'segment glyph retains its outline, filled details, and inherited color');
    await checkGlyph(exercisesTab,'circle');await checkGlyph(wodTab,'rect');
    assert.equal(await exercisesTab.getAttribute('aria-pressed'),'true');
    const beforeSwitch = await catalogRevision(p);
    await wodTab.tap();
    await checkGlyph(exercisesTab,'circle');await checkGlyph(wodTab,'rect');
    assert.equal(await wodTab.getAttribute('aria-pressed'),'true');
    assert.equal(await exercisesTab.getAttribute('aria-pressed'),'false');
    assert.equal(await p.locator('#hiit-add').isVisible(),false);
    assert.equal(await p.locator('#hiit-wod-add').isVisible(),true);
    await p.locator('#hiit-wod-rows').getByRole('heading',{name:'创建第一个 WOD'}).waitFor();
    assert.equal(await p.locator('.wod-empty p').count(),0);
    const emptyCreate=p.locator('.wod-empty').getByRole('button',{name:'新建 WOD',exact:true});
    assert(await emptyCreate.isVisible());
    assert.equal(await wodTab.getAttribute('aria-description'),'0 个 WOD');
    assert.equal(await p.locator('#hiit-wod-rows').getAttribute('aria-label'),'WOD');
    await emptyCreate.tap();await assertEditorHeader(p,'新建 WOD');
    await p.setViewportSize({width:320,height:750});await assertEditorHeader(p,'新建 WOD',false);
    await p.setViewportSize(view.viewport);
    await btn(panel(p),'取消').tap();await saved(p);
    assert.equal(await catalogRevision(p),beforeSwitch,'canceling a blank WOD draft does not write');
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

    // A long exercise list keeps its own position while a fresh WOD list is at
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
    assert.deepEqual(await counts(p),['18','0']);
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
    // Exercise references live in reusable WOD plans: they support ordered
    // multi-select, repeats and stage timing without changing the exercise library.
    const wodName='全身间歇循环 WoD'; // A user-authored mixed-case name must not be rewritten.
    const wodRows=q=>q.locator('#hiit-wod-rows [data-wod-id]');
    const openWod=(q,name=wodName)=>wodRows(q).filter({hasText:name}).tap();
    const stage=q=>q.locator('dialog[open] .wod-stage');
    const rowIds=async q=>q.locator('dialog[open] .wod-picked-exercise').evaluateAll(items=>items.map(item=>item.dataset.wodExerciseId));
    const choose=async(q,ids)=>{
      const prior=await rowIds(q);
      await panel(q).locator('.wod-add-exercise').tap();
      for(const id of ids)await panel(q).locator('.wod-pick-option[data-exercise-id="'+id+'"]').tap();
      await btn(panel(q),'完成').tap();
      await q.locator('.wod-picker[open]').waitFor({state:'detached'});
      assert.deepEqual(await rowIds(q),[...prior,...ids]);
    };
    const shot=async(q,name)=>{
      if(!process.env.REPFOLIO_WOD_SHOTS)return;
      await q.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].filter(i=>i.getBoundingClientRect().width>0).map(i=>i.decode().catch(()=>{})));});
      await q.screenshot({path:process.env.REPFOLIO_WOD_SHOTS+'/'+name+'.png',animations:'disabled'});
    };
    const cardPreview = (q,name) => q.locator('.wod-card').filter({hasText:name}).locator('.wod-preview');
    const assertPreview = async (q,name,expected) => {
      const actual=await cardPreview(q,name).locator('.wod-preview-row').evaluateAll(rows=>rows.map(row=>{
        const r=row.getBoundingClientRect(),strip=row.querySelector('.wod-strip').getBoundingClientRect();
        const timing=row.querySelector('.wod-preview-meta'),m=timing.getBoundingClientRect();
        const imgs=[...row.querySelectorAll('.wod-thumb img')],boxes=imgs.map(img=>img.getBoundingClientRect());
        return { sources:imgs.map(img=>img.getAttribute('src').startsWith('blob:')?'photo':img.getAttribute('src')),
          lines:new Set(boxes.map(b=>Math.round(b.top))).size, left:strip.left,right:m.right,
          fits:strip.right<=m.left+.1&&m.right<=r.right+.1&&m.bottom<=r.bottom+.1&&strip.bottom<=r.bottom+.1&&
            [...timing.children].every(n=>n.scrollWidth<=n.clientWidth+1)&&
            boxes.every(b=>b.width===38&&b.height===38&&b.left>=strip.left-.1&&b.right<=strip.right+.1&&b.top>=strip.top-.1&&b.bottom<=strip.bottom+.1) };
      }));
      assert.deepEqual(actual.map(r=>r.sources),expected,'all illustrations preserve the stored Stage and action sequence');
      assert(actual.every(r=>r.fits&&Math.abs(r.left-actual[0].left)<.1&&Math.abs(r.right-actual[0].right)<.1),'preview wraps within shared illustration and timing rails');
      return actual.map(r=>r.lines);
    };
    await wodTab.tap();
    await p.locator('#hiit-wod-add').tap();await assertEditorHeader(p,'新建 WOD');
    const nameField=panel(p).locator('#hiit-wod-name');
    assert.equal(await nameField.getAttribute('aria-label'),'WOD 名称');
    assert.equal(await nameField.getAttribute('placeholder'),'为 WOD 命名');
    assert.equal(await panel(p).locator('.wod-identity label').count(),0);
    assert.equal(await panel(p).locator('.wod-timing-group').count(),0);
    assert.equal(await panel(p).getByRole('heading',{name:'Stages',exact:true}).count(),0);
    assert.equal(await panel(p).locator('.wod-identity .wod-meta').isVisible(),false);
    assert.deepEqual(await panel(p).locator('.wod-config-label').allTextContents(),['Stage 间休息','循环次数','循环间恢复']);
    assert.deepEqual(await panel(p).locator('.wod-config-value').allTextContents(),['60s','不预设','手动继续']);
    assert(await panel(p).locator('.wod-config-grid').evaluate(grid=>{
      const items=[...grid.children],r=grid.getBoundingClientRect();
      return items.every(item=>{
        const b=item.getBoundingClientRect(),label=item.firstElementChild.getBoundingClientRect(),value=item.lastElementChild.getBoundingClientRect();
        return b.top===r.top && b.left>=r.left && b.right<=r.right+.1 && label.bottom<=value.top && value.height>0;
      });
    }),'all three configuration metrics remain visible and share a row');
    assert.match(await stage(p).first().locator('.wod-stage-toggle').innerText(),/ON 40s \/ OFF 20s · 0 个动作/);
    assert(await panel(p).evaluate(dialog=>{
      const measure=n=>{const b=n.getBoundingClientRect(),f=n.firstElementChild.getBoundingClientRect(),g=n.querySelector('svg').getBoundingClientRect();return [b.left+b.width/2,b.width,b.height,f.width,f.height,g.width,g.height];};
      const a=measure(dialog.querySelector('.wod-identity .secondary-tool')),b=measure(dialog.querySelector('.wod-stage-setup'));
      return a.every((n,i)=>Math.abs(n-b[i])<.1)&&a.slice(1).join(',')==='44,44,30,30,18,18';
    }),'global and Stage slider controls share a 44px target, 30px face, 18px glyph and trailing axis');
    assert.equal(await panel(p).getByRole('button',{name:'管理动作',exact:true}).count(),0);
    assert.equal(await panel(p).locator('.wod-stage-footer.can-sort').count(),0);
    assert(await panel(p).locator('.wod-stage-footer').evaluate(f=>f.firstElementChild.getBoundingClientRect().width===f.getBoundingClientRect().width));
    const beforeDraft=await catalogRevision(p);
    const validationAlert=q=>panel(q).locator(':scope > .error');
    const assertError=async(q,message)=>assert.equal(await validationAlert(q).textContent(),message);
    const assertFieldError=async(q,field)=>{
      assert.equal(await field.getAttribute('aria-invalid'),'true');
      assert.equal(await field.getAttribute('aria-describedby'),await validationAlert(q).getAttribute('id'));
    };
    await panel(p).locator('#wod-save').tap();
    await assertError(p,'请填写 WOD 名称');await assertFieldError(p,nameField);
    assert.equal(await nameField.evaluate(n=>document.activeElement===n),true);
    await nameField.fill('   ');await assertError(p,'请填写 WOD 名称');
    await nameField.fill('');await nameField.pressSequentially('Classic 4X3');
    await assertError(p,'');assert.equal(await nameField.getAttribute('aria-invalid'),null);
    assert.equal(await nameField.getAttribute('aria-describedby'),null);
    assert.equal(await nameField.evaluate(n=>document.activeElement===n),true,'correcting the name retains the same input focus');
    await panel(p).locator('#wod-save').tap();await assertError(p,'每个 Stage 至少需要一个动作');
    await nameField.fill(wodName);await assertError(p,'每个 Stage 至少需要一个动作');
    await panel(p).locator('.wod-add-exercise').tap();
    await btn(panel(p),'取消').tap();await assertError(p,'每个 Stage 至少需要一个动作');
    await panel(p).locator('#wod-add-stage').tap();
    await choose(p,[stableIds['划船机']]);await assertError(p,'每个 Stage 至少需要一个动作');
    assert.equal(await panel(p).locator('.wod-identity .wod-meta').innerText(),'每次循环 1 个动作','incomplete schedule has no duration');
    await stage(p).first().locator('.wod-stage-toggle').tap();
    await choose(p,[stableIds['滑雪机']]);await assertError(p,'');
    await panel(p).locator('#wod-add-stage').tap();await panel(p).locator('#wod-save').tap();
    await assertError(p,'每个 Stage 至少需要一个动作');
    await stage(p).last().locator('.wod-stage-setup').tap();
    await btn(panel(p),'移除 Stage').tap();await btn(panel(p),'移除 Stage').tap();
    await assertError(p,'');
    assert.equal(await panel(p).locator('.wod-identity .wod-meta').innerText(),'每次循环 2 个动作 · 2:20');
    await panel(p).getByRole('button',{name:'WOD 设置',exact:true}).tap();
    await panel(p).getByLabel('循环次数',{exact:true}).selectOption('fixed');
    assert.equal(await panel(p).getByLabel('次数',{exact:true}).inputValue(),'1');
    assert.equal(await panel(p).getByLabel('循环间恢复',{exact:true}).isVisible(),false);await btn(panel(p),'完成').tap();
    assert.equal(await panel(p).locator('.wod-identity .wod-meta').innerText(),'每次循环 2 个动作 · 2:20 · 全程 2:20');
    assert.equal(await catalogRevision(p),beforeDraft,'correcting validation does not save the draft');
    // Canceling an unsaved draft should require explicit discard.
    await btn(panel(p),'取消').tap();
    const keepEditing=btn(panel(p),'继续编辑');
    assert(await keepEditing.evaluate(b=>parseFloat(getComputedStyle(b).paddingInlineStart)>=12&&b.getBoundingClientRect().height>=44));
    assert.equal(await panel(p).locator('.wod-discard-choices button').count(),2);
    await keepEditing.tap();
    assert.equal(await nameField.inputValue(),wodName);
    await btn(panel(p),'取消').tap();
    await btn(panel(p),'放弃修改').tap();await saved(p);
    assert.equal(await catalogRevision(p),beforeDraft);
    assert.equal(await wodRows(p).count(),0);
    await p.locator('#hiit-wod-add').tap();
    await nameField.fill(wodName);
    const engineIds=['单车','滑雪机','Assault Bike','冲刺'].map(key=>stableIds[key]);
    const strengthIds=['壶铃摇摆','壶铃 Plank Pull-through','壶铃俄罗斯转体','壶铃单手仰卧起坐'].map(key=>stableIds[key]);
    await choose(p,engineIds);
    assert.equal(await panel(p).locator('.wod-identity .wod-meta').innerText(),'每次循环 4 个动作 · 3:40');
    await stage(p).first().locator('.wod-stage-setup').tap();
    assert.equal(await panel(p).getByLabel('ON（工作）',{exact:true}).inputValue(),'40');
    assert.equal(await panel(p).getByLabel('OFF（动作间休息）',{exact:true}).inputValue(),'20');
    const workInput=panel(p).getByLabel('ON（工作）',{exact:true}),restInput=panel(p).getByLabel('OFF（动作间休息）',{exact:true});
    await workInput.fill('0');await btn(panel(p),'完成').tap();
    await assertError(p,'ON（工作）应为 1–3600 的整数');await assertFieldError(p,workInput);
    await restInput.fill('-1');await assertError(p,'ON（工作）应为 1–3600 的整数');
    await workInput.fill('40');await assertError(p,'');
    await btn(panel(p),'完成').tap();await assertError(p,'OFF（动作间休息）应为 0–3600 的整数');
    await assertFieldError(p,restInput);
    await restInput.fill('');await assertError(p,'OFF（动作间休息）应为 0–3600 的整数');
    await restInput.fill('0');await assertError(p,'');
    await btn(panel(p),'取消').tap();
    assert.match(await stage(p).first().locator('.wod-stage-toggle').innerText(),/ON 40s \/ OFF 20s/);
    assert.equal(await catalogRevision(p),beforeDraft);
    async function setTiming(target,on,off) {
      await target.locator('.wod-stage-setup').tap();
      await panel(p).getByLabel('ON（工作）',{exact:true}).fill(String(on));
      await panel(p).getByLabel('OFF（动作间休息）',{exact:true}).fill(String(off));
      await btn(panel(p),'完成').tap();
    }
    await setTiming(stage(p).first(),45,20);
    const beforeReorder = await catalogRevision(p);
    async function dragHandles(from,to,after=false){
      const a=await from.boundingBox(), b=await to.boundingBox();
      const start={x:Math.round(a.x+a.width/2),y:Math.round(a.y+a.height/2)};
      const end={x:start.x,y:Math.round(b.y+b.height/2+(after?5:-5))};
      const engine=browser.browserType().name();
      const client=engine==='chromium'?await context.newCDPSession(p):p._connection.toImpl(p).delegate._pageProxySession;
      let last=[];
      async function touch(type,point){
        const points=point?[{...point,id:1}]:[];
        const actual=engine==='webkit'&&type==='touchEnd'&&!points.length?last:points;
        last=points;await client.send('Input.dispatchTouchEvent',{type,touchPoints:actual});
      }
      await touch('touchStart',start);
      for(let i=1;i<=7;i++)await touch('touchMove',{x:start.x,y:Math.round(start.y+i*(end.y-start.y)/7)});
      await touch('touchEnd');if(engine==='chromium')await client.detach();
    }
    assert.equal(await panel(p).locator('.wod-picked-exercise .wod-more').count(),0,'ordinary rows need no action popovers');
    const manage=()=>panel(p).getByRole('button',{name:'管理动作',exact:true});
    const manageDone=()=>panel(p).getByRole('button',{name:'完成动作管理',exact:true});
    const erases=()=>panel(p).locator('.wod-action-remove');
    await manage().tap();
    let handles=panel(p).locator('.gym-sort-grip');
    assert.equal(await handles.count(),4);
    assert.equal(await erases().count(),4);
    assert(await erases().evaluateAll(ns=>ns.every(n=>n.getBoundingClientRect().width===44&&n.getBoundingClientRect().height===44)));
    await shot(p,'wod-manage');
    await dragHandles(handles.first(),handles.last(),true);
    engineIds.push(engineIds.shift());
    assert.deepEqual(await rowIds(p),engineIds);
    // Remove a row after moving it without rebuilding: the gesture must not
    // leave a stale row-index delete callback, even for same-name instances.
    const removed=engineIds.shift();
    await erases().first().tap();
    assert.deepEqual(await rowIds(p),engineIds);
    assert.equal(await handles.count(),3);
    await handles.first().focus();await p.keyboard.press('ArrowDown');
    assert.deepEqual(await rowIds(p),[engineIds[1],engineIds[0],engineIds[2]]);
    await p.keyboard.press('ArrowUp');
    assert.deepEqual(await rowIds(p),engineIds);
    await manageDone().tap();
    assert.equal(await handles.count(),0);
    assert.equal(await erases().count(),0);
    await choose(p,[removed]);engineIds.push(removed);
    assert.equal(await catalogRevision(p),beforeReorder,'managing and adding only changes the draft');
    assert.match(await panel(p).locator('.wod-identity .wod-meta').innerText(),/^每次循环 4 个动作/);
    await panel(p).locator('#wod-add-stage').tap();
    await choose(p,strengthIds);
    await setTiming(stage(p).last(),40,0);
    await panel(p).locator('#wod-add-stage').tap();
    await choose(p,[stableIds['药球投掷']]);
    const ballIds=Array(4).fill(stableIds['药球投掷']);
    // Single-action management permits removal, but never shows a drag grip.
    await manage().tap();assert.equal(await handles.count(),0);assert.equal(await erases().count(),1);
    await erases().first().tap();assert.deepEqual(await rowIds(p),[]);
    assert.equal(await manage().count(),0);assert.equal(await manageDone().count(),0);
    assert(await panel(p).locator('.wod-add-exercise').isEnabled());
    // The picker still allows deliberately repeating the same action by adding
    // it again; the old per-row duplicate/menu path is gone.
    await choose(p,[ballIds[0]]);
    for(let i=0;i<3;i++)await choose(p,[ballIds[0]]);
    assert.deepEqual(await rowIds(p),ballIds);
    assert.equal(new Set(await panel(p).locator('.wod-picked-exercise').evaluateAll(rs=>rs.map(r=>r.dataset.wodInstanceId))).size,4);
    const stageSetup=stage(p).last().locator('.wod-stage-setup');
    assert.equal(await stageSetup.evaluate(b=>b.getBoundingClientRect().height),44);
    await stageSetup.tap();
    assert.equal(await panel(p).getByLabel('执行遍数',{exact:true}).count(),0);
    assert.equal(await panel(p).getByLabel('节奏',{exact:true}).count(),0);
    assert.equal(await panel(p).getByLabel('ON（工作）',{exact:true}).inputValue(),'40');
    assert.equal(await panel(p).getByLabel('OFF（动作间休息）',{exact:true}).inputValue(),'20');
    await panel(p).getByLabel('ON（工作）',{exact:true}).fill('30');
    await panel(p).getByLabel('OFF（动作间休息）',{exact:true}).fill('15');
    await btn(panel(p),'完成').tap();
    const settings=()=>panel(p).getByRole('button',{name:'WOD 设置',exact:true});
    assert.equal(await settings().evaluate(b=>b.getBoundingClientRect().height),44);
    await settings().tap();
    const gapField=panel(p).getByLabel('Stage 间休息',{exact:true}), cyclesSelect=panel(p).getByLabel('循环次数',{exact:true});
    const cyclesField=panel(p).getByLabel('次数',{exact:true}), recoverySelect=panel(p).getByLabel('循环间恢复',{exact:true});
    const recoveryField=panel(p).getByLabel('循环间休息',{exact:true});
    assert.deepEqual(await cyclesSelect.locator('option').allTextContents(),['不预设','固定次数']);
    const restNote=panel(p).locator('.wod-note');assert.equal(await restNote.innerText(),'Stage 间与循环间仅计对应休息，不叠加');
    assert(await restNote.evaluate(n=>n.getBoundingClientRect().height<=parseFloat(getComputedStyle(n).lineHeight)+.5&&n.scrollWidth<=n.clientWidth),'rest note naturally fits one line at 440px');
    await gapField.fill('3601');await btn(panel(p),'完成').tap();
    await assertError(p,'Stage 间休息应为 0–3600 的整数');await assertFieldError(p,gapField);
    await gapField.fill('99');await assertError(p,'');
    await cyclesSelect.selectOption('fixed');
    assert.equal(await cyclesField.inputValue(),'1');assert.equal(await recoverySelect.isVisible(),false);
    assert.equal(await cyclesField.evaluate(n=>n.parentElement.textContent),'次');
    assert(await cyclesField.evaluate(n=>{const row=n.parentElement,prior=row.previousElementSibling;return prior.querySelector('select')?.getAttribute('aria-label')==='循环次数'&&row.getBoundingClientRect().top>=prior.getBoundingClientRect().bottom;}),'count stays on its own conditional row');
    await cyclesField.fill('0');await btn(panel(p),'完成').tap();
    await assertError(p,'次数应为 1–99 的整数');await assertFieldError(p,cyclesField);
    await gapField.fill('98');await assertError(p,'次数应为 1–99 的整数');
    await cyclesSelect.selectOption('manual');await assertError(p,'');assert.equal(await cyclesField.isVisible(),false);
    await cyclesSelect.selectOption('fixed');await cyclesField.fill('2');
    await recoverySelect.selectOption('fixed');
    assert.equal(await recoveryField.inputValue(),'60');
    assert.equal(await recoveryField.evaluate(n=>n.parentElement.textContent),'秒');
    assert(await recoveryField.evaluate(n=>{const row=n.parentElement,prior=row.previousElementSibling;return prior.querySelector('select')?.getAttribute('aria-label')==='循环间恢复'&&row.getBoundingClientRect().top>=prior.getBoundingClientRect().bottom;}),'timed recovery stays on its own conditional row');
    assert(await panel(p).evaluate(d=>{const boxes=[...d.querySelectorAll('.wod-field input')].map(n=>n.getBoundingClientRect());return boxes.every(b=>Math.abs(b.right-boxes[0].right)<.5); }),'numeric values keep the established right alignment');
    await recoveryField.fill('-1');await btn(panel(p),'完成').tap();
    await assertError(p,'循环间休息应为 0–3600 的整数');await assertFieldError(p,recoveryField);
    await recoverySelect.selectOption('manual');await assertError(p,'');assert.equal(await recoveryField.isVisible(),false);
    await recoverySelect.selectOption('fixed');await btn(panel(p),'完成').tap();
    await assertError(p,'循环间休息应为 0–3600 的整数');
    await cyclesField.fill('1');await assertError(p,'');assert.equal(await recoveryField.isVisible(),false);
    await btn(panel(p),'取消').tap();
    await settings().tap();
    assert.equal(await panel(p).getByLabel('Stage 间休息',{exact:true}).inputValue(),'60');
    assert.equal(await panel(p).getByLabel('循环次数',{exact:true}).inputValue(),'manual');
    await panel(p).getByLabel('循环次数',{exact:true}).selectOption('fixed');
    await panel(p).getByLabel('次数',{exact:true}).fill('2');
    await btn(panel(p),'完成').tap();
    assert.deepEqual(await panel(p).locator('.wod-config-value').allTextContents(),['60s','2 次','手动继续']);
    assert.equal(await panel(p).locator('.wod-identity .wod-meta').innerText(),'每次循环 12 个动作 · 11:25');
    await settings().tap();
    await panel(p).getByLabel('循环间恢复',{exact:true}).selectOption('fixed');
    await panel(p).getByLabel('循环间休息',{exact:true}).fill('75');
    await btn(panel(p),'完成').tap();
    assert.deepEqual(await panel(p).locator('.wod-config-value').allTextContents(),['60s','2 次','75s']);
    assert.equal(await panel(p).locator('.wod-identity .wod-meta').innerText(),'每次循环 12 个动作 · 11:25 · 全程 24:05');
    assert.match(await stage(p).last().locator('.wod-stage-toggle').innerText(),/ON 30s \/ OFF 15s · 4 个动作/);
    const originalStageIds=await stage(p).evaluateAll(rs=>rs.map(r=>r.dataset.stageId));
    const checkStageFooter=async()=>assert(await panel(p).evaluate(d=>{
      const footer=d.querySelector('.wod-stage-footer'),[add,tool]=footer.children;
      const a=add.getBoundingClientRect(),b=tool.getBoundingClientRect(),gear=d.querySelector('.wod-identity .secondary-tool').getBoundingClientRect();
      return b.width===44&&b.height===44&&a.height>=44&&a.width>b.width&&b.left>a.right&&
        Math.abs((b.left+b.width/2)-(gear.left+gear.width/2))<.1&&getComputedStyle(footer).backgroundColor==='rgba(0, 0, 0, 0)'&&
        getComputedStyle(add).backgroundColor!==getComputedStyle(tool).backgroundColor;
    }),'separate Stage Add and sort/done controls share the gear rail');
    await checkStageFooter();await shot(p,'wod-stage-footer');
    await panel(p).getByRole('button',{name:'排序 Stage',exact:true}).tap();
    await checkStageFooter();await shot(p,'wod-stage-footer-active');
    handles=panel(p).locator('.gym-sort-grip');
    assert.equal(await handles.count(),3);
    await dragHandles(handles.nth(1),handles.first());
    assert.deepEqual(await stage(p).evaluateAll(rs=>rs.map(r=>r.dataset.stageId)),[originalStageIds[1],originalStageIds[0],originalStageIds[2]]);
    await panel(p).getByRole('button',{name:'完成排序',exact:true}).tap();
    assert.equal(await handles.count(),0);
    assert.equal(await catalogRevision(p),beforeReorder);
    await panel(p).locator('#wod-save').tap();await saved(p);
    const wodId=await wodRows(p).filter({hasText:wodName}).getAttribute('data-wod-id');
    assert.ok(wodId);
    assert.equal(await p.locator('.wod-card').filter({hasText:wodName}).locator('.wod-card-open .wod-meta').innerText(),'每次循环 3 个 Stage · 12 个动作 · 11:25');
    assert(await p.locator('.wod-card').filter({hasText:wodName}).locator('.wod-card-open .wod-meta').evaluate(n=>n.scrollWidth<=n.clientWidth&&n.getBoundingClientRect().height>0),'card subtitle fits its full readable text');
    assert.deepEqual(await counts(p),['18','1']);
    assert.equal(await p.locator('#hiit-wod-rows > .wod-card:first-child').count(),1,'the WOD list starts directly with a card');
    assert.equal(await p.locator('.wod-card').filter({hasText:wodName}).locator('.wod-card-foot .wod-meta').first().innerText(),'循环 2 次');
    assert.equal(await p.locator('.wod-card').filter({hasText:wodName}).locator('.wod-card-foot .wod-meta').last().innerText(),'全程 24:05');
    const icons=ids=>ids.map(id=>'/'+id+'.svg');
    assert.deepEqual(await assertPreview(p,wodName,[icons(strengthIds),icons(engineIds),icons(ballIds)]),[1,1,1],'four illustrations fit a single row at 440px');
    assert.equal(await p.locator('.wod-card-name').first().evaluate(n=>parseFloat(getComputedStyle(n).fontSize)),20);
    // Copy creates a draft with independent IDs, and a smaller single-stage
    // variant can be saved, canceled deletion, and then explicitly deleted.
    const menu=q=>q.locator('#hiit-wod-rows [data-wod-menu="'+wodId+'"]');
    await menu(p).tap();await btn(panel(p),'复制 WOD').tap();await assertEditorHeader(p,'新建 WOD');
    await panel(p).locator('#hiit-wod-name').fill('短程耐力练习');
    await settings().tap();
    assert.equal(await panel(p).getByLabel('次数',{exact:true}).inputValue(),'2');
    assert.equal(await panel(p).getByLabel('循环间休息',{exact:true}).inputValue(),'75');
    await panel(p).getByLabel('循环次数',{exact:true}).selectOption('manual');await btn(panel(p),'完成').tap();
    assert.deepEqual(await panel(p).locator('.wod-config-value').allTextContents(),['60s','不预设','75s']);
    for(let i=2;i>0;i--){
      await stage(p).nth(i).locator('.wod-stage-toggle').tap();
      await stage(p).nth(i).locator('.wod-stage-setup').tap();
      await btn(panel(p),'移除 Stage').tap();
      await btn(panel(p),'移除 Stage').tap();
    }
    await panel(p).locator('#wod-save').tap();await saved(p);
    const cloneId=await wodRows(p).filter({hasText:'短程耐力练习'}).getAttribute('data-wod-id');
    assert.notEqual(cloneId,wodId);
    assert.equal(await p.locator('.wod-card').filter({hasText:'短程耐力练习'}).locator('.wod-card-foot .wod-meta').first().innerText(),'循环至手动结束');
    assert.deepEqual(await p.locator('.wod-card').filter({hasText:'短程耐力练习'}).locator('.wod-card-foot .wod-meta').allTextContents(),['循环至手动结束']);
    assert.equal(await p.locator('.wod-card').filter({hasText:'短程耐力练习'}).locator('.wod-card-open .wod-meta').innerText(),'每次循环 1 个 Stage · 4 个动作 · 2:40');
    assert.equal(await wodRows(p).count(),2);
    assert.deepEqual(await counts(p),['18','2']);
    await shot(p,'wods-list');
    await menu(p).tap();await btn(panel(p),'编辑 WOD').tap();await assertEditorHeader(p,'编辑 WOD');
    assert.equal(await panel(p).locator('#hiit-wod-name').inputValue(),wodName);
    assert.deepEqual(await rowIds(p),strengthIds,'original plan is independent of copied draft');
    await shot(p,'wods-editor');
    await stage(p).nth(1).locator('.wod-stage-toggle').tap();
    assert.deepEqual(await rowIds(p),engineIds);
    await shot(p,'wods-expanded');
    const beforeRemoveDraft=await catalogRevision(p);
    await manage().tap();await erases().first().tap();
    assert.deepEqual(await rowIds(p),engineIds.slice(1));
    await btn(panel(p),'取消').tap();await btn(panel(p),'放弃修改').tap();await saved(p);
    assert.equal(await catalogRevision(p),beforeRemoveDraft,'discarding management changes leaves the saved WOD unchanged');
    const cloneMenu=p.locator('#hiit-wod-rows [data-wod-menu="'+cloneId+'"]');
    await cloneMenu.tap();await btn(panel(p),'删除 WOD').tap();
    await btn(panel(p),'取消').tap();
    if(await panel(p).isVisible())await btn(panel(p),'关闭').tap();
    await saved(p);
    assert.equal(await wodRows(p).count(),2);
    await cloneMenu.tap();await btn(panel(p),'删除 WOD').tap();await btn(panel(p),'删除 WOD').tap();await saved(p);
    assert.equal(await wodRows(p).count(),1);
    assert.deepEqual(await counts(p),['18','1']);
    await exercisesTab.tap();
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
    assert.deepEqual(await counts(p),['17','1']);

    await p.close();
    await disconnect(context);
    p=await open(context);
    await nav(p);
    assert.equal(await rowId(p,renamed),createdId);
    assert.equal(await rowId(p,renamedPreset),stableIds['划船机']);
    assert.equal(await row(p,'药球投掷').count(),0);
    await assertArtwork(p,renamed,'/hiit-ski-erg.svg');
    assert.equal(await imageWidth(row(p,renamedPreset).locator('img')),192);
    await btn(p.getByRole('group',{name:'HIIT 内容'}),'WOD').tap();
    assert.equal(await wodRows(p).filter({hasText:wodName}).getAttribute('data-wod-id'),wodId);
    await openWod(p);await assertEditorHeader(p,'编辑 WOD');
    assert.deepEqual(await rowIds(p),strengthIds);
    await stage(p).last().locator('.wod-stage-toggle').tap();
    assert.deepEqual(await rowIds(p),ballIds);
    await panel(p).locator('.wod-picked-exercise').getByText('已删除',{exact:true}).first().waitFor();
    await btn(panel(p),'取消').tap();await saved(p);
    await connect(context);
    const exported=await exportBackup(p);
    const {hiit_exercises:exercises,hiit_exercise_preset_revision:presetRevision,hiit_wods:wods,...unchanged}=exported.snapshot.data;
    assert.equal(wods.length,1);
    const w=wods[0];
    assert.equal(w.id,wodId);
    assert.equal(w.name,wodName);
    assert.deepEqual([w.stage_rest_s,w.cycles,w.cycle_rest_s],[60,2,75]);
    assert(!Object.hasOwn(w,'work_s')&&!Object.hasOwn(w,'rest_s'));
    assert.deepEqual(w.stages.map(s=>[s.on_s,s.off_s,s.exercises.map(e=>e.exercise_id)]),
      [[40,0,strengthIds],[45,20,engineIds],[30,15,ballIds]]);
    assert.equal(w.stages[2].exercises[0].name,'药球投掷','deletion preserves the reference and readable snapshot');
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
      await openBackup(q);await pick(q,exported.bytes);
      await panel(q).getByText(/1 套 WOD/).waitFor();
      await btn(panel(q),'确认导入').tap();await saved(q);
      await nav(q);
      assert.deepEqual(await counts(q),['17','1'],'restoring a backup refreshes both library totals');
      assert.equal(await rowId(q,renamed),createdId);
      assert.equal(await rowId(q,renamedPreset),stableIds['划船机']);
      assert.equal(await row(q,'药球投掷').count(),0);
      await assertArtwork(q,renamed,'/hiit-ski-erg.svg');
      assert.equal(await imageWidth(row(q,renamedPreset).locator('img')),192);
      await btn(q.getByRole('group',{name:'HIIT 内容'}),'WOD').tap();
      assert.equal(await wodRows(q).filter({hasText:wodName}).getAttribute('data-wod-id'),wodId);
      await openWod(q);
      assert.deepEqual(await rowIds(q),strengthIds);
      await stage(q).last().locator('.wod-stage-toggle').tap();
      await panel(q).locator('.wod-picked-exercise').getByText('已删除',{exact:true}).first().waitFor();
      await btn(panel(q),'取消').tap();await saved(q);
      const roundtrip=await exportBackup(q);
      const before=unzipSync(exported.bytes),after=unzipSync(roundtrip.bytes);
      const substantive=files=>Object.keys(files).filter(k=>k.startsWith('data/')||k.startsWith('media/')||k.startsWith('moments/')).sort();
      assert.deepEqual(substantive(after),substantive(before));
      for(const name of substantive(before))assert.deepEqual(after[name],before[name],name);
      // An actual concurrent write is not a validation issue. Editing the
      // still-open stale draft must never dismiss that operational warning.
      await btn(q,'HIIT').tap();await q.locator('#hiit-wod-rows:visible').waitFor();await openWod(q);
      const peer=await open(fresh);
      const conflictName='另一窗口已修改';
      try {
        await peer.bringToFront();await nav(peer);await btn(peer.getByRole('group',{name:'HIIT 内容'}),'WOD').tap();await openWod(peer);
        await panel(peer).locator('#hiit-wod-name').fill(conflictName);await panel(peer).locator('#wod-save').tap();await saved(peer);
        const currentRevision=await catalogRevision(peer);
        await q.bringToFront();await panel(q).locator('#hiit-wod-name').fill('旧草稿');await panel(q).locator('#wod-save').tap();
        await validationAlert(q).filter({hasText:/资料已在其他窗口更新/}).waitFor();
        const conflict=await validationAlert(q).textContent();
        await panel(q).locator('#hiit-wod-name').fill('旧草稿再编辑');await assertError(q,conflict);
        await btn(panel(q),'取消').tap();await btn(panel(q),'放弃修改').tap();await saved(q);
        assert.equal(await catalogRevision(peer),currentRevision);
      } finally { await peer.close(); }
      // Synthetic prerequisite only: seed an otherwise valid existing Stage
      // with 98 explicit instances, then exercise the real chooser and draft.
      await q.evaluate(id=>new Promise((resolve,reject)=>{
        const req=indexedDB.open('repfolio',2);req.onerror=()=>reject(req.error);
        req.onsuccess=()=>{
          const db=req.result,tx=db.transaction('state','readwrite'),store=tx.objectStore('state'),item=store.get('current');
          item.onsuccess=()=>{
            const record=item.result,wod=record.data.hiit_wods.find(w=>w.id===id),stage=wod.stages[0];
            stage.exercises=Array.from({length:98},(_,i)=>({...stage.exercises[0],id:'capacity-instance-'+i}));
            // More than three Stages and more than four exercises must not
            // truncate the list. Include repeated rows and personal photos.
            const choices=record.data.hiit_exercises.filter(e=>e.image||e.id==='hiit-ski-erg'||e.id==='hiit-bike');
            for(const [i,count] of [1,5,8,99].entries()){
              const seq=Array.from({length:count},(_,j)=>{
                const e=choices[j%choices.length];
                return {id:'preview-'+i+'-'+j,exercise_id:e.id,name:e.name};
              });
              wod.stages.push({id:'preview-stage-'+i,on_s:3600,off_s:3600,exercises:seq});
            }
            record.revision++;store.put(record,'current');
          };
          tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>{db.close();reject(tx.error);};
        };
      }),wodId);
      await q.reload();await nav(q);await btn(q.getByRole('group',{name:'HIIT 内容'}),'WOD').tap();
      const choices=exercises.filter(e=>e.image||e.id==='hiit-ski-erg'||e.id==='hiit-bike');
      const expectedPreview=[Array(98).fill(icons(strengthIds)[0]),icons(engineIds),Array(4).fill('/icon-hiit.svg'),
        ...[1,5,8,99].map(n=>Array.from({length:n},(_,i)=>choices[i%choices.length].image?'photo':'/'+choices[i%choices.length].id+'.svg'))];
      const lines=await assertPreview(q,conflictName,expectedPreview);
      assert(lines[0]>1&&lines[3]===1&&lines[5]>1&&lines[6]>1);
      const personal=cardPreview(q,conflictName).locator('img[src^="blob:"]').first();
      await personal.scrollIntoViewIfNeeded();assert.equal(await imageWidth(personal),192);
      const lastArt=cardPreview(q,conflictName).locator('img').last();
      await lastArt.scrollIntoViewIfNeeded();assert.ok(await imageWidth(lastArt)>0,'the last of 99 illustrations loads when scrolled into view');
      await q.setViewportSize({width:320,height:750});
      const narrowLines=await assertPreview(q,conflictName,expectedPreview);
      assert(narrowLines[6]>lines[6],'the narrow layout wraps rather than shrinking or clipping illustrations');
      await q.setViewportSize(view.viewport);
      await openWod(q,conflictName);
      const capacityRevision=await catalogRevision(q);
      assert.equal((await rowIds(q)).length,98);
      await panel(q).locator('.wod-add-exercise').tap();
      const pickA=panel(q).locator('.wod-pick-option[data-exercise-id="'+stableIds['滑雪机']+'"]');
      const pickB=panel(q).locator('.wod-pick-option[data-exercise-id="'+stableIds['单车']+'"]');
      await pickA.tap();await pickB.tap();await btn(panel(q),'完成').tap();
      await assertError(q,'每个 Stage 最多可添加 99 个动作');
      const filter=panel(q).getByRole('searchbox');await filter.fill('滑雪');
      await assertError(q,'每个 Stage 最多可添加 99 个动作');await filter.fill('');
      assert.equal(await pickB.locator('.wod-check').textContent(),'2');
      await pickA.tap();await assertError(q,'');
      assert.equal(await pickB.locator('.wod-check').textContent(),'1','removing the earlier choice updates the visible order');
      await btn(panel(q),'完成').tap();
      assert.equal((await rowIds(q)).length,99);
      assert.equal((await rowIds(q)).at(-1),stableIds['单车']);
      assert.equal(await panel(q).locator('.wod-add-exercise').isDisabled(),true);
      await btn(panel(q),'取消').tap();await btn(panel(q),'放弃修改').tap();await saved(q);
      assert.equal(await catalogRevision(q),capacityRevision,'capacity correction and discard do not change stored WOD');
      // The owner retired the experimental WOD format only. A stale local
      // installation must fail closed with a specific message, leaving all
      // unrelated records and media untouched and offering no global reset.
      const inspectLegacy=write=>q.evaluate(({write,photo})=>new Promise((resolve,reject)=>{
        const req=indexedDB.open('repfolio',2);
        req.onerror=()=>reject(req.error);
        req.onsuccess=()=>{
          const db=req.result,tx=db.transaction(['state','media'],write?'readwrite':'readonly');
          const records=tx.objectStore('state'),entry=records.get('current'),img=tx.objectStore('media').get(photo);
          let record;
          entry.onsuccess=()=>{
            record=entry.result;
            if(write){
              for(const wod of record.data.hiit_wods){
                wod.work_s=40;wod.rest_s=20;
                wod.stages=wod.stages.map(({on_s,off_s,...s})=>({...s,repeats:1,work_s:on_s,rest_s:off_s}));
              }
              records.put(record,'current');
            }
          };
          tx.oncomplete=()=>{db.close();resolve({record,photoBytes:img.result.bytes.byteLength});};
          tx.onabort=()=>{db.close();reject(tx.error);};
        };
      }),{write,photo});
      const legacy=await inspectLegacy(true);
      await q.reload();
      await q.getByText(/旧版 WOD 格式已停用/).waitFor();
      assert.equal(await q.getByRole('button',{name:'抹掉旧版资料',exact:true}).count(),0);
      assert.deepEqual(await inspectLegacy(false),legacy);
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
