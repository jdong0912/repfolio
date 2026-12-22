import { button, el, hint, image, sheet, confirmChange, field, input, submit } from './ui.js';
import { check, displayVariant, linkEquipment, newId, remove, upsert } from './model.js';
import { linkPicker } from './link-picker.js';
import { photoField } from './photo-field.js';
import { photoURLs } from './photos.js';
import { genericCableStation } from './cable-catalog.js';
import { query } from './query.js';
import { catalogRow } from './catalog-row.js';
import { orderGesture, sortIcon } from './list-order.js';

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

export function gymDisplayOrder(data) {
  const ordered = sortGyms(data.gyms);
  if (!data.gym_order) return ordered;
  const remaining = new Map(ordered.map(gym => [gym.id, gym]));
  const result = [];
  for (const id of data.gym_order.ids) {
    if (remaining.has(id)) result.push(remaining.get(id));
    remaining.delete(id);
  }
  return result.concat([...remaining.values()]);
}

export function moveGymBefore(data, id, beforeId) {
  const ids = gymDisplayOrder(data).map(gym => gym.id);
  const from = ids.indexOf(id);
  check(from >= 0 && (beforeId === null || ids.includes(beforeId)), '健身房列表已变化，请重新排序');
  if (id === beforeId || (ids[from + 1] ?? null) === beforeId) return false;
  ids.splice(from, 1);
  ids.splice(beforeId === null ? ids.length : ids.indexOf(beforeId), 0, id);
  data.gym_order = {version:1, ids};
  return true;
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
    const prior = data.gym_order && gymDisplayOrder(data).map(gym => gym.id);
    upsert(data.gyms, { id, name: name.value.trim(), city: city.value.trim(), cover_image: photo.save(media) });
    if (prior) data.gym_order.ids = prior.includes(id) ? prior : [...prior, id];
  }));
}

