import { load, save, edit, erase } from './storage.js';
import { library } from './list.js';
import { editors } from './editors.js';
import { backups } from './backup.js';
import { canImport, check, importUnavailable } from './model.js';
import { button, closeAll, sheet, hint, confirmChange } from './ui.js';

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

function fitVisualViewport() {
  const viewport = window.visualViewport;
  if (!viewport) return;
  const root = document.documentElement.style;
  function fit() {
    // Leave pinch zoom and panning to the browser.
    if (viewport.scale !== 1) {
      for (const name of ['--visible-height', '--visible-top', '--visible-bottom']) root.removeProperty(name);
      return;
    }
    root.setProperty('--visible-height', viewport.height + 'px');
    root.setProperty('--visible-top', viewport.offsetTop + 'px');
    root.setProperty('--visible-bottom', Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) + 'px');
  }
  viewport.addEventListener('resize', fit);
  viewport.addEventListener('scroll', fit);
  window.addEventListener('resize', fit);
  fit();
}

function views() {
  const byId = (id) => document.getElementById(id);
  const content = byId('content');
  const libraryView = byId('library-view');
  const moreView = byId('more-view');
  const libraryButton = byId('open-library');
  const moreButton = byId('open-more');
  let libraryScroll = 0;
  function show(more) {
    if (more === libraryView.hidden) return;
    if (more) libraryScroll = content.scrollTop;
    libraryView.hidden = more;
    libraryButton.hidden = !more;
    moreView.hidden = !more;
    moreButton.hidden = more;
    byId('library-current').hidden = more;
    byId('more-current').hidden = !more;
    content.scrollTop = more ? 0 : libraryScroll;
    byId(more ? 'more-heading' : 'library-heading').focus({ preventScroll: true });
  }
  libraryButton.onclick = () => show(false);
  moreButton.onclick = () => show(true);
  moreButton.disabled = false;
  return { showLibrary: () => show(false), resetScroll: () => { libraryScroll = 0; } };
}

async function start() {
  let state = await load();
  const current = () => state;
  let timer;
  const view = views();
  function done(next, clear, label) {
    state = next;
    closeAll();
    if (clear) {
      list.clear();
      view.resetScroll();
    } else list.refresh();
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
    view.showLibrary();
  }
  const { detail, createForm } = editors({ current, commit });
  const list = library({ current, detail, add: createForm });

  const backup = document.getElementById('backup');
  backup.onclick = () => backups({ current, importInitial });
  backup.disabled = false;
  const eraseButton = document.getElementById('erase-library');
  eraseButton.onclick = () => {
    // Keep the revision from the first step so a stale confirmation cannot erase a newer save.
    const before = current();
    const panel = sheet('抹掉全部数据');
    panel.body.append(
      hint('将抹掉此设备上的器械、动作、备注、场馆及关联、图片和其他 Repfolio 资料。此操作无法撤销。请先保存完整备份。'),
      button('继续', () => confirmChange(
        '确定抹掉本机 Repfolio 的全部资料？已保存到文件中的备份会保留。',
        '抹掉全部数据',
        async () => done(await erase(before), true, '本机资料已抹掉')
      ), 'primary')
    );
  };
  eraseButton.disabled = false;
}
fitVisualViewport();
install();
start().catch(() => {
  document.querySelector('#rows').replaceChildren(
    '无法读取资料。请检查存储权限、版本并关闭其他窗口。原资料未被重置。',
    button('重试', () => location.reload(), 'menu accent')
  );
});
