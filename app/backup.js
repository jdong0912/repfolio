import { pack, unpack } from './archive.js';
import { el, field, button, hint, sheet, confirmChange } from './ui.js';
import { canImport, check, importUnavailable } from './model.js';

export function backups({ current, importInitial }) {
  const p = sheet('备份与恢复', '关闭');
  const state = current();
  const status = el('p', 'hint');
  const data = state.data;
  const ready = el('div', '');
  const picker = el('input');
  picker.type = 'file';
  picker.accept = '.zip,application/zip,application/x-zip-compressed';
  picker.disabled = !canImport(state);
  const summary = ({ data, media }) =>
    data.equipment.length +
    ' 台器械 · ' +
    data.actions.length +
    ' 个动作 · ' +
    data.gyms.length +
    ' 家健身房 · ' +
    ((data.workouts?.length ?? 0) + (data.cardio?.length ?? 0)) +
    ' 次训练 · ' +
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
      check(canImport(current()), importUnavailable);
      status.textContent = '正在逐项验证资料和图片…';
      let next;
      try {
        next = await unpack(file);
      } catch {
        throw new Error('备份无效、版本不兼容或图片损坏。未更改本机资料。');
      } finally {
        status.textContent = '';
      }
      check(canImport(current()), importUnavailable);
      confirmChange(summary(next) + '。只保存在此设备。', '确认导入', () => importInitial(next));
    });
  p.body.append(
    hint(summary(state)),
    hint('资料仅保存在本机，清理浏览器数据可能导致丢失。请定期将完整 ZIP 保存到私人云盘。'),
    generate,
    status,
    ready,
    field('导入 ZIP', picker),
    hint(picker.disabled ? importUnavailable : '仅在空白库导入。请使用自己的 Repfolio 初始包或备份 ZIP。'),
    hint(
      document.body.dataset.offline === 'ready'
        ? '离线启动已就绪'
        : '离线缓存未就绪，请联网重新打开。'
    )
  );
}
