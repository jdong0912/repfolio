import { button, el, hint, image, sheet, confirmChange, field, input, submit } from './ui.js';
import { displayVariant, linkEquipment, newId, remove, upsert } from './model.js';
import { linkPicker } from './link-picker.js';
import { photoField } from './photo-field.js';
import { photoURLs } from './photos.js';
import { query } from './query.js';
import { catalogGroupHeading, catalogRow } from './catalog-row.js';

function gymAvatar() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 48 48');
  svg.setAttribute('class', 'gym-avatar');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const shapes = [
    ['rect', { x: 1, y: 1, width: 46, height: 46, rx: 13, class: 'gym-avatar-tile' }],
    ['path', { d: 'M12 36h24M15 36V22a9 9 0 0 1 18 0v14', class: 'gym-avatar-door' }],
    ['path', { d: 'M18 27h12m-9-4v8m6-8v8', class: 'gym-avatar-barbell' }],
  ];
  for (const [tag, attrs] of shapes) {
    const shape = document.createElementNS(ns, tag);
    for (const [name, value] of Object.entries(attrs)) shape.setAttribute(name, value);
    svg.append(shape);
  }
  return svg;
}

function gymCover(src) {
  if (!src) return gymAvatar();
  const photo = image(src);
  photo.addEventListener('error', () => photo.replaceWith(gymAvatar()), { once: true });
  return photo;
}

