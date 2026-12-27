import { initial, render, checked } from './engine.mjs';
const $ = (id) => document.getElementById(id);
const roster = JSON.parse($('roster').textContent);
const roles = ['kou', 'dang'];
const src = (doc) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(render(doc).svg);
const library = roster.map(([key, name, study]) => ({
  name: study ? '练习 · ' + name : name,
  images: roles.map((role) => ({ role, url: src(initial(role, key)) })),
}));
let count = 0,
  blind = false,
  rows = [];
function display() {
  const grid = $('grid');
  grid.classList.toggle('large', $('size').value === '144');
  grid.classList.toggle(
    'single',
    rows.every((row) => row.images.length === 1),
  );
  grid.classList.toggle('masked', blind);
  $('shuffle').hidden = blind;
  $('restore').hidden = !blind;
  grid.replaceChildren();
  rows.forEach(({ name, images }, i) => {
    const cell = document.createElement('li');
    const num = document.createElement('small');
    num.textContent = String(i + 1).padStart(2, '0');
    const group = document.createElement('div');
    group.className = 'images';
    for (const { url, role } of images) {
      const tile = document.createElement('div');
      tile.className = 'tile';
      const image = new Image();
      image.alt = blind ? '' : role === 'kou' ? '阿扣' : '小铛';
      image.src = url;
      tile.append(image);
      group.append(tile);
    }
    cell.append(num, group);
    if (!blind) cell.append(name);
    grid.append(cell);
  });
}
function select() {
  const value = $('role').value;
  rows = library
    .map(({ name, images }) => ({ name, images: images.filter((q) => value === 'both' || q.role === value) }))
    .filter((q) => q.images.length);
}
function reset() {
  blind = false;
  select();
  display();
}
function shuffle() {
  blind = true;
  select();
  rows = rows.flatMap(({ name, images }) => images.map((image) => ({ name, images: [image] })));
  for (let i = rows.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [rows[i], rows[j]] = [rows[j], rows[i]];
  }
  $('message').textContent = '';
  display();
}
$('restore').onclick = () => {
  blind = false;
  display();
};
$('size').onchange = display;
$('role').onchange = () => (blind ? shuffle() : reset());
$('shuffle').onclick = shuffle;
$('add').onclick = () => $('file').click();
$('file').onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    if (file.size > 16384) throw Error('Large');
    const doc = checked(JSON.parse(await file.text()));
    const url = src(doc);
    library.unshift({ name: '草稿 ' + ++count, images: [{ role: doc.role, url }] });
    $('role').value = doc.role;
    $('message').textContent = '草稿已加入对应角色的首位。刷新页面可清空草稿。';
    reset();
  } catch {
    $('message').textContent = '未能打开。请选择工作台保存的姿势 JSON 文件。';
  }
  e.target.value = '';
};
if (location.hash === '#blind') shuffle();
else reset();
