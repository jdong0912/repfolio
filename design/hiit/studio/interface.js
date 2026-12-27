import { initial, checked, render, bounds } from './engine.mjs';
const roster = JSON.parse(document.getElementById('roster').textContent);
const $ = (id) => document.getElementById(id);
const selectAll = (query) => Array.from(document.querySelectorAll(query));
const labels = {
  kou: '阿扣',
  dang: '小铛',
  scene: '完整场景',
  solo: '单独角色',
  head: '头部',
  body: '领口',
  elbow1: '后侧肘',
  elbow2: '前侧肘',
  grip1: '后侧手',
  grip2: '前侧手',
  knee1: '后侧膝',
  knee2: '前侧膝',
  foot1: '后侧脚',
  foot2: '前侧脚',
};
const art = $('art'),
  knobs = $('knobs'),
  work = $('adjust'),
  note = $('message');
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const crop = (n) => Math.round(n * 10) / 10;
const encode = (doc) => JSON.stringify(doc);
const duplicate = (doc) => JSON.parse(encode(doc));
const memory = new Map();
let doc,
  shot,
  tab = 'head',
  anchor = 'head',
  edit = true,
  drag = null,
  timer = 0,
  stamp = 0,
  slider = null;
const idOf = (d) => d.role + '/' + d.key;
const bag = () => memory.get(idOf(doc));
const saveState = () => {
  bag().value = duplicate(doc);
};
function selected(role, key) {
  const id = role + '/' + key;
  if (!memory.has(id)) memory.set(id, { back: [], forward: [], value: initial(role, key) });
  doc = duplicate(memory.get(id).value);
  anchor = 'head';
  if (tab === 'hands' && doc.canvas === 'scene') tab = 'head';
  note.textContent = '';
  slider = null;
  drag = null;
  update();
}
function remember(before) {
  if (!before || encode(before) === encode(doc)) return;
  const history = bag();
  history.back.push(before);
  if (history.back.length > 120) history.back.shift();
  history.forward = [];
  saveState();
  historyUI();
}
function modify(fn, rebuild = true) {
  const before = duplicate(doc);
  fn(doc);
  remember(before);
  if (rebuild) update();
  else paint();
}
function undo(key) {
  const history = bag();
  if (!history[key].length) return;
  history[key === 'back' ? 'forward' : 'back'].push(duplicate(doc));
  doc = history[key].pop();
  saveState();
  slider = null;
  update();
}
const safePoint = (id) => doc.canvas === 'solo' || /^(head|knee[12]|elbow[12])$/.test(id);
const variables = () => Object.keys(doc.offsets).filter(safePoint);
function historyUI() {
  $('undo').disabled = !bag().back.length;
  $('redo').disabled = !bag().forward.length;
  $('reset').disabled = encode(initial(doc.role, doc.key)) === encode(doc);
}
const attrs = (selector, key, val) => {
  for (const x of selectAll(selector)) x.setAttribute('aria-pressed', String(x.dataset[key] === val));
};
const options = (pairs, chosen) =>
  pairs
    .map(([v, n]) => '<option value="' + v + '" ' + (v === chosen ? 'selected' : '') + '>' + n + '</option>')
    .join('');
const rolesFor = new Map();
roster.forEach(([key, name, study, roles], i) => {
  rolesFor.set(key, roles);
  const prefix = study ? '练习' : String(i + 1).padStart(2, '0');
  const owner = roles.length === 1 ? ' · ' + labels[roles[0]] : '';
  $('templates').add(new Option(prefix + '　' + name + owner, key));
});
const select = (k, title, pairs, sel = doc[k]) =>
  '<div class="control"><label for="v-' +
  k +
  '">' +
  title +
  '</label><select data-field="' +
  k +
  '" id="v-' +
  k +
  '">' +
  options(pairs, sel) +
  '</select></div>';
