import { button, primaryCreate, el, image, input, field, sheet, submit, confirmChange } from './ui.js';
import { newId } from './model.js';
import { slideSegment } from './motion.js';
import { catalogSearch, catalogTools, bindCatalogSearch } from './list.js';
import { illustrationField } from './illustration-field.js';
import { photoURLs } from './photos.js';
import { hiitExercises, filteredExercises, saveExercise, deleteExercise, exerciseIcon } from './hiit-model.js';

import { mountWods } from './wod.js';
import { allWods } from './wod-model.js';

export function mountHiit(root, current, commit, {onSaved=()=>{}}={}) {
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
  // Handoff-approved navigation glyphs: 阿扣 head + folded Stage route.
  // The shapes share the existing 17px currentColor segment styling.
  const switches = [
    ['exercises', '动作', [
      ['path', {d:'M8.8 6c1.2-2.1 3.3-3.2 5-3 1.3.1 2 .9 2.2 2.7 M2.9 9.8c0-2.2 1.3-3.4 3.5-3.7 3.7-.5 8.1-.5 11.4 0 2 .3 3.3 1.5 3.3 3.5v6.3c0 2.3-1.4 3.7-3.7 4-3.5.5-7.4.5-10.7 0-2.4-.3-3.8-1.7-3.8-4Z M3.2 9.6q8.7-1.8 17.5-.1'}],
      ['circle', {cx:10.1,cy:14.3,r:1.25,fill:'currentColor',stroke:'none'}],
      ['circle', {cx:16.5,cy:14.1,r:1.25,fill:'currentColor',stroke:'none'}],
    ]],
    ['wod', 'WOD', [
      ['path', {d:'M6.8 5.7h9.7a3.7 3.7 0 0 1 0 7.4h-9a2.7 2.7 0 0 0 0 5.4H17'}],
      ['rect', {x:2.6,y:3.4,width:4.5,height:4.5,rx:1.3,fill:'currentColor',stroke:'none'}],
      ['rect', {x:16.6,y:16.3,width:4.5,height:4.5,rx:1.3,fill:'currentColor',stroke:'none'}],
    ]],
  ].map(([key, title, shapes]) => {
    const control = button(title, () => switchMode(key, true));
    const icon = document.createElementNS('http://www.w3.org/2000/svg','svg');
    icon.setAttribute('viewBox','0 0 24 24');
    icon.setAttribute('aria-hidden','true');
    icon.setAttribute('focusable','false');
    for (const [tag, attrs] of shapes) {
      const glyph = document.createElementNS(icon.namespaceURI,tag);
      for (const [name,value] of Object.entries(attrs)) glyph.setAttribute(name,value);
      icon.append(glyph);
    }
    const count = el('span','hiit-segment-count');
    count.setAttribute('aria-hidden','true');
    control.prepend(icon);
    control.append(count);
    sections.append(control);
    return [key, control, count];
  });
  header.append(sections, toolbar);
  root.append(rows);
  const wods = mountWods(root, current, commit, {onSaved});
  if (wods.hasPendingTimer) mode = 'wod';
  function displayMode() {
    const exercises = mode === 'exercises';
    add.hidden = toolbar.hidden = rows.hidden = !exercises;
    wods.show(!exercises);
    for (const [key, control] of switches)
      control.setAttribute('aria-pressed', String(mode === key));
  }
  function switchMode(next, fromTab = false) {
    if (mode === next) return;
    scrolled.set(mode, content.scrollTop);
    mode = next;
    displayMode();
    content.scrollTop = scrolled.get(mode) ?? 0;
    if (fromTab) slideSegment(sections);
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
      wods.resetTimer();
      search.value = '';
      mode = 'exercises';
      scrolled.clear();
      displayMode();
    }
    const { data, media } = current();
    // Totals belong to the two complete libraries, not the filtered results.
    const counts = {exercises:hiitExercises(data).length,wod:allWods(data).length};
    for (const [key, control, count] of switches) {
      const n = String(counts[key]);
      if (count.textContent !== n) {
        count.textContent = n;
        control.setAttribute('aria-description',n + (key === 'exercises' ? ' 个动作' : ' 个 WOD'));
      }
    }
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
  return { render, openWodPicker:wods.openPicker, showWods:()=>switchMode('wod') };
}
