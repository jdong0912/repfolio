import { buildAnalysisExport } from './analysis-export.js';
import { capacitySection } from './capacity-overview.js';
import { pack, unpack } from './archive.js';
import { el, field, button, hint, sheet, confirmChange } from './ui.js';
import { canImport, check, importUnavailable } from './model.js';

export function backups({ current, captureBackup, captureAnalysis, importInitial, capacity }) {
  const p = sheet('备份与恢复', '关闭');
  p.dialog.classList.add('backup-sheet');
  const state = current();
  const status = el('p', 'hint');
  status.setAttribute('role', 'status');
  status.classList.add('backup-status');
  const summaryLine = hint('');
  summaryLine.hidden = true;
  const ready = el('div', 'backup-download');
  const result = el('div', 'backup-result', status, summaryLine, ready);
  const fullGroup = el('div', 'backup-export-group');
  const analysisGroup = el('div', 'backup-export-group');
  const importStatus = el('p', 'hint backup-status');
  importStatus.setAttribute('role', 'status');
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
    (Object.hasOwn(data, 'hiit_wods') ? data.hiit_wods.length + ' 套 WOD · ' : '') +
    (Object.hasOwn(data, 'hiit_exercises') ? data.hiit_exercises.length + ' 个 HIIT 动作 · ' : '') +
    (data.training_ideas?.length ? data.training_ideas.length + ' 套训练思路 · ' : '') +
    (data.training_plans?.length ? data.training_plans.length + ' 套训练方案 · ' : '') +
    (data.moments?.length ? data.moments.length + ' 个瞬间 · ' +
      ([...media.keys()].filter(p => !p.startsWith('moments/')).length + data.moments.reduce((n,g) => n + g.items.length, 0)) + ' 个媒体文件' : media.size + ' 张图片');
  let url;
  function clearDownload() {
    if (url) URL.revokeObjectURL(url);
    url = null;
    ready.replaceChildren();
    summaryLine.hidden = true;
  }
  const generate = button(
    '生成完整备份',
    () =>
      p.run(async () => {
        // An older verified download must not masquerade as the result of
        // this generation attempt if the new read or ZIP verification fails.
        clearDownload();
        fullGroup.append(result);
        status.textContent = '正在读取已保存的资料…';
        try {
          const snapshot = await captureBackup();
          if (!p.dialog.open) return;
          capacity.captured(snapshot);
          status.textContent = '正在检查并打包…';
          let file;
          try {
            file = await pack(snapshot);
            // Re-read and decode before offering a complete backup.
            await unpack(file);
          } catch {
            throw new Error('备份校验失败，请检查图片和可用空间');
          }
          if (!p.dialog.open) return;
          url = URL.createObjectURL(file);
          const link = el('a', 'primary', '保存备份文件');
          link.download = 'Repfolio-' + new Date().toISOString().replaceAll(':', '-') + '.zip';
          link.href = url;
          ready.replaceChildren(link);
          summaryLine.textContent = '本次备份：' + summary(snapshot);
          summaryLine.hidden = false;
          status.textContent = '校验通过。请选择自己的私有文件夹。';
        } finally {
          if (!ready.childElementCount) status.textContent = '';
        }
      }),
    'menu accent'
  );
  const generateAnalysis = button('导出训练数据', () => p.run(async () => {
    clearDownload();
    analysisGroup.append(result);
    status.textContent = '正在读取已保存的训练资料…';
    try {
      const snapshot = await captureAnalysis();
      const result = buildAnalysisExport(snapshot);
      if (!p.dialog.open) return;
      const file = new Blob([JSON.stringify(result)], {type: 'application/json;charset=utf-8'});
      url = URL.createObjectURL(file);
      const link = el('a', 'primary', '保存训练数据文件');
      link.download = 'Repfolio-Training-' + result.exported_at_utc.replaceAll(':', '-') + '.json';
      link.href = url;
      ready.replaceChildren(link);
      summaryLine.textContent = '本次导出：' + (result.history.workouts.length + result.history.cardio.length) + ' 次训练 · ' +
        (file.size / 1024).toFixed(1) + ' KB';
      summaryLine.hidden = false;
      status.textContent = '分析资料已生成，包含私人训练记录和备注';
    } finally {
      if (!ready.childElementCount) status.textContent = '';
    }
  }), 'menu accent');
  p.dialog.addEventListener('close', clearDownload, { once: true });
  picker.onchange = () =>
    p.run(async () => {
      const file = picker.files[0];
      if (!file) return;
      picker.value = '';
      check(canImport(current()), importUnavailable);
      importStatus.textContent = '正在逐项验证资料和图片…';
      let next;
      try {
        next = await unpack(file);
      } catch {
        throw new Error('备份无效、版本不兼容或图片损坏。未更改本机资料。');
      } finally {
        importStatus.textContent = '';
      }
      if (!p.dialog.open) return;
      check(canImport(current()), importUnavailable);
      confirmChange(summary(next) + '。只保存在此设备。', '确认导入', () => importInitial(next));
    });
  const analysisHint = hint('仅导出用于分析的训练、计划及动作等 JSON 数据，不含图片和视频，不可用于恢复');
  const importHint = hint(picker.disabled ? importUnavailable : '仅在空白库导入。请使用自己的 Repfolio 初始包或备份 ZIP。');
  analysisHint.id = 'backup-analysis-hint-' + crypto.randomUUID();
  importHint.id = 'backup-import-hint-' + crypto.randomUUID();
  generateAnalysis.setAttribute('aria-describedby', analysisHint.id);
  picker.setAttribute('aria-describedby', importHint.id);
  fullGroup.append(generate);
  analysisGroup.append(generateAnalysis, analysisHint);
  const importGroup = el('div', 'backup-import-group', field('导入 ZIP', picker), importHint, importStatus);
  p.body.append(
    hint('资料仅保存在本机，清理浏览器数据可能导致丢失。请定期将完整 ZIP 保存到私人云盘。'),
    capacitySection(p,capacity),
    fullGroup,
    analysisGroup,
    importGroup,
    hint(
      document.body.dataset.offline === 'ready'
        ? '离线启动已就绪'
        : '离线缓存未就绪，请联网重新打开。'
    )
  );
}