const getValue = (k) => (k === 'x' || k === 'y' ? doc.offsets[anchor][k === 'x' ? 0 : 1] : doc[k]);
const setValue = (k, v) => {
  if (k === 'x' || k === 'y') doc.offsets[anchor][k === 'x' ? 0 : 1] = v;
  else doc[k] = v;
};
const display = (n, u) => (n > 0 && u !== '%' ? '+' : '') + n + u;
function range(k, title, unit = '°', minmax = bounds[k]) {
  const n = getValue(k);
  const [min, max] = minmax;
  const ext = k === 'x' || k === 'y';
  return (
    '<div class="ranges"><label for="v-' +
    k +
    '">' +
    title +
    '</label><input type="range" id="v-' +
    k +
    '" data-range="' +
    k +
    '" data-unit="' +
    unit +
    '" min="' +
    Math.min(min, n) +
    '" max="' +
    Math.max(n, max) +
    '" step="' +
    (ext ? 0.1 : 1) +
    '" value="' +
    n +
    '"><code id="o-' +
    k +
    '">' +
    display(n, unit) +
    '</code></div>'
  );
}
const detail = (s) => '<p class="note">' + s + '</p>';
const pointChoices = () => variables().map((k) => [k, labels[k]]);
function controls() {
  if (!safePoint(anchor)) anchor = 'head';
  attrs('#tabs button', 'tab', tab);
  const original = ['original', '沿用母版'];
  const type = [
    original,
    ['fist', '握拳'],
    ['grip', '握柄'],
    ['open', '张开'],
    ['reach', '伸手'],
    ['flat', '撑地'],
  ];
  const mood = [
    original,
    ['calm', '专注'],
    ['smile', '眯眼笑'],
    doc.role === 'kou' ? ['wonder', '惊讶'] : ['shy', '害羞'],
  ];
  let s = '';
  if (tab === 'head') {
    s =
      select('face', '视角', [original, ['front', '正面'], ['turn', '斜侧面'], ['profile', '正侧面']]) +
      select('mood', '表情', mood);
    s += range('angle', '头部倾斜') + range('look', '视线', '');
    if (doc.role === 'dang') s += range('lever', '拨片角度');
    s += detail(
      doc.role === 'kou'
        ? '提手折在盒盖上。若手套举到脸旁，注意在圆铰链旁留出空隙。'
        : '表情由眼睛和钟帽传达。让拨片略微落后于头部转动。',
    );
  } else if (tab === 'body') {
    s = select('point', '调整位置', pointChoices(), anchor);
    s +=
      range('x', '水平偏移', '', [-310, 310]) +
      range('y', '垂直偏移', '', [-310, 310]) +
      range('lean', '躯干倾斜');
    s +=
      '<div class="set-head"><p id="position"></p><button id="clearPoint" class="clear">还原此点</button></div>';
    s += detail(
      '位置按模型坐标显示，向右和向下为正。前后侧按绘制层次区分。可拖动画面圆点，或选中后用方向键微调。',
    );
  } else if (tab === 'hands') {
    if (doc.canvas === 'scene') {
      s =
        '<p class="note">完整场景保留握柄和脚踏位置。切换到单独角色后，可移动手脚、选择手势或加上手持器械。</p><button class="secondary" id="toSolo" style="margin-top:16px">改为单独角色</button>';
    } else {
      s = select('prop', '手持器械', [
        ['none', '空手'],
        ['bell', '前手壶铃'],
        ['dumbbell', '前手哑铃'],
        ['pair', '双手哑铃'],
      ]);
      if (doc.prop !== 'none') s += range('propTurn', '器械角度');
      if (doc.prop !== 'pair') s += select('hand1', '后侧手势', type);
      if (doc.prop === 'none') s += select('hand2', '前侧手势', type);
      s +=
        range('handTurn1', '后侧手腕') +
        range('handTurn2', '前侧手腕') +
        range('shoe1', '后侧靴子') +
        range('shoe2', '前侧靴子');
      s += detail('器械跟随握点。注意手腕角度、膝轴和靴口之间的距离。');
    }
  } else {
    s =
      range('zoom', '大小', '%') +
      range('dx', '水平平移', '', [-650, 650]) +
      range('dy', '垂直平移', '', [-650, 650]);
    s +=
      '<div class="set-head"><p>1000 × 1000</p><button class="clear" id="originalFrame">还原构图</button></div>';
    s += detail(
      '虚线是 48 px 列表的圆角边界。适配画幅会等比缩放，并按轮廓居中。边距为估算值，请在列表里核对。',
    );
  }
  work.innerHTML = s;
}
function pointStatus() {
  const el = $('position');
  if (!el) return;
  const p = shot.points[anchor].raw;
  el.textContent = labels[anchor] + '　' + Math.round(p[0]) + ' , ' + Math.round(p[1]);
}
function paint() {
  shot = render(doc);
  art.innerHTML = shot.svg;
  $('little').src = toSrc(shot.svg);
  $('caption').textContent = labels[doc.role] + '　/　' + labels[doc.canvas];
  $('board').dataset.edit = String(edit);
  $('toggle').textContent = edit ? '隐藏关节点' : '显示关节点';
  $('toggle').setAttribute('aria-pressed', String(edit));
  function knobPosition(id) {
    const pos = shot.points[id].pos;
    if (id !== 'head') return pos;
    const rad = (shot.face.angle * Math.PI) / 180;
    const len = (doc.role === 'kou' ? 72 : 75) * shot.frame[2];
    return [pos[0] + Math.sin(rad) * len, pos[1] - Math.cos(rad) * len];
  }
  const bones = shot.bones
    .filter((ids) => ids[0] !== 'head')
    .map((ids) => ids.map((id) => shot.points[id].pos.map(crop).join(',')).join(' '));
  $('skeleton').innerHTML = bones
    .map(
      (v) =>
        '<polyline points="' +
        v +
        '" stroke="#fff" stroke-opacity=".72" stroke-width="6" fill="none"/><polyline points="' +
        v +
        '" stroke="#3C625E" stroke-opacity=".75" stroke-width="2" fill="none"/>',
    )
    .join('');
  const enabled = variables();
  if (knobs.dataset.ids !== enabled.join()) {
    knobs.dataset.ids = enabled.join();
    knobs.innerHTML = enabled
      .map(
        (id) =>
          '<button data-point="' +
          id +
          '" aria-label="' +
          labels[id] +
          '" title="' +
          labels[id] +
          '"></button>',
      )
      .join('');
  }
  for (const b of knobs.children) {
    const id = b.dataset.point,
      p = knobPosition(id);
    b.style.left = clamp(p[0] / 10, 1, 99) + '%';
    b.style.top = clamp(p[1] / 10, 1, 99) + '%';
    b.style.zIndex = id === anchor ? '3' : '1';
    b.setAttribute('aria-pressed', String(id === anchor));
  }
  pointStatus();
  clearTimeout(timer);
  $('status').textContent = '';
  const v = ++stamp;
  timer = setTimeout(() => inspect(false, v), 95);
}
function update() {
  if (!safePoint(anchor)) anchor = 'head';
  $('templates').value = doc.key;
  attrs('#roles button', 'role', doc.role);
  for (const b of selectAll('#roles button')) b.disabled = !rolesFor.get(doc.key).includes(b.dataset.role);
  attrs('#mode button', 'canvas', doc.canvas);
  $('hint').textContent =
    doc.canvas === 'scene'
      ? '拖动头、肘和膝部的圆点。握点和脚位固定，保留器械、地面与动势线。'
      : '拖动关节设计新姿势。器械和落影已移除，手脚可以自由移动。请自行校对受力和比例。';
  controls();
  paint();
  historyUI();
}
function mode(next) {
  if (next === doc.canvas) return;
  modify((v) => {
    v.canvas = next;
    if (next === 'scene') {
      anchor = 'head';
    }
  });
}
for (const b of selectAll('#roles button')) b.onclick = () => selected(b.dataset.role, doc.key);
for (const b of selectAll('#mode button')) b.onclick = () => mode(b.dataset.canvas);
for (const b of selectAll('#tabs button'))
  b.onclick = () => {
    tab = b.dataset.tab;
    controls();
    pointStatus();
  };