const collation = new Intl.Collator('zh-Hans-u-co-pinyin', { sensitivity: 'base', numeric: true });
const label = (text) => (text ?? '').trim().normalize('NFC');
const byId = (a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
export function sortGyms(gyms) {
  return [...gyms].sort((a, b) => {
    const cityA = label(a.city), cityB = label(b.city);
    return Number(!cityA) - Number(!cityB) || collation.compare(cityA, cityB)
      || collation.compare(label(a.name), label(b.name)) || byId(a, b);
  });
}

export function linkedEquipment(data, gymId) {
  if (!gymId || !data.gyms.some((gym) => gym.id === gymId)) return [];
  return query(data, { gym: gymId });
}

function explicitField(text, control) {
  control.id = 'gym-field-' + newId();
  const label = field(text, control);
  label.htmlFor = control.id;
  return label;
}

function gymList(cls) {
  const list = el('ul', cls);
  // Safari can drop list semantics with list-style:none; retain them for VoiceOver.
  list.setAttribute('role', 'list');
  return list;
}

function editGym(gym, snapshot, commit) {
  const p = sheet(gym ? '编辑健身房' : '添加健身房');
  p.dialog.classList.add('gym-editor');
  const city = input('城市（可选）', gym?.city);
  const name = input('健身房名称', gym?.name);
  name.required = true;
  name.pattern = '.*\\S.*';
  const photo = photoField(p, gym?.cover_image, snapshot.media.get(gym?.cover_image),
    '封面照片（可选）', '封面照片（可选）', { renderPreview: gymCover, removeLabel: '移除封面' });
  const id = gym?.id ?? newId();
  submit(p, [
    explicitField('健身房名称', name),
    explicitField('城市（可选）', city),
    photo.control,
  ], () => commit((data, media) => {
    // upsert merges into the existing stable record; legacy notes/extensions
    // and the independent gym_equipment join table are left untouched.
    upsert(data.gyms, { id, name: name.value.trim(), city: city.value.trim(), cover_image: photo.save(media) });
  }));
}

function gymDetail(id, { current, commit, commitLinks, openEquipment }) {
  const snapshot = current();
  const { data, media } = snapshot;
  const gym = data.gyms.find((row) => row.id === id);
  if (!gym) return;
  const p = sheet(gym.name, '关闭');
  p.dialog.classList.add('gym-detail');
  const urls = photoURLs();
  p.dialog.addEventListener('close', () => urls.release(), { once: true });
  const src = urls.get(media.get(gym.cover_image));
  p.body.append(el('div', 'gym-cover', gymCover(src)));
  if (gym.city?.trim()) p.body.append(hint(gym.city));
  const edit = button('编辑健身房', () => editGym(gym, snapshot, commit), 'menu accent');
  const equipmentHeading = el('h3');
  const equipmentBody = el('div');
  const manage = button('管理器械', () => {
    const catalog = current().data;
    const byGym = new Set(catalog.gym_equipment.filter((link) => link.gym_id === id)
      .map((link) => link.equipment_id));
    const options = query(catalog).filter((row) => row.equipment).map((row) => ({
      id: row.equipment.id,
      label: row.label,
      detail: row.equipment.model,
      extra: row.actions.map((action) => displayVariant(action.variant)).join(' '),
    }));
    linkPicker(p, {
      title: '选择器械', searchLabel: '搜索品牌、器械或型号', options,
      selected: byGym, empty: '动作库还没有器械。可先到「动作库」添加。',
      save: (selected) => commitLinks((draft) => linkEquipment(draft, id, selected)),
      refresh: renderEquipment, invoker: manage,
    });
  }, 'accent');
  function renderEquipment() {
    const next = current();
    const equipment = linkedEquipment(next.data, id);
    equipmentHeading.textContent = '场馆器械 · ' + equipment.length;
    manage.textContent = equipment.length ? '管理器械' : '添加器械';
    if (equipment.length) {
      const content = [];
      let list;
      for (const row of equipment) {
        if (row.groupStart) content.push(catalogGroupHeading('h4', row.group));
        if (!list || row.groupStart) {
          list = gymList('gym-list gym-equipment');
          content.push(list);
        }
        list.append(el('li', '', catalogRow(row, next.media, urls, openEquipment)));
      }
      equipmentBody.replaceChildren(...content);
    } else {
      equipmentBody.replaceChildren(hint('还没有关联器械。'));
    }
  }
  renderEquipment();
  p.body.append(edit, el('div', 'association-line gym-detail-heading', equipmentHeading, manage), equipmentBody);
  const deleteGym = button('删除健身房', () => confirmChange(
    '将删除「' + gym.name + '」的资料和场馆关联，关联的器械和动作会保留。此操作无法撤销。',
    '删除健身房',
    () => commit((draft) => remove(draft, 'gyms', id))
  ), 'menu danger');
  p.body.append(el('div', 'gym-detail-danger', deleteGym));
}

// The shell owns navigation, visibility and scroll. Mount once and pass the
// normal app snapshot/update callbacks so all edits use the same transaction.
export function mountGyms(container, { current, commit, commitLinks, openEquipment }) {
  const heading = el('h1', '', '健身房');
  heading.id = 'gyms-heading';
  heading.tabIndex = -1;
  const plus = el('span', '', '＋');
  plus.setAttribute('aria-hidden', 'true');
  const add = button(plus, () => editGym(null, current(), commit), 'gym-add');
  add.setAttribute('aria-label', '添加健身房');
  const top = el('div', 'gym-view-top', el('div', 'heading', heading, add));
  const list = gymList('gym-list gym-locations');
  const empty = el('div', 'gym-empty', el('h2', '', '还没有健身房'), hint('添加一家健身房开始。'));
  container.append(el('section', 'gym-view', top, list, empty));
  const urls = photoURLs();

  function render() {
    const { data, media } = current();
    urls.release();
    const gyms = sortGyms(data.gyms);
    list.hidden = gyms.length === 0;
    empty.hidden = gyms.length > 0;
    list.replaceChildren(...gyms.map((gym) => {
      const row = button('', () => gymDetail(gym.id, { current, commit, commitLinks, openEquipment }), 'row gym-row');
      row.dataset.gymId = gym.id;
      const src = urls.get(media.get(gym.cover_image));
      const caption = el('span', 'caption', el('span', 'title', gym.name));
      if (gym.city?.trim()) caption.append(el('span', 'sub', gym.city));
      const arrow = el('span', 'arrow');
      arrow.setAttribute('aria-hidden', 'true');
      row.append(el('span', 'thumb', gymCover(src)), caption, arrow);
      return el('li', '', row);
    }));
  }

  render();
  return { render };
}
