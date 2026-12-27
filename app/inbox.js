import { el, button, sheet, field, hint } from './ui.js';
import { parts, check, gymTitle } from './model.js';
import { candidateIdPattern, maxCandidateBytes, prepareCandidate, candidateStatus, appendCandidate } from './inbox-candidate.js';

const base = '/api/equipment-inbox/';
const marker = 'repfolio.inbox.paired.v1'; // Not a credential. Never export device pairing.
const listPath = 'v1/items';
const expired = '收件凭据已失效，请在动作页的器械收件箱重新配对。';
async function request(path, method = 'GET', pairingKey, ifMatch) {
  const abort = new AbortController(), timeout = setTimeout(() => abort.abort(), 10000);
  try {
    const headers = {'X-Repfolio-Inbox':'1', 'X-Repfolio-Candidate-Version':'2'};
    if (ifMatch) headers['If-Match'] = ifMatch;
    if (pairingKey) headers.Authorization = 'Bearer ' + pairingKey;
    // Send only our origin as Referer, never a document path or query string.
    // A no-referrer policy can turn the browser-generated Origin into "null".
    const res = await fetch(base + path, { method, headers, credentials:'same-origin',
      cache:'no-store', mode:'same-origin', redirect:'error', referrer:location.origin + '/', referrerPolicy:'same-origin', signal:abort.signal });
    if (!res.ok) {
      const reason = res.status === 401 || res.status === 403 ? (pairingKey ? '无法验证收件凭据。' : expired)
        : [404,410].includes(res.status) ? '这份候选已过期或已收取，请刷新列表。'
        : res.status === 412 ? '候选内容已变化，未移除，请重新打开。'
        : res.status === 429 ? '请求过于频繁，请稍后再试。' : '收件箱暂时不可用。本机资料未受影响。';
      const err = new Error(reason); err.inboxError = true; err.status = res.status; throw err;
    }
    if (method !== 'GET') { check(res.status === 204, '收件箱返回了意外响应。'); return; }
    check(res.headers.get('Content-Type')?.startsWith('application/json') && res.body);
    const cap = path === listPath ? 32 * 1024 : maxCandidateBytes;
    const reader = res.body.getReader(), chunks = []; let count = 0;
    for (;;) {
      const {value,done} = await reader.read();
      if (done) break;
      count += value.length;
      if (count > cap) { await reader.cancel(); throw new Error(); }
      chunks.push(value);
    }
    const value = JSON.parse(await new Blob(chunks).text());
    if (path === listPath) return value;
    // The gateway's application receipt survives CDN content encoding. Old
    // gateways support only the original strong ETag. Never promote a weak tag.
    const httpTag = res.headers.get('ETag'), receipt = res.headers.get('X-Repfolio-Receipt');
    const strong = /^"[a-f0-9]{64}"$/;
    const tag = receipt ?? httpTag;
    if (!strong.test(tag || '') || (strong.test(httpTag || '') && tag !== httpTag)) {
      const err = new Error('无法验证候选版本，请关闭后重试。未添加或移除器械。');
      err.inboxError = true; throw err;
    }
    return {value, tag};
  } catch (e) {
    if (e.inboxError) throw e;
    throw new Error('暂时无法安全读取收件箱，请联网后重试。本机资料未受影响。');
  } finally { clearTimeout(timeout); }
}

