import { load, save, edit } from './storage.js';
import { library } from './list.js';
import { editors } from './editors.js';
import { backups } from './backup.js';
import { canImport, check, importUnavailable } from './model.js';
import { button, closeAll } from './ui.js';

function install() {
  if (!('serviceWorker' in navigator)) return;
  const update = () => {
    if (navigator.serviceWorker.controller) document.body.dataset.offline = 'ready';
  };
  navigator.serviceWorker.addEventListener('controllerchange', update);
  navigator.serviceWorker
    .register('/sw.js', { updateViaCache: 'none' })
    .then(() => navigator.serviceWorker.ready)
    .then(update)
    .catch(() => {
      document.body.dataset.offline = 'failed';
    });
}

async function start() {
  let state = await load();
  const current = () => state;
  let timer;
  function done(next, clear, label) {
    state = next;
    closeAll();
    if (clear) list.clear();
    else list.refresh();
    const msg = document.querySelector('#message');
    msg.textContent = label;
    clearTimeout(timer);
    timer = setTimeout(() => {
      msg.textContent = '';
    }, 1800);
    navigator.storage?.persist?.().catch(() => {});
  }
  async function commit(mutate, clear = false) {
    done(await edit(state, mutate), clear, '已保存到本机');
  }
  async function importInitial(next) {
    const before = state;
    check(canImport(before), importUnavailable);
    const manifest = { ...next.manifest, kind: 'backup' };
    done(await save(before, { ...before, ...next, manifest, seeded: true }), true, '资料已导入');
  }
  const backup = () => backups({ current, importInitial });
  const { detail, createForm } = editors({ current, commit });
  const list = library({ current, detail, add: createForm, backup });
}
install();
start().catch(() => {
  document.querySelector('#rows').replaceChildren(
    '无法读取资料。请检查存储权限、版本并关闭其他窗口。原资料未被重置。',
    button('重试', () => location.reload(), 'menu accent')
  );
});
