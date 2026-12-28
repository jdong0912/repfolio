import { button, primaryCreate, el, image, input, field, sheet, submit, confirmChange } from './ui.js';
import { newId } from './model.js';
import { catalogSearch, catalogTools, bindCatalogSearch } from './list.js';
import { illustrationField } from './illustration-field.js';
import { photoURLs } from './photos.js';
import { hiitExercises, filteredExercises, saveExercise, deleteExercise, exerciseIcon } from './hiit-model.js';

import { mountWods } from './wod.js';

export function mountHiit(root, current, commit) {
  const content = document.getElementById('content');
  const add = primaryCreate('添加 HIIT 动作', () => editExercise());
  add.id = 'hiit-add';
  const { search, erase, view } = catalogSearch('搜索 HIIT 动作');
  search.id = 'hiit-search';
  const rows = el('div', 'catalog-list hiit-exercise-list');
  rows.id = 'hiit-rows';
  root.querySelector('.heading').append(add);
  const header = root.querySelector('header');
  header.classList.add('plan-header');
  const toolbar = catalogTools(view);
  const sections = el('div', 'plan-segments');
  sections.setAttribute('role', 'group');
  sections.setAttribute('aria-label', 'HIIT 内容');
  const scrolled = new Map();
  let mode = 'exercises';
  const switches = [
    ['exercises', '动作', 'M15.7 4.4a1.8 1.8 0 1 1-3.6 0 1.8 1.8 0 0 1 3.6 0ZM12.5 8 8 9.5l-2 3M12.5 8l3.5 4 4-1M12.5 8l-3 6 5 3 1 4M9.5 14l-3 4H3.5'],
    ['wod', 'WoD', 'M2.5 17h1V7h4v10H10V4h4v13h2.5V7h4v10h1'],
  ].map(([key, title, path]) => {
    const control = button(title, () => switchMode(key));
    const icon = document.createElementNS('http://www.w3.org/2000/svg','svg');
    const glyph = document.createElementNS(icon.namespaceURI,'path');
    icon.setAttribute('viewBox','0 0 24 24');
    icon.setAttribute('aria-hidden','true');
    glyph.setAttribute('d',path);icon.append(glyph);
    control.prepend(icon);
    sections.append(control);
    return [key, control];
  });
  header.append(sections, toolbar);
  root.append(rows);
  const wods = mountWods(root, current, commit);
  function displayMode() {
    const exercises = mode === 'exercises';
    add.hidden = toolbar.hidden = rows.hidden = !exercises;
    wods.show(!exercises);
    for (const [key, control] of switches)
      control.setAttribute('aria-pressed', String(mode === key));
  }
  function switchMode(next) {
    if (mode === next) return;
    scrolled.set(mode, content.scrollTop);
    mode = next;
    displayMode();
    content.scrollTop = scrolled.get(mode) ?? 0;
  }
  displayMode();

  function editExercise(id) {
    const { data, media } = current();
    const exercise = id ? hiitExercises(data).find(row => row.id === id) : null;
    if (id && !exercise) return;
    const panel = sheet(exercise ? '编辑 HIIT 动作' : '添加 HIIT 动作');
    panel.dialog.classList.add('hiit-exercise-editor');
    const name = input('动作名称', exercise?.name);
    name.id = 'hiit-exercise-name';
    name.name = 'name';
    name.autocomplete = 'off';
    name.required = true;
    name.maxLength = 160;
    name.pattern = '.*\\S.*';
    name.enterKeyHint = 'done';
    const nameField = field('动作名称', name);
    nameField.htmlFor = name.id;
    const photo = illustrationField(panel, exercise, media.get(exercise?.image), {
      defaultSource: () => exerciseIcon({ icon_key: exercise?.icon_key }),
      title: '动作图片（可选）', name: 'hiitPhoto',
    });
    const target = exercise?.id ?? newId();
    submit(panel, [nameField, photo.control], () => commit((draft, nextMedia) => {
      saveExercise(draft, {
        id: target, name: name.value.trim(),
        icon_key: exercise?.icon_key ?? 'default', image: photo.save(nextMedia),
        illustration_key: photo.binding(),
      });
    }));
    if (exercise) panel.body.append(button('删除动作', () => confirmChange(
      '将删除「' + exercise.name + '」。此操作无法撤销。',
      '删除动作', () => commit(draft => deleteExercise(draft, target))
    ), 'menu danger'));
  }

  // Updating search or another page must not unload images that still match.
  // Each visible row holds one URL lifetime; changed/removed rows release it.
  const visible = new Map();
  function makeRow(exercise) {
    const urls = photoURLs();
    const thumb = el('span', 'thumb');
    const label = el('span', 'caption', exercise.name);
    const arrow = el('i', 'arrow');
    arrow.setAttribute('aria-hidden', 'true');
    const item = button('', () => editExercise(exercise.id), 'row library-symbol hiit-exercise-row');
    item.dataset.exerciseId = exercise.id;
    item.replaceChildren(thumb, label, arrow);
    return { item, thumb, label, urls, icon: null, file: null };
  }
  function updateRow(entry, exercise, media) {
    const file = media.get(exercise.image);
    const icon = exerciseIcon(exercise);
    entry.label.textContent = exercise.name;
    if (entry.file === file && entry.icon === icon) return;
    entry.urls.release();
    const picture = image(entry.urls.get(file) || icon);
    picture.addEventListener('error', () => {
      if (file && picture.isConnected) {
        picture.src = icon;
        entry.item.classList.remove('has-photo');
      }
    }, { once: true });
    entry.thumb.replaceChildren(picture);
    entry.item.classList.toggle('has-photo', Boolean(file));
    entry.file = file;
    entry.icon = icon;
  }

  function render(reset = false) {
    if (reset) {
      search.value = '';
      mode = 'exercises';
      scrolled.clear();
      displayMode();
    }
    const { data, media } = current();
    if (mode === 'wod') wods.render();
    const result = filteredExercises(data, search.value);
    const ids = new Set(result.map(exercise => exercise.id));
    for (const [id, entry] of visible) {
      if (!ids.has(id)) {
        entry.item.remove();
        entry.urls.release();
        visible.delete(id);
      }
    }
    erase.hidden = !search.value;
    const empty = rows.querySelector('.empty');
    if (!result.length) {
      empty?.remove();
      const searching = Boolean(search.value.trim());
      const placeholder = el('section', 'empty', el('h2', '', searching ? '没有匹配的动作' : '还没有 HIIT 动作'));
      placeholder.append(searching
        ? button('清空搜索', () => { search.value = ''; changed(); search.focus(); }, 'accent')
        : button('添加动作', () => editExercise(), 'accent'));
      rows.append(placeholder);
      return;
    }
    empty?.remove();
    for (const [index, exercise] of result.entries()) {
      let entry = visible.get(exercise.id);
      if (!entry) {
        entry = makeRow(exercise);
        visible.set(exercise.id, entry);
      }
      updateRow(entry, exercise, media);
      if (rows.children[index] !== entry.item) rows.insertBefore(entry.item, rows.children[index] ?? null);
    }
  }
  function changed() {
    render();
    content.scrollTop = 0;
  }
  bindCatalogSearch(search, erase, changed);
  render();
  return { render };
}