export function mountInbox({current,commit}) {
  const badge = document.getElementById('inbox-pending'), entry = document.getElementById('inbox-open');
  let items = [], generation = 0, last = 0;
  const markerValue = () => { try { return localStorage.getItem(marker); } catch { return null; } };
  // The device marker is best-effort. A full/disabled store must never reactivate
  // polling in this document, or prevent the network cookie from being cleared.
  let stopped = false, logoutPending = markerValue() === 'disconnecting', logoutInFlight = null;
  const paired = () => !stopped && !logoutPending && markerValue() === '1';
  function flushLogout() {
    if (!logoutPending) return Promise.resolve();
    if (!logoutInFlight) logoutInFlight = request('pair','DELETE').then(()=>{
      logoutPending = false;
      try {localStorage.removeItem(marker);} catch {} // The cookie is gone even if the marker is stale.
    }).finally(()=>{ logoutInFlight = null; });
    return logoutInFlight;
  }
  const paint = () => {
    const count = paired() ? items.length : 0;
    badge.hidden = !count;
    badge.textContent = count ? String(count) : '';
    entry.setAttribute('aria-label', count ? '器械收件箱，' + count + ' 件待收' : '器械收件箱');
  };
  function reset() { generation++; last = 0; items = []; paint(); }
  async function refresh() {
    if (!paired()) { reset(); return []; }
    const version = ++generation; last = Date.now();
    let list;
    try { list = await request(listPath); }
    catch (e) { if (generation === version && [401,403].includes(e.status)) {forget();} throw e; }
    check(Array.isArray(list?.items) && list.items.length <= 64);
    const ids = new Set();
    for (const item of list.items) {
      check(item && candidateIdPattern.test(item.id) && !ids.has(item.id) &&
        [item.name,item.brand,item.model].every(x => typeof x === 'string' && x.length > 0 && x.length <= 120));
      ids.add(item.id);
    }
    if (!paired()) return [];
    if (generation === version) { items = list.items; paint(); }
    return list.items;
  }
  function onView() {
    if (logoutPending) {flushLogout().catch(()=>{});return;}
    if (!paired() || document.hidden || document.getElementById('library-view').hidden) return;
    if (Date.now() - last >= 1500) refresh().catch(() => {});
  }
  async function disconnect() {
    stopped = true; logoutPending = true; // First, stop reads even if both storage AND network fail.
    try {localStorage.setItem(marker,'disconnecting');} catch {}
    reset();
    try {await flushLogout();}
    catch {
      throw new Error(markerValue() === 'disconnecting'
        ? '本机已停止收件；断开尚未完成，联网后会重试。'
        : '断开尚未完成。本页已停止收件，但无法保存此状态；请勿关闭或刷新，联网后重试。');
    }
  }
  function forget() { if (paired() || logoutPending) disconnect().catch(()=>{}); }
  function pair() {
    const p = sheet('配对收件箱');
    const key = el('input'); key.type = 'password'; key.autocomplete = 'off'; key.spellcheck = false;
    key.setAttribute('autocapitalize','none'); key.setAttribute('aria-label','收件凭据');
    const setup = el('details', 'inbox-setup'), feedback = hint('');
    feedback.setAttribute('role','status');
    const mask = () => {key.type = 'password';};
    const hideWhenAway = () => {if (document.hidden) mask();};
    key.addEventListener('blur',mask);
    document.addEventListener('visibilitychange',hideWhenAway);
    p.dialog.addEventListener('close',()=>{
      mask(); key.value = ''; document.removeEventListener('visibilitychange',hideWhenAway);
    },{once:true});
    const reveal = button('显示并选中',()=>{
      key.type = 'text'; key.focus(); key.select(); key.setSelectionRange(0,key.value.length);
    },'menu'); reveal.hidden = true;
    const copy = button('复制收件凭据',async()=>{
      try {
        // Direct user activation; never request paste access or read back the clipboard.
        await navigator.clipboard.writeText(key.value);
        if (p.dialog.open) feedback.textContent = '已复制。请存入自己的密码管理器，不要发送到聊天。';
      } catch {
        if (p.dialog.open) {
          feedback.textContent = '未能复制。可在私密环境中显示并选中，再用系统菜单复制。';
          reveal.hidden = false;
        }
      }
    },'menu'); copy.hidden = true;
    const generate = button('生成收件凭据',()=>p.run(()=>{
      check(!key.value, '已有凭据，未覆盖。');
      check(window.isSecureContext && window.crypto?.getRandomValues,'当前环境无法安全生成凭据。');
      const bytes = crypto.getRandomValues(new Uint8Array(32));
      key.value = Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
      bytes.fill(0);
      generate.disabled = true; copy.hidden = false;
      feedback.textContent = '仅在本机生成，尚未连接。';
    }),'menu');
    key.addEventListener('input',()=>{
      // Manual pairing remains separate: never offer to copy an arbitrary pasted password.
      generate.disabled = !!key.value; copy.hidden = reveal.hidden = true; feedback.textContent = '';
    });
    setup.append(el('summary','','首次设置'),hint('仅首次启用：在本机生成并保存到自己的密码管理器，再亲自填入专用 Worker 的 READ_TOKEN（Secret）。返回这里点「连接」。已有凭据请直接粘贴，不要重新生成。'),generate,copy,reveal,feedback);
    p.body.append(hint('只接收器械候选，不上传你的动作库、照片或训练记录。请在常用的主屏幕 App 内配对。'),
      field('收件凭据',key), setup, button('连接',()=>p.run(async()=>{
        const secret = key.value.trim();
        check(/^[0-9a-f]{64}$/.test(secret),'请输入专用收件凭据，不是账户密码或部署密钥。');
        await flushLogout();
        await request('pair','POST',secret);
        key.value = '';
        try { localStorage.setItem(marker,'1'); } catch { await disconnect(); throw new Error('无法保存本机配对状态。'); }
        stopped = false;
        p.dialog.close(); refresh().catch(()=>{});
      }),'primary'));
  }
  function settingsSheet() {
    if (!paired()) { pair(); return; }
    const p = sheet('器械收件箱','关闭','view');
    p.body.append(hint('此设备已配对；只会取回候选器械。'),
      button('查看待收器械',()=>p.run(async()=>{const found = await refresh(); p.dialog.close(); listSheet(found);}), 'menu accent'),
      button('重新配对',()=>{p.dialog.close();pair();},'menu'),
      button('断开此设备',()=>p.run(async()=>{
        await disconnect(); p.dialog.close();
      }),'menu'));
  }
  async function openItem(p,item) {
    const {value:raw,tag} = await request(listPath + '/' + item.id);
    check(raw?.id === item.id && paired(), '候选资料与列表不符，请重新打开。');
    const prepared = await prepareCandidate(raw);
    if (!p.dialog.open || !paired()) return;
    p.dialog.close(); preview(prepared,tag);
  }
  function manage(panel) {
    return button('管理收件箱', () => { panel.dialog.close(); settingsSheet(); }, 'menu');
  }
  function listSheet(found, p = sheet('器械收件箱','关闭','view')) {
    p.body.replaceChildren();
    if (!found.length) p.body.append(hint('没有待收器械。'));
    for (const item of found) {
      const row = button(item.name,()=>p.run(()=>openItem(p,item)),'inbox-list-item');
      row.append(el('small','',item.brand+' · '+item.model)); p.body.append(row);
    }
    p.body.append(manage(p));
  }
  function preview(prepared,tag) {
    const p = sheet('确认添加器械'), c = prepared.candidate;
    const img = el('img','inbox-photo'); img.alt = c.name; const url = URL.createObjectURL(prepared.photo.file); img.src = url;
    p.dialog.addEventListener('close',()=>URL.revokeObjectURL(url),{once:true});
    const product = el('div','inbox-product',el('p','',c.brand),el('h3','',c.name),el('p','',c.model));
    const actions = c.kind === 'cable' ? [hint('绳索站 · 使用动作库中的共享绳索动作')] : c.actions.map((a,i)=>el('div','inbox-action',
      el('span','', a.name || '默认动作'), el('small','',!i && a.name ? '默认 · '+parts[a.muscle] : parts[a.muscle])));
    p.body.append(img,product,...actions);
    const status = candidateStatus(current().data,c,tag);
    // Keep pairing management reachable even on the single-candidate fast path.
    const management = manage(p);
    if (status.state === 'conflict') {
      p.body.append(hint('这份投递的编号与已添加的内容不一致。未修改本机或收件箱，请重新投递。'), management); return;
    }
    const acknowledge = async () => {
      try { await request(listPath + '/' + c.id,'DELETE',null,tag); }
      catch (e) { if (![404,410].includes(e.status)) throw e; }
      generation++; items = items.filter(x=>x.id !== c.id); paint(); p.dialog.close();
      refresh().catch(()=>{});
    };
    if (status.state === 'duplicate') {
      p.body.append(hint('动作库已有同品牌、同型号的器械。未修改现有资料。'),
        button('忽略此项',()=>{
          const confirm = sheet('忽略此项？');
          confirm.body.append(hint('只从收件箱移除这份候选，不更改本机器械或训练记录。'),
            button('确认忽略',()=>confirm.run(async()=>{await acknowledge();confirm.dialog.close();}),'primary'));
        },'menu'), management);
      return;
    }
    let gym;
    if (status.state === 'new' && c.gym) {
      if (status.gymMatches.length) {
        gym = el('select'); gym.setAttribute('aria-label','关联健身房'); gym.add(new Option('不关联',''));
        for (const g of status.gymMatches) gym.add(new Option(gymTitle(g),g.id));
        if (status.gymMatches.length === 1) gym.value = status.gymMatches[0].id;
        p.body.append(field('关联健身房',gym));
      } else p.body.append(hint('未找到「'+c.gym+'」，此次不关联健身房。'));
    }
    let imported = status.state === 'imported';
    const state = hint(imported ? '已添加到本机，无需重复添加。' : '');
    const add = button(imported ? '确认收件' : '加入动作库',()=>p.run(async()=>{
      check(paired(),'请先配对收件箱。');
      if (!imported) {
        await commit((data,media)=>appendCandidate(data,media,prepared,{gymId:gym?.value || null,receiptTag:tag}));
        imported = true; add.textContent = '确认收件'; state.textContent = '已添加到本机。';
        if (gym) gym.disabled = true;
      }
      try { await acknowledge(); }
      catch (e) { if (e.status === 412) throw e; throw new Error('已添加到本机。收件回执暂未送达，可重试，无需重新添加。'); }
    }), 'primary');
    p.body.append(state,add,management);
  }
  entry.onclick=()=>{
    if (!paired()) { pair(); return; }
    const p=sheet('器械收件箱','关闭','view');
    p.body.append(hint('正在读取…'), manage(p));
    p.run(async()=>{const found=await refresh(); if (found.length === 1) await openItem(p,found[0]); else listSheet(found,p);});
  };
  entry.disabled=false;
  window.addEventListener('online',onView); window.addEventListener('pageshow',onView); window.addEventListener('focus',onView);
  document.addEventListener('visibilitychange',onView);
  window.addEventListener('storage',e=>{
    if (e.key !== marker && e.key) return;
    if (markerValue() === 'disconnecting') logoutPending = true;
    reset();onView();
  });
  setInterval(onView, 90000); onView(); return {onView,forget};
}
