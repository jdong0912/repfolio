import { sheet, hint } from './ui.js';

// The browser owns install, waiting and activation. This UI only asks it to
// check and confirms which exact version finished installing.
function installed(worker, signal) {
  return new Promise((resolve, reject) => {
    const changed = () => {
      if (worker.state === 'redundant') reject(new Error('install failed'));
      else if (['installed', 'activating', 'activated'].includes(worker.state)) resolve();
    };
    signal.throwIfAborted();
    signal.addEventListener('abort', () => reject(signal.reason), {once:true});
    worker.addEventListener('statechange', changed, {signal});
    changed();
  });
}

function releaseOf(worker, signal) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const {port1, port2} = new MessageChannel();
    signal.addEventListener('abort', () => { port1.close(); reject(signal.reason); }, {once:true});
    port1.onmessage = event => { port1.close(); resolve(event.data); };
    worker.postMessage('repfolio:release', [port2]);
  });
}

// update() itself is not abortable. Stop waiting promptly when the user
// dismisses the sheet; a late resolution must never perform more UI work.
function until(promise, signal) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    signal.addEventListener('abort', () => reject(signal.reason), {once:true});
    promise.then(resolve, reject);
  });
}

async function check(signal, progress) {
  const sw = navigator.serviceWorker;
  if (!sw) return '此浏览器不支持检查更新';
  const response = await fetch('/app-version.json', {cache:'no-store', signal});
  if (!response.ok || response.redirected) throw new Error('release unavailable');
  const {release} = await response.json();
  if (!/^[0-9a-f]{16}$/.test(release)) throw new Error('invalid release');
  const registration = await until(sw.getRegistration('/'), signal);
  if (!registration?.active) return '应用尚未准备好，请稍后再试';
  let candidate = registration.installing;
  const found = () => { candidate = registration.installing; };
  registration.addEventListener('updatefound', found, {signal});
  await until(registration.update(), signal);
  candidate = registration.installing ?? registration.waiting ?? candidate ?? registration.active;
  if (!candidate) throw new Error('no installed release');
  if (candidate.state === 'installing') progress('正在下载新版');
  await installed(candidate, signal);
  if (await releaseOf(candidate, signal) !== release) throw new Error('release changed');
  if (candidate === registration.waiting) {
    return '新版已准备好。请先保存编辑，训练结束后关闭所有 Repfolio 窗口，再打开一次';
  }
  if (candidate !== registration.active) throw new Error('release changed');
  if (candidate.state === 'activated' && document.documentElement.dataset.release === release && sw.controller === candidate) return '已是最新版';
  return '新版已准备好。请先保存编辑，训练结束后重新打开 Repfolio';
}

export function mountUpdateCheck(button) {
  button.disabled = false;
  button.onclick = () => {
    const panel = sheet('检查更新', '关闭', 'view');
    const message = hint('正在检查更新');
    message.setAttribute('role', 'status');
    panel.body.append(message);
    const life = new AbortController();
    panel.dialog.addEventListener('close', () => life.abort(), {once:true});
    if (!globalThis.AbortSignal?.any || !AbortSignal.timeout) {
      message.textContent = '此浏览器不支持检查更新';
      return;
    }
    const signal = AbortSignal.any([life.signal, AbortSignal.timeout(60000)]);
    const show = text => { if (panel.dialog.open) message.textContent = text; };
    check(signal, show).then(show, () => show('未能确认最新版，请稍后联网重试')).finally(() => life.abort());
  };
}