$('templates').onchange = (e) => {
  const key = e.target.value;
  const roles = rolesFor.get(key);
  selected(roles.includes(doc.role) ? doc.role : roles[0], key);
};
$('undo').onclick = () => undo('back');
$('redo').onclick = () => undo('forward');
$('toggle').onclick = () => {
  edit = !edit;
  paint();
};
$('reset').onclick = () => modify((v) => Object.assign(v, initial(v.role, v.key)));
work.oninput = (e) => {
  const k = e.target.dataset.range;
  if (!k) return;
  if (!slider) slider = duplicate(doc);
  const value = +e.target.value;
  setValue(k, value);
  $('o-' + k).textContent = display(value, e.target.dataset.unit);
  saveState();
  paint();
};
work.onchange = (e) => {
  const prop = e.target.dataset.field;
  if (e.target.dataset.range) {
    remember(slider);
    slider = null;
    return;
  }
  if (!prop) return;
  if (prop === 'point') {
    anchor = e.target.value;
    paint();
    controls();
    pointStatus();
  } else modify((q) => (q[prop] = e.target.value));
};
work.onclick = (e) => {
  if (e.target.id === 'clearPoint') modify((v) => (v.offsets[anchor] = [0, 0]));
  if (e.target.id === 'originalFrame') modify((v) => Object.assign(v, { dx: 0, dy: 0, zoom: 100 }));
  if (e.target.id === 'toSolo') mode('solo');
};

