const $ = (id) => document.getElementById(id);
const sets = {
  head: '头部',
  body: '机身与颈部',
  arm: '手臂',
  hand: '手套',
  leg: '腿与靴子',
  joint: '关节',
  weight: '负重',
  field: '场地与动势',
};
const labels = { kou: '阿扣', dang: '小铛', common: '共用' };
const makeImg = (q) => '<img alt="" draggable="false" src="data:image/svg+xml;base64,' + btoa(q.svg) + '">';
let owner = 'kou',
  separate = false,
  model,
  pick,
  active = [],
  shown = [];
function pressed(el, x) {
  el.setAttribute('aria-pressed', String(x));
}
function download(source, slug) {
  const temp = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml' }));
  const a = document.createElement('a');
  a.href = temp;
  a.download = slug + '.svg';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(temp), 30000);
}
const members = () => kit.parts.filter((q) => q.owner === owner || q.owner === 'common');
for (const [k, n] of Object.entries(sets)) {
  const opt = document.createElement('option');
  opt.value = k;
  opt.textContent = n + '　' + members().filter((q) => q.group === k).length;
  $('filter').append(opt);
}
function place() {
  document.body.dataset.who = owner;
  document.querySelectorAll('button[data-role]').forEach((q) => pressed(q, q.dataset.role === owner));
  pressed($('ready'), !separate);
  pressed($('study'), separate);
  model = kit.poses.find((q) => q.owner === owner && q.exploded === separate);
  $('role').textContent = labels[owner] + ' · 提铃挥手';
  $('stage').innerHTML = model.svg;
  const scene = $('stage').firstElementChild;
  scene.removeAttribute('height');
  scene.removeAttribute('width');
  scene.setAttribute('viewBox', separate ? '0 0 1360 1560' : '74 29 858 874');
  const at = ([id, i]) => model.parts.find((part) => part.id === id).sockets[i];
  for (const [i, group] of Array.from(scene.children).entries()) {
    const link = model.parts[i],
      q = kit.parts.find((r) => r.slug === link.slug);
    group.dataset.slug = q.slug;
    group.setAttribute('aria-label', q.title);
  }
  if (separate) {
    const guide = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    guide.setAttribute('class', 'guide');
    const connectors = model.links.map((l) => [at(l.from), at(l.to)]);
    connectors.push([at(['head', 0]), at(['collar', 1])]);
    guide.innerHTML = connectors
      .map(
        ([a, b]) =>
          '<path d="M' +
          a.join(' ') +
          'L' +
          b.join(' ') +
          '" fill="none" stroke="#77928A" stroke-width="4.5" stroke-dasharray="6 15"/>',
      )
      .join('');
    scene.prepend(guide);
  }
}
function list() {
  active = members();
  shown = active.filter((q) => $('filter').value === 'all' || q.group === $('filter').value);
  const cards = Object.entries(sets)
    .map(([k, label]) => {
      const set = shown.filter((q) => q.group === k);
      if (!set.length) return '';
      const category = set[0].owner === 'common' ? '共用' : labels[owner];
      return (
        '<section class="group"><h3>' +
        label +
        '<small>' +
        category +
        '　/　' +
        set.length +
        '</small></h3><div class="cards">' +
        set
          .map(
            (q) =>
              '<button type="button" data-slug="' +
              q.slug +
              '"><span>' +
              makeImg(q) +
              '</span><b>' +
              q.title +
              '</b></button>',
          )
          .join('') +
        '</div></section>'
      );
    })
    .join('');
  $('grid').innerHTML = cards;
}
function detail(slug, all = false) {
  pick = active.find((q) => q.slug === slug);
  if (!pick) return;
  if (all || !shown.includes(pick)) shown = active;
  $('meta').textContent = labels[pick.owner] + '　/　' + sets[pick.group];
  $('headline').textContent = pick.title;
  $('size').textContent = pick.width + ' × ' + pick.height + '　viewBox';
  $('comment').textContent = pick.note;
  const cols = ['#974B33', '#1D6866', '#4D597D', '#76538A', '#7A5616'];
  const markers = pick.sockets
    .map(
      ([label, x, y], i) =>
        '<i class="dot" style="--dot:' +
        cols[i] +
        ';left:' +
        (100 * x) / pick.width +
        '%;top:' +
        (100 * y) / pick.height +
        '%"></i>',
    )
    .join('');
  const ratio = pick.width / pick.height;
  const W = Math.min(288, 222 * ratio);
  const H = W / ratio;
  $('part').style.width = W + 'px';
  $('part').style.height = H + 'px';
  $('part').innerHTML = makeImg(pick) + markers;
  $('part').classList.toggle('unmarked', !$('marks').checked);
  $('points').innerHTML = pick.sockets
    .map(
      ([label, x, y], i) =>
        '<div><span><i style="--dot:' +
        cols[i] +
        '"></i>' +
        label +
        '</span><code>' +
        x +
        ' , ' +
        y +
        '</code></div>',
    )
    .join('');
  if (!$('viewer').open) $('viewer').showModal();
  $('viewer').scrollTop = 0;
}
$('stage').onclick = (e) => {
  const g = e.target.closest('[data-slug]');
  if (g) detail(g.dataset.slug, true);
};
$('grid').onclick = (e) => {
  const link = e.target.closest('[data-slug]');
  if (link) {
    shown = active.filter((q) => $('filter').value === 'all' || q.group === $('filter').value);
    detail(link.dataset.slug);
  }
};
document.querySelectorAll('button[data-role]').forEach(
  (q) =>
    (q.onclick = () => {
      owner = q.dataset.role;
      place();
      list();
    }),
);
$('filter').onchange = list;
$('ready').onclick = () => {
  separate = false;
  place();
};
$('study').onclick = () => {
  separate = true;
  place();
};
$('close').onclick = () => $('viewer').close();
$('viewer').onclick = (e) => {
  if (e.target === $('viewer')) $('viewer').close();
};
$('marks').onchange = (e) => $('part').classList.toggle('unmarked', !e.target.checked);
$('part-save').onclick = () => download(pick.svg, pick.slug);
$('pose-save').onclick = () => download(model.svg, model.id);
const other = (delta) => detail(shown[(shown.indexOf(pick) + shown.length + delta) % shown.length].slug);
$('prev').onclick = () => other(-1);
$('next').onclick = () => other(1);
addEventListener('keydown', (e) => {
  if (!$('viewer').open) return;
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    e.preventDefault();
    other(e.key === 'ArrowRight' ? 1 : -1);
  }
});
place();
list();
