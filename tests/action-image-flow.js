import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pack } from '../app/archive.js';
import { createWorkout, createWorkoutSet, workoutAction } from '../app/workout-model.js';
import { query } from '../app/query.js';
import { selectWorkoutDate } from './workout-calendar-flow.js';
import { testDevice } from './test-device.js';

export async function actionImageFlow({ browser, options, open, openBackup, exportBackup, pick, saved }) {
  for (const width of [320, 390]) {
    const view = { ...options, viewport:{width,height:844} };
    const context = await testDevice(browser, view);
    const panel = p => p.locator('dialog[open]').last();
    const tap = (target, name) => target.getByRole('button', { name, exact: true }).last().tap();
    const input = (target, name) => target.getByLabel(name, { exact: true }).filter({ visible: true });
    const openRow = (p, name) => p.locator('#rows .row').filter({ hasText: name }).tap();
    const openCreate = async (p, label) => {
      await tap(p, '新建');
      await panel(p).locator('.create-type').filter({ hasText: new RegExp('^' + label + '$') }).tap();
    };
    const upload = async (target, name = 'actionPhoto', path = 'dist/icon-192.png') => {
      const picker = target.locator('input[name="' + name + '"]:enabled');
      await picker.setInputFiles(path);
      await picker.locator('xpath=ancestor::div[contains(@class,"equipment-photo-panel")]').locator('img').waitFor();
    };
    const chooseArtwork = async (p,key) => {
      await panel(p).locator('[data-illustration-picker]').tap();
      await panel(p).locator('[data-illustration-key="'+key+'"]').tap();
    };
    const expectArtwork = async (target,key) => {
      const pic=target.locator('img.catalog-illustration').first();
      await pic.waitFor();
      assert.equal(await pic.getAttribute('src'), '/hiit-'+key+'.svg');
      assert(await pic.evaluate(async img=>{await img.decode();return img.naturalWidth>0;}));
    };
    const use = (p, label) => panel(p).locator('.equipment-use').filter({ has: p.getByRole('heading', { name: new RegExp(label) }) });
    const saveInline = async (target, name = '保存') => {
      await tap(target, name);
      await target.locator('.inline-equipment-editor').waitFor({ state: 'hidden' });
    };
    const close = async p => {
      await tap(panel(p), '关闭');
      await saved(p);
    };
    try {
      const p = await open(context);
      for (const [label, name, type] of [
        ['哑铃', '测试哑铃卧推', 'dumbbell'], ['杠铃', '测试杠铃卧推', 'barbell'],
        ['史密斯', '测试史密斯卧推', 'smith'], ['其他', '测试其他卧推', 'other'],
      ]) {
        await openCreate(p, label);
        const form = panel(p);
        await input(form, '动作名称').fill(name);
        await input(form, '主力部位').selectOption('chest');
        await chooseArtwork(p,'rower');
        await upload(form);
        await tap(form, '保存');
        await saved(p);
        await openRow(p, name);
        await panel(p).locator('.action-photo-display img[src^="blob:"]').waitFor();
        await close(p);
        const entry=(await exportBackup(p)).snapshot.data.actions.find(a => a.name === name);
        assert.equal(entry.type,type);
        assert.equal(entry.illustration_key,'rower');
        assert.match(entry.image,/^media\//);
      }

      const files = (target) => target.locator('input[type=file]:enabled').count();
      const imageWidth = (i) => i.evaluate(async n=>{await n.decode();return n.naturalWidth});
      const noUseArtwork = async (target) => {
        assert.equal(await target.locator('input[name=actionPhoto], [data-illustration-picker], .equipment-use img, .picker-action-photo').count(),0);
      };
      await openCreate(p, '器械');
      await input(panel(p), '器械名称').fill('测试推胸机');
      await input(panel(p), '主力部位').selectOption('chest');
      assert.equal(await files(panel(p)),1);
      await noUseArtwork(panel(p));
      await upload(panel(p), 'equipmentPhoto', 'dist/icon-512.png');
      await tap(panel(p), '保存');
      await saved(p);
      await openRow(p, '测试推胸机');
      const equipmentPhoto = panel(p).locator('.equipment-hero img');
      assert.equal(await imageWidth(equipmentPhoto),512);
      await noUseArtwork(panel(p));
      await tap(panel(p), '＋ 添加用法');
      let editor = panel(p).locator('.inline-equipment-editor');
      assert.equal(await files(editor),0);
      await input(editor,'用法名称').fill('测试对握');
      await saveInline(panel(p));
      await tap(use(p,'测试对握'),'编辑用法');
      editor = use(p,'测试对握').locator('form');
      assert.equal(await files(editor),0);
      await input(editor,'动作备注').fill('固定器械备注');
      await saveInline(use(p,'测试对握'));
      await tap(use(p,'测试对握'),'查看测试对握的历史与备注');
      assert.equal(await imageWidth(panel(p).locator('.history-identity img')),512);
      await tap(panel(p),'返回');
      await close(p);

      await openCreate(p,'绳索');
      const stationName = '测试品牌 Cable Station';
      assert.equal(await input(panel(p),'器械名称').inputValue(),'Cable Station');
      assert.equal(await files(panel(p)),1);
      await noUseArtwork(panel(p));
      await input(panel(p),'品牌').fill('测试品牌');
      await tap(panel(p),'保存'); await saved(p);
      await openRow(p,'Generic Cable Station');
      assert.equal(await panel(p).getByRole('button',{name:'编辑器械',exact:true}).count(),0);
      await tap(panel(p),'添加动作');
      editor=panel(p).locator('.inline-equipment-editor');
      assert.equal(await files(editor),0);
      await input(editor,'用法名称').fill('测试共享绳索动作');
      await input(editor,'主力部位').selectOption('back');
      await saveInline(panel(p),'加入目录');
      await close(p);
      await openRow(p,stationName);
      await noUseArtwork(panel(p));
      await tap(use(p,'测试共享绳索动作'),'编辑动作');
      editor=use(p,'测试共享绳索动作').locator('form');
      assert.equal(await files(editor),0);
      await input(editor,'通用备注').fill('测试共享备注');
      await saveInline(use(p,'测试共享绳索动作'));
      await close(p);

      // Standalone photo inputs remain usable when editing, including validation.
      await openRow(p,'测试哑铃卧推');
      await tap(panel(p),'编辑动作');
      const freeEditor=panel(p);
      await freeEditor.locator('input[name=actionPhoto]').setInputFiles({
        name:'bad.png', mimeType:'image/png', buffer:Buffer.from('invalid png'),
      });
      await freeEditor.getByRole('alert').filter({hasText:'请选择 JPEG、PNG 或 WebP 图片'}).waitFor();
      await upload(freeEditor,'actionPhoto','dist/icon-512.png');
      await tap(freeEditor,'保存'); await saved(p);
      await openRow(p,'测试哑铃卧推');
      assert.equal(await imageWidth(panel(p).locator('.action-photo-display img')),512);
      await close(p);

      // Photo-over-binding priority, canceled draft and clearing the override.
      await openRow(p,'测试哑铃卧推');await tap(panel(p),'编辑动作');
      await chooseArtwork(p,'ski-erg');await tap(panel(p),'移除图片');
      await tap(panel(p),'取消');
      await panel(p).locator('.action-photo-display img').waitFor();
      assert.equal(await imageWidth(panel(p).locator('.action-photo-display img')),512);
      await tap(panel(p),'编辑动作');
      await chooseArtwork(p,'ski-erg');
      await tap(panel(p),'保存');await saved(p);
      await openRow(p,'测试哑铃卧推');
      assert.equal(await imageWidth(panel(p).locator('.action-photo-display img')),512);
      await tap(panel(p),'编辑动作');
      await tap(panel(p),'移除图片');await tap(panel(p),'保存');await saved(p);
      const libRow=p.locator('#rows .row').filter({hasText:'测试哑铃卧推'});
      await expectArtwork(libRow,'ski-erg');
      await openRow(p,'测试哑铃卧推');await expectArtwork(panel(p).locator('.action-photo-display'),'ski-erg');
      if(process.env.REPFOLIO_USE_IMAGE_SHOTS){
        await p.screenshot({path:process.env.REPFOLIO_USE_IMAGE_SHOTS+'/bound-detail-'+browser.browserType().name()+'-'+width+'.png'});
      }
      await tap(panel(p),'编辑动作');
      await panel(p).locator('[data-illustration-picker]').tap();
      await panel(p).locator('[data-illustration-reset]').tap();
      await tap(panel(p),'保存');await saved(p);
      assert.match(await libRow.locator('.thumb img').getAttribute('src'),/icon-dumbbell\.svg$/);
      await openRow(p,'测试哑铃卧推');await tap(panel(p),'编辑动作');
      await chooseArtwork(p,'ski-erg');await tap(panel(p),'保存');await saved(p);
      await expectArtwork(libRow,'ski-erg');

      const {snapshot}=await exportBackup(p);
      const illustrated=snapshot.data.actions.find(a=>a.name==='测试哑铃卧推');
      assert.equal(illustrated.illustration_key,'ski-erg');
      assert.equal(illustrated.image??null,null);
      assert(![...snapshot.media.keys()].some(path=>path.endsWith('.svg')));
      const machine=snapshot.data.equipment.find(e=>e.name==='测试推胸机');
      const action=snapshot.data.actions.find(a=>a.variant==='测试对握');
      const code=snapshot.data.cable_definitions.find(d=>d.name==='测试共享绳索动作').id;
      const station=snapshot.data.equipment.find(e=>e.brand==='测试品牌');
      assert.equal(Object.hasOwn(snapshot.data.actions.find(a=>a.id===machine.default_action_id),'image'),false);
      assert.equal(Object.hasOwn(action,'image'),false);
      assert.equal(snapshot.data.cable_metadata[0].image,null);
      assert.ok(machine.image);

      // Create a pre-change-shaped archive. The old image is restored losslessly,
      // but the recognizable use-image snapshot renders as equipment or fallback.
      const path='media/legacy-action-image.png';
      const bytes=await readFile('dist/icon-192.png');
      snapshot.media.set(path,new Blob([bytes],{type:'image/png'}));
      action.image=path;
      snapshot.data.cable_metadata[0].image=path;
      const catalog=query(snapshot.data);
      const legacy=[machine,station].map(eq=>{
        const row=catalog.find(r=>r.equipment?.id===eq.id);
        const use=row.actions.find(a=>a.id===action.id || a.cable_definition_id===code);
        const entry=workoutAction(row,use);
        entry.image=path;
        entry.sets.push({...createWorkoutSet(entry),weight:50,reps:8,done:true});
        return entry;
      });
      const previous={...createWorkout(new Date('2026-12-01T12:00:00Z')),date:'2026-12-01',name:'合成旧版训练',actions:legacy};
      snapshot.data.workouts=[previous];
      const imported=Buffer.from(await (await pack(snapshot)).arrayBuffer());
      const fresh=await testDevice(browser,view);
      try {
        const restored=await open(fresh);
        await openBackup(restored); await pick(restored,imported);
        await tap(panel(restored),'确认导入'); await saved(restored);
        if(await restored.locator('#open-library').isVisible()) await tap(restored.locator('nav'),'动作');
        await openRow(restored,stationName);
        await noUseArtwork(panel(restored));
        await tap(use(restored,'测试共享绳索动作'),'编辑动作');
        const legacyEditor=use(restored,'测试共享绳索动作').locator('form');
        assert.equal(await files(legacyEditor),0);
        await tap(legacyEditor,'清空通用备注');
        if(process.env.REPFOLIO_USE_IMAGE_SHOTS) {
          await legacyEditor.scrollIntoViewIfNeeded();
          await restored.locator('#message:empty').waitFor({state:'attached'});
          await restored.screenshot({path:process.env.REPFOLIO_USE_IMAGE_SHOTS+'/cable-edit-'+browser.browserType().name()+'-'+width+'.png'});
        }
        await saveInline(use(restored,'测试共享绳索动作'));
        await close(restored);
        await tap(restored,'训练');
        await selectWorkoutDate(restored,previous.date);
        await restored.locator('.workout-record').filter({hasText:previous.name}).tap();
        const headers=restored.locator('.workout-action-header');
        assert.equal(await imageWidth(headers.nth(0).locator('.thumb img')),512);
        assert.match(await headers.nth(1).locator('.thumb img').getAttribute('src'),/icon-cable\.svg$/);
        await tap(restored,'添加动作');
        await input(panel(restored),'搜索品牌、器械或动作').fill('测试共享绳索动作');
        await panel(restored).locator('[data-picker-group="machine:'+station.id+'"]').tap();
        await noUseArtwork(panel(restored));
        await tap(panel(restored),'取消');
        await tap(restored,'返回训练记录');
        const final=(await exportBackup(restored)).snapshot;
        assert.equal(final.data.actions.find(a=>a.id===action.id).image,path);
        assert.equal(final.data.cable_metadata[0].notes,'');
        assert.equal(final.data.cable_metadata[0].image,path);
        assert.deepEqual(final.data.workouts,snapshot.data.workouts);
        assert.deepEqual(Buffer.from(await final.media.get(path).arrayBuffer()),bytes);
        assert.equal(final.data.actions.find(a=>a.id===illustrated.id).illustration_key,'ski-erg');

        // A restored standalone illustration reaches a real workout picker
        // and the recorded entry; new snapshots keep the selected historic key.
        await tap(restored,'训练');await tap(restored,'新建训练');await tap(restored,'自由力量训练');
        await tap(restored,'添加动作');
        await input(panel(restored),'搜索品牌、器械或动作').fill('测试哑铃卧推');
        const pickRow=panel(restored).locator('[data-action-ids="'+illustrated.id+'"]');
        await expectArtwork(pickRow,'ski-erg');
        await pickRow.tap();await tap(panel(restored),'添加 1 个动作');
        await expectArtwork(restored.locator('.workout-action-header'),'ski-erg');
        await tap(restored,'返回训练记录');
        const archive=(await exportBackup(restored)).snapshot;
        const movement=archive.data.workouts.flatMap(w=>w.actions).find(a=>a.action_id===illustrated.id);
        assert.equal(movement.illustration_key,'ski-erg');
        assert.equal(movement.image??null,null);
      } finally { await fresh.close(); }
    } finally {
      await context.close();
    }
  }
  console.log('use image scope: actual machine, cable, standalone create/edit and unchanged archived photos at 320/390');
}
