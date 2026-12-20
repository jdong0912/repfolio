import { pack, unpack } from './archive.js';
import { el, field, button, hint, sheet, confirmChange } from './ui.js';
import { check } from './model.js';

export function backups({ current, replace }) {
  const p = sheet('备份与恢复', '关闭');
  const state = current();
  const status = el('p', 'hint');
  const data = state.data;
  const ready = el('div', '');
  const picker = el('input');
  picker.type = 'file';
  picker.accept = '.zip,application/zip,application/x-zip-compressed';
  const summary = ({ data, media }) =>
    data.equipment.length +
    ' 台器械 · ' +
    data.actions.length +
    ' 个动作 · ' +
    data.gyms.length +
    ' 家健身房 · ' +
    media.size +
    ' 张图片';
  let url;
  const generate = button(
    '生成完整备份',
    () =>
      p.run(async () => {
        status.textContent = '正在检查并打包…';
        try {
          const file = await pack(state);
          // Re-read and decode before offering a complete backup.
          await unpack(file);
          if (url) URL.revokeObjectURL(url);
          url = URL.createObjectURL(file);
          const link = el('a', 'primary', '保存备份文件');
          link.download = 'Repfolio-' + new Date().toISOString().replaceAll(':', '-') + '.zip';
          link.href = url;
          ready.replaceChildren(link);
          status.textContent = '校验通过。请选择自己的私有文件夹。';
        } catch {
          throw new Error('备份校验失败，请检查图片和可用空间');
        } finally {
          if (!ready.childElementCount) status.textContent = '';
        }
      }),
    'menu accent'
  );
  p.dialog.addEventListener('close', () => {
    if (url) URL.revokeObjectURL(url);
  });
  picker.onchange = () =>
    p.run(async () => {
      const file = picker.files[0];
      if (!file) return;
      picker.value = '';
      status.textContent = '正在逐项验证资料和图片…';
      let next;
      try {
        next = await unpack(file);
      } catch {
        throw new Error('备份无效、版本不兼容或图片损坏。未更改本机资料。');
      } finally {
        status.textContent = '';
      }
      const used = Boolean(
        state.seeded ||
          data.equipment.length ||
          data.actions.length ||
          data.gyms.length ||
          state.revision
      );
      const seed = next.manifest.kind === 'seed';
      check(!seed || !used, '初始资料仅可导入空白新库。重复导入不会覆盖已保存的内容。');
      const message =
        summary(next) +
        '。' +
        (used ? '将替换本机全部资料，请先保存当前备份。' : '只保存在此设备。');
      confirmChange(message, used ? '替换并恢复' : '确认导入', () => replace(next));
    });
  p.body.append(
    hint(summary(state)),
    hint('资料仅保存在本机，清理浏览器数据可能导致丢失。请定期将完整 ZIP 保存到私人云盘。'),
    generate,
    status,
    ready,
    field('导入或恢复 ZIP', picker),
    hint('仅选择自己信任的 Repfolio 文件。校验通过后仍需确认。'),
    hint(
      document.body.dataset.offline === 'ready'
        ? '离线启动已就绪'
        : '离线缓存未就绪，请联网重新打开。'
    )
  );
}
