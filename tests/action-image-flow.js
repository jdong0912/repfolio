import assert from 'node:assert/strict';
import { testDevice } from './test-device.js';

export async function actionImageFlow({ browser, options, open, openBackup, exportBackup, pick, saved }) {
  const context = await testDevice(browser, options);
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
      await upload(form);
      await tap(form, '保存');
      await saved(p);
      await openRow(p, name);
      await panel(p).locator('.action-photo-display img[src^="blob:"]').waitFor();
      await close(p);
      assert.equal((await exportBackup(p)).snapshot.data.actions.find(a => a.name === name).type, type);
    }

    await openCreate(p, '器械');
    await input(panel(p), '器械名称').fill('测试推胸机');
    await input(panel(p), '主力部位').selectOption('chest');
    await upload(panel(p), 'equipmentPhoto', 'dist/icon-512.png');
    await upload(panel(p));
    await tap(panel(p), '保存');
    await saved(p);
    await openRow(p, '测试推胸机');
    const equipmentPhoto = panel(p).locator('.equipment-hero:not(.action-photo-display) img');
    await equipmentPhoto.waitFor();
    const defaultPhoto = use(p, '主练').locator('.action-photo-display img');
    assert.notEqual(await equipmentPhoto.getAttribute('src'), await defaultPhoto.getAttribute('src'));
    await tap(panel(p), '＋ 添加用法');
    let editor = panel(p).locator('.inline-equipment-editor');
    await input(editor, '用法名称').fill('测试对握');
    await upload(editor);
    await saveInline(panel(p));
    await use(p, '测试对握').locator('.action-photo-display img').waitFor();

    await tap(use(p, '测试对握'), '编辑用法');
    editor = use(p, '测试对握').locator('form');
    await tap(editor, '移除图片');
    await tap(editor, '取消');
    await use(p, '测试对握').locator('.action-photo-display img').waitFor();
    await tap(use(p, '测试对握'), '编辑用法');
    editor = use(p, '测试对握').locator('form');
    await editor.locator('input[name=actionPhoto]').setInputFiles({
      name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('invalid png'),
    });
    await panel(p).getByRole('alert').filter({ hasText: '请选择 JPEG、PNG 或 WebP 图片' }).waitFor();
    await tap(editor, '移除图片');
    await saveInline(use(p, '测试对握'));
    assert.equal(await use(p, '测试对握').locator('.action-photo-display img').count(), 0);
    await close(p);

    await openCreate(p, '绳索');
    const stationName = '测试品牌 Cable Station';
    assert.equal(await input(panel(p), '器械名称').inputValue(), 'Cable Station');
    await input(panel(p), '品牌').fill('测试品牌');
    await tap(panel(p), '保存');
    await saved(p);
    await openRow(p, 'Generic Cable Station');
    assert.equal(await panel(p).getByRole('button', { name: '编辑器械', exact: true }).count(), 0);
    assert.equal(await panel(p).getByRole('button', { name: '删除器械', exact: true }).count(), 0);
    await tap(panel(p), '添加动作');
    editor = panel(p).locator('.inline-equipment-editor');
    await input(editor, '用法名称').fill('测试共享绳索动作');
    await input(editor, '主力部位').selectOption('back');
    await upload(editor);
    await saveInline(panel(p), '加入目录');
    await close(p);
    await openRow(p, stationName);
    await use(p, '测试共享绳索动作').locator('.action-photo-display img').waitFor();
    await tap(use(p, '测试共享绳索动作'), '编辑动作');
    editor = use(p, '测试共享绳索动作').locator('form');
    await input(editor, '动作备注').fill('测试共享备注');
    await saveInline(use(p, '测试共享绳索动作'));
    await close(p);
    await openRow(p, 'Generic Cable Station');
    await use(p, '测试共享绳索动作').getByText('测试共享备注', { exact: true }).waitFor();
    await close(p);

    const { bytes, snapshot } = await exportBackup(p);
    const machine = snapshot.data.equipment.find(e => e.name === '测试推胸机');
    const defaultAction = snapshot.data.actions.find(a => a.id === machine.default_action_id);
    assert.notEqual(machine.image, defaultAction.image);
    assert.equal(snapshot.data.actions.find(a => a.variant === '测试对握').image, null);
    assert.equal(snapshot.data.cable_metadata.length, 1);
    assert.equal(snapshot.data.cable_metadata[0].notes, '测试共享备注');
    assert.equal(snapshot.media.size, 7, 'canceled and removed photos must not become orphan media');
    const fresh = await testDevice(browser, options);
    try {
      const restored = await open(fresh);
      await openBackup(restored);
      await pick(restored, bytes);
      await tap(panel(restored), '确认导入');
      await saved(restored);
      if (await restored.locator('#open-library').isVisible()) await tap(restored, '动作库');
      await openRow(restored, stationName);
      await use(restored, '测试共享绳索动作').locator('.action-photo-display img').waitFor();
      await use(restored, '测试共享绳索动作').getByText('测试共享备注', { exact: true }).waitFor();
      await close(restored);
      assert.deepEqual((await exportBackup(restored)).snapshot.data, snapshot.data);
    } finally {
      await fresh.close();
    }
  } finally {
    await context.close();
  }
}