function toSrc(svg) {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
knobs.addEventListener('pointerdown', (e) => {
  const b = e.target.closest('button');
  if (!b || !e.isPrimary || e.button !== 0) return;
  const id = b.dataset.point;
  anchor = id;
  const degree = $('board').getBoundingClientRect().width - 2;
  drag = {
    id,
    start: [e.clientX, e.clientY],
    prev: duplicate(doc),
    unit: 1000 / degree / shot.frame[2],
    uid: e.pointerId,
  };
  b.setPointerCapture(e.pointerId);
  paint();
});
knobs.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.uid) return;
  const { id, start, prev, unit } = drag;
  const now = [e.clientX, e.clientY];
  doc.offsets[id] = prev.offsets[id].map((t, i) => clamp(crop(t + (now[i] - start[i]) * unit), -1350, 1350));
  paint();
});
function finish(e) {
  if (!drag || e.pointerId !== drag.uid) return;
  const { prev } = drag;
  drag = null;
  if (e.type === 'pointercancel') {
    doc = prev;
    paint();
  } else remember(prev);
  if (tab === 'body') {
    controls();
    pointStatus();
  }
}
knobs.addEventListener('pointerup', finish);
knobs.addEventListener('pointercancel', finish);
knobs.addEventListener('lostpointercapture', finish);
knobs.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  anchor = b.dataset.point;
  if (tab === 'body') controls();
  paint();
});
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey) {
    if (e.key.toLowerCase() === 'z') {
      e.preventDefault();
      undo(e.shiftKey ? 'forward' : 'back');
    }
    return;
  }
  const id = e.target.dataset?.point;
  if (!id || !e.key.startsWith('Arrow')) return;
  anchor = id;
  const amount = e.shiftKey ? 10 : 1;
  const dim = e.key === 'ArrowUp' || e.key === 'ArrowDown' ? 1 : 0;
  const delta = (e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1) * amount;
  e.preventDefault();
  modify((q) => (q.offsets[id][dim] = clamp(crop(q.offsets[id][dim] + delta), -1350, 1350)), false);
  if (tab === 'body') {
    controls();
    pointStatus();
  }
});
function save(data, name, type) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const el = document.createElement('a');
  el.download = name;
  el.href = url;
  document.body.append(el);
  el.click();
  el.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
