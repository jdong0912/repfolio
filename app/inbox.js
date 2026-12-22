import { el, button, sheet, field, hint } from './ui.js';
import { parts, check, gymTitle } from './model.js';
import { candidateIdPattern, maxCandidateBytes, prepareCandidate, candidateStatus, appendCandidate } from './inbox-candidate.js';

const base = '/api/equipment-inbox/';
const marker = 'repfolio.inbox.paired.v1'; // Not a credential. Never export device pairing.
const listPath = 'v1/items';
const expired = '收件凭据已失效，请在「更多」重新配对。';
async function request(path, method = 'GET', pairingKey) {
  const abort = new AbortController(), timeout = setTimeout(() => abort.abort(), 10000);
  try {
    const headers = {'X-Repfolio-Inbox':'1'};
    if (pairingKey) headers.Authorization = 'Bearer ' + pairingKey;
    const res = await fetch(base + path, { method, headers, credentials:'same-origin',
      cache:'no-store', mode:'same-origin', redirect:'error', referrerPolicy:'no-referrer', signal:abort.signal });
    if (!res.ok) {
      const reason = res.status === 401 || res.status === 403 ? (pairingKey ? '无法验证收件凭据。' : expired)
        : [404,410].includes(res.status) ? '这份候选已过期或已收取，请刷新列表。'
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
    return JSON.parse(await new Blob(chunks).text());
  } catch (e) {
    if (e.inboxError) throw e;
    throw new Error('暂时无法安全读取收件箱，请联网后重试。本机资料未受影响。');
  } finally { clearTimeout(timeout); }
}

export function mountInbox({current,commit}) {
  const badge = document.getElementById('inbox-pending'), settings = document.getElementById('inbox-settings');
  let items = [], generation = 0, last = 0;
  const paired = () => { try { return localStorage.getItem(marker) === '1'; } catch { return false; } };
  const paint = () => { badge.hidden = !paired() || !items.length; badge.textContent = '待收器械 · ' + items.length; };
  function reset() { generation++; last = 0; items = []; paint(); }
  async function refresh() {
    if (!paired()) { reset(); return []; }
    const version = ++generation; last = Date.now();
    const list = await request(listPath);
    check(Array.isArray(list?.items) && list.items.length <= 64);
    const ids = new Set();
    for (const item of list.items) {
      check(item && candidateIdPattern.test(item.id) && !ids.has(item.id) &&
        [item.name,item.brand,item.model].every(x => typeof x === 'string' && x.length > 0 && x.length <= 120));
      ids.add(item.id);
    }
    if (generation === version && paired()) { items = list.items; paint(); }
    return list.items;
  }
  function onView() {
    if (!paired() || document.hidden || document.getElementById('library-view').hidden) return;
    if (Date.now() - last >= 1500) refresh().catch(() => {});
  }
  function forget() {
    const wasPaired = paired();
    try { localStorage.removeItem(marker); } catch {}
    reset();
    if (wasPaired) request('pair','DELETE').catch(()=>{}); // Offline: marker gone; cookie still expires.
  }
  function pair() {
    const p = sheet('配对收件箱');
    const key = el('input'); key.type = 'password'; key.autocomplete = 'off'; key.spellcheck = false;
    key.setAttribute('autocapitalize','none'); key.setAttribute('aria-label','收件凭据');
    p.dialog.addEventListener('close',()=>{ key.value = ''; },{once:true});
    p.body.append(hint('只接收器械候选，不上传你的动作库、照片或训练记录。请在常用的主屏幕 App 内配对。'),
      field('收件凭据',key), button('连接',()=>p.run(async()=>{
        const secret = key.value.trim();
        check(/^[0-9a-f]{64}$/.test(secret),'请输入专用收件凭据，不是账户密码或部署密钥。');
        await request('pair','POST',secret);
        key.value = '';
        try { localStorage.setItem(marker,'1'); } catch { await request('pair','DELETE'); throw new Error('无法保存本机配对状态。'); }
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
        await request('pair','DELETE'); localStorage.removeItem(marker); reset(); p.dialog.close();
      }),'menu'));
  }
  function listSheet(found) {
    const p = sheet('器械收件箱','关闭','view');
    if (!found.length) p.body.append(hint('没有待收器械。'));
    for (const item of found) {
      const row = button(item.name,()=>p.run(async()=>{
        const raw = await request(listPath + '/' + item.id);
        check(raw?.id === item.id, '候选资料与列表不符，请刷新。');
        const prepared = await prepareCandidate(raw);
        if (!p.dialog.open) return;
        p.dialog.close(); preview(prepared);
      }),'inbox-list-item');
      row.append(el('small','',item.brand+' · '+item.model)); p.body.append(row);
    }
  }
  function preview(prepared) {
    const p = sheet('确认添加器械'), c = prepared.candidate;
    const img = el('img','inbox-photo'); img.alt = c.name; const url = URL.createObjectURL(prepared.photo.file); img.src = url;
    p.dialog.addEventListener('close',()=>URL.revokeObjectURL(url),{once:true});
    const product = el('div','inbox-product',el('p','',c.brand),el('h3','',c.name),el('p','',c.model));
    const actions = c.actions.map((a,i)=>el('div','inbox-action',
      el('span','', a.name || '默认动作'), el('small','',!i && a.name ? '默认 · '+parts[a.muscle] : parts[a.muscle])));
    p.body.append(img,product,...actions);
    const status = candidateStatus(current().data,c);
    if (status.state === 'duplicate') {
      p.body.append(hint('动作库已有同品牌、同型号的器械。未修改现有资料。')); return;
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
        await commit((data,media)=>appendCandidate(data,media,prepared,{gymId:gym?.value || null}));
        imported = true; add.textContent = '确认收件'; state.textContent = '已添加到本机。';
        if (gym) gym.disabled = true;
      }
      try { await request(listPath + '/' + c.id,'DELETE'); }
      catch (e) { if (![404,410].includes(e.status)) throw new Error('已添加到本机。收件回执暂未送达，可重试，无需重新添加。'); }
      generation++; items = items.filter(x=>x.id !== c.id); paint(); p.dialog.close();
      refresh().catch(()=>{});
    }), 'primary');
    p.body.append(state,add);
  }
  badge.onclick=()=>{const p=sheet('器械收件箱','关闭','view');p.run(async()=>{const found=await refresh();p.dialog.close();listSheet(found);});};
  settings.onclick=settingsSheet; settings.disabled=false;
  window.addEventListener('online',onView); window.addEventListener('pageshow',onView); window.addEventListener('focus',onView);
  document.addEventListener('visibilitychange',onView);
  window.addEventListener('storage',e=>{if (e.key === marker || !e.key) {reset();onView();}});
  setInterval(onView, 90000); onView(); return {onView,forget};
}