function gymDetail(id, { current, commit, commitLinks, openEquipment }) {
  const snapshot = current();
  const { data, media } = snapshot;
  const gym = data.gyms.find((row) => row.id === id);
  if (!gym) return;
  const p = sheet(gym.name, '关闭', 'view');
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
    const options = query(catalog).filter((row) => row.equipment && row.equipment.id !== genericCableStation.id).map((row) => ({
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
      const list = gymList('gym-list gym-equipment');
      for (const row of equipment) list.append(el('li', '', catalogRow(row, next.media, urls, openEquipment)));
      equipmentBody.replaceChildren(list);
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
function gripIcon() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const lines = document.createElementNS(ns, 'path');
  lines.setAttribute('d', 'M6 7h12M6 12h12M6 17h12');
  svg.append(lines);
  return svg;
}

export function mountGyms(container, { current, commit, commitLinks, openEquipment }) {
  const heading = el('h1', '', '健身房');
  heading.id = 'gyms-heading';
  heading.tabIndex = -1;
  const plus = el('span', '', '＋');
  plus.setAttribute('aria-hidden', 'true');
  const add = button(plus, () => editGym(null, current(), commit), 'gym-add');
  add.setAttribute('aria-label', '添加健身房');
  const sort = button(sortIcon(), () => setSorting(true), 'accent gym-order-toggle gym-order-trigger');
  sort.setAttribute('aria-label', '排序');
  const done = button('完成', () => setSorting(false), 'accent gym-order-toggle');
  done.setAttribute('aria-label', '完成健身房排序');
  const instructions = hint('拖动右侧手柄，或点一下手柄上下移动。');
  instructions.classList.add('gym-order-hint');
  const problem = el('p', 'gym-order-problem');
  problem.hidden = true;
  problem.setAttribute('role', 'alert');
  const live = el('span', 'gym-order-live');
  live.setAttribute('role', 'status');
  const controls = el('div', 'gym-order-controls', sort, add, done);
  const top = el('div', 'gym-view-top', el('div', 'heading', heading, controls), instructions, problem, live);
  const list = gymList('gym-list gym-locations');
  const empty = el('div', 'gym-empty', el('h2', '', '还没有健身房'), hint('添加一家健身房开始。'));
  const panel = el('section', 'gym-view', top, list, empty);
  container.append(panel);
  const urls = photoURLs();
  const scroller = document.getElementById('content');
  let sorting = false, saving = false, gesture = null, announcement = 0;

  function setSorting(active, returnFocus = true) {
    if (sorting === active || (saving && returnFocus)) return;
    sorting = active;
    if (!active) {
      clearTimeout(announcement);
      live.textContent = '';
      problem.hidden = true;
    }
    render();
    if (returnFocus) (active ? done : sort).focus({preventScroll:true});
  }

  function announce(message) {
    live.textContent = '';
    clearTimeout(announcement);
    announcement = setTimeout(() => { live.textContent = message; }, 180);
  }

  async function place(row, next, _handle, keepFocus) {
    if (!sorting || saving || row.nextElementSibling === next) return;
    const id = row.dataset.gymId;
    const beforeId = next?.dataset.gymId ?? null;
    saving = true;
    list.setAttribute('aria-busy', 'true');
    done.disabled = true;
    problem.hidden = true;
    let saved = false;
    try {
      await commit(draft => moveGymBefore(draft, id, beforeId), false, true);
      saved = true;
    } catch (error) {
      // Keep the durable order and every gym visible; never present a failed
      // transaction as if it were applied. The same move can be retried.
      problem.textContent = '排序未保存，原顺序已保留。' + error.message;
      problem.hidden = false;
    } finally {
      saving = false;
      done.disabled = false;
      list.removeAttribute('aria-busy');
    }
    if (!sorting || container.hidden) return;
    const item = [...list.children].find(node => node.dataset.gymId === id);
    if (!item) return;
    const moved = item.querySelector('.gym-sort-grip');
    item.scrollIntoView({block:'nearest', inline:'nearest'});
    if (keepFocus) moved?.focus({preventScroll:true});
    if (saved) announce(item.querySelector('.title').textContent + '，第 ' + ([...list.children].indexOf(item) + 1) + ' 项');
  }

  function nudge(row, handle, step) {
    const neighbor = step < 0 ? row.previousElementSibling : row.nextElementSibling;
    if (neighbor) place(row, step < 0 ? neighbor : neighbor.nextElementSibling, handle, true);
  }

  function showMoveOptions(row, handle) {
    if (saving || gesture.takeClick()) return;
    const sheetView = sheet('调整健身房顺序', '取消', 'menu');
    const move = (step, text) => button(text, () => {
      sheetView.dialog.close();
      nudge(row, handle, step);
    }, 'menu');
    const up = move(-1, '向上移');
    const down = move(1, '向下移');
    up.disabled = !row.previousElementSibling;
    down.disabled = !row.nextElementSibling;
    sheetView.body.append(up, down);
  }

  function render() {
    const { data, media } = current();
    urls.release();
    gesture?.dispose();
    gesture = null;
    const gyms = gymDisplayOrder(data);
    if (gyms.length < 2) sorting = false;
    panel.classList.toggle('is-sorting', sorting);
    add.hidden = sorting;
    sort.hidden = sorting || gyms.length < 2;
    done.hidden = !sorting;
    done.disabled = saving;
    instructions.hidden = !sorting;
    list.hidden = gyms.length === 0;
    empty.hidden = gyms.length > 0;

    list.replaceChildren(...gyms.map(gym => {
      const src = urls.get(media.get(gym.cover_image));
      const thumb = el('span', 'thumb', gymCover(src));
      const caption = el('span', 'caption', el('span', 'title', gym.name));
      if (gym.city?.trim()) caption.append(el('span', 'sub', gym.city));
      if (sorting) {
        const grip = button(gripIcon(), () => showMoveOptions(item, grip), 'gym-sort-grip');
        grip.setAttribute('aria-label', '调整' + gym.name + '的顺序');
        grip.setAttribute('aria-keyshortcuts', 'ArrowUp ArrowDown');
        grip.draggable = false;
        const item = el('li', 'gym-sort-item', el('div', 'row gym-sort-caption', thumb, caption), grip);
        item.dataset.gymId = gym.id;
        grip.addEventListener('keydown', event => {
          if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
          event.preventDefault();
          nudge(item, grip, event.key === 'ArrowUp' ? -1 : 1);
        });
        return item;
      }
      const row = button('', () => gymDetail(gym.id, { current, commit, commitLinks, openEquipment }), 'row gym-row');
      row.dataset.gymId = gym.id;
      const arrow = el('span', 'arrow');
      arrow.setAttribute('aria-hidden', 'true');
      row.append(thumb, caption, arrow);
      return el('li', '', row);
    }));
    if (sorting) gesture = orderGesture({
      list, header:top, scroller, place, announce, grip:'.gym-sort-grip', enabled:() => !saving,
    });
  }

  render();
  return { render, transition: () => { if (container.hidden) setSorting(false, false); } };
}