const stem = () => doc.role + '-' + doc.key + (doc.canvas === 'solo' ? '-solo' : '');
$('save').onclick = () => save(shot.svg, stem() + '.svg', 'image/svg+xml');
$('export').onclick = () => save(JSON.stringify(doc, null, 2) + '\n', stem() + '.json', 'application/json');
$('import').onclick = () => $('file').click();
$('file').onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const clear = () => (e.target.value = '');
  try {
    if (file.size > 16384) throw Error('Large');
    const input = checked(JSON.parse(await file.text()));
    const contents = render(input);
    if (/NaN|Infinity/.test(contents.svg)) throw Error('Drawing');
    selected(input.role, input.key);
    modify(() => {
      doc = duplicate(input);
    });
    note.textContent = '已打开姿势。';
  } catch {
    note.textContent = '未能打开。请选择工作台保存的姿势 JSON 文件。';
  }
  clear();
};
function measure(points, s = 1, x = 0, y = 0) {
  let least = 1000;
  for (const [u, v] of points) {
    const ax = Math.max(0, Math.abs(u * s + x - 500) - 187.5);
    const ay = Math.max(0, Math.abs(v * s + y - 500) - 187.5);
    least = Math.min(least, 312.5 - Math.hypot(ax, ay));
  }
  return least;
}
async function inspect(fit, version) {
  const scene = shot;
  const bbox = $('art').firstElementChild.firstElementChild.getBBox();
  const [x, y, z] = scene.frame;
  const side = Math.max(bbox.width, bbox.height) * z + 100;
  const left = x + bbox.x * z - 50,
    top = y + bbox.y * z - 50;
  const D = 680;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = D;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const img = new Image();
  img.src = toSrc(
    scene.svg.replace(
      'width="1000" height="1000" viewBox="0 0 1000 1000"',
      'width="' + D + '" height="' + D + '" viewBox="' + [left, top, side, side].join(' ') + '"',
    ),
  );
  await img.decode();
  if (version !== stamp) return;
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, D, D).data,
    points = [];
  let minx = D,
    miny = D,
    maxx = 0,
    maxy = 0;
  for (let j = 0; j < D; j++) {
    let i = 0,
      k = D;
    const visible = (u) => data[(j * D + u) * 4 + 3] >= 6;
    while (i < D && !visible(i)) i++;
    if (i === D) continue;
    while (k > 0 && !visible(k - 1)) k--;
    minx = Math.min(i, minx);
    maxx = Math.max(k, maxx);
    miny = Math.min(j, miny);
    maxy = j + 1;
    for (const px of [i, k])
      for (const py of [j, j + 1]) points.push([left + (px / D) * side, top + (py / D) * side]);
  }
  if (!points.length) return;
  const gap = measure(points);
  const label = $('status');
  label.dataset.warning = String(gap < 15);
  label.textContent =
    gap < 0 ? '超出圆角' : gap < 15 ? '靠近边缘' : '净距约 ' + (gap * 0.048).toFixed(1) + ' px';
  if (!fit) return;
  const X = ((maxx + minx) / 2 / D) * side + left,
    Y = ((maxy + miny) / 2 / D) * side + top;
  let lo = 0,
    hi = 4;
  while (hi - lo > 0.0006) {
    const m = (lo + hi) * 0.5;
    if (measure(points, m, 500 - X * m, 500 - Y * m) > 31) lo = m;
    else hi = m;
  }
  const zoom = clamp(Math.floor(doc.zoom * lo), 30, 215);
  const f = zoom / doc.zoom;
  modify((q) =>
    Object.assign(q, {
      zoom,
      dx: clamp(Math.round((q.dx + 500 - X) * f), -1200, 1200),
      dy: clamp(Math.round((q.dy + 500 - Y) * f), -1200, 1200),
    }),
  );
}
$('fit').onclick = () => inspect(true, stamp);
selected('kou', 'sprint');
