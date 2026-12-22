import { actionHistoryTrigger } from './action-history.js';
import { cableUses } from './cable-catalog.js';
import { addCableDefinition, newId, parts, setCableMetadata } from './model.js';
import { actionImage, photoField } from './photo-field.js';
import { photoURLs } from './photos.js';
import { button, el, field, hint, input } from './ui.js';

export function cableDetail(panel, { equipment, current, commit, editable }) {
  const view = el('div', 'detail-actions cable-directory');
  let editing = '';
  const controls = new Map();
  const addKey = Symbol('add');
  const urls = photoURLs();
  let lifetime = new AbortController();
  const destroy = () => {
    urls.release();
    lifetime.abort();
  };
  panel.photoLifetime.addEventListener('abort', destroy, { once: true });
  const actionPhoto = (key) => photoField({ ...panel, photoLifetime: lifetime.signal },
    key, current().media.get(key), '动作图片（可选）', '选择图片', {
      styled: true, name: 'actionPhoto',
    });

  function change(next, previous = '') {
    editing = next;
    panel.dialog.querySelector('.error').textContent = '';
    render();
    if (next) view.querySelector('form')?.scrollIntoView({ block: 'nearest' });
    else controls.get(previous)?.focus({ preventScroll: true });
  }

  function inlineForm(title, fields, submitLabel, mutate, key) {
    const submit = button(submitLabel, null, 'primary');
    submit.type = 'submit';
    const heading = Object.assign(el('h4', '', title), { id: 'cable-form-' + newId() });
    const form = el('form', 'inline-equipment-editor', heading, ...fields,
      el('div', 'tools inline-equipment-footer',
        button('取消', () => change('', key), 'accent'), submit));
    form.setAttribute('aria-labelledby', heading.id);
    form.onsubmit = (event) => {
      event.preventDefault();
      panel.run(async () => {
        await commit(mutate, false, true);
        change('', key);
      });
    };
    return form;
  }

  function addition() {
    const name = input('用法名称');
    name.name = 'name';
    name.required = true;
    name.maxLength = 96;
    const part = input('主力部位', '', 'select');
    part.name = 'part';
    const placeholder = new Option('选择主力部位', '');
    placeholder.disabled = true;
    part.add(placeholder);
    for (const [id, label] of Object.entries(parts)) part.add(new Option(label, id));
    part.value = '';
    part.required = true;
    const photo = actionPhoto();
    return inlineForm('新建目录用法', [
      hint('此动作会加入所有 Cable Station。'), field('用法名称', name), field('主力部位', part), photo.control,
    ], '加入目录', (data, media) => {
      const id = newId();
      addCableDefinition(data, { id, name: name.value, part: part.value });
      setCableMetadata(data, id, { notes: '', image: photo.save(media) });
    }, addKey);
  }

  function actionRow(action) {
    const key = action.cable_definition_id;
    const label = '编辑动作';
    const heading = el('h4', 'use-title', action.variant, ' ',
      el('span', 'use-context', parts[action.muscle_tags[0]]));
    if (editable && !editing) actionHistoryTrigger(panel,current,equipment,action,action.variant,heading,
      urls.get(current().media.get(action.image || equipment.image)));
    const header = el('div', 'use-line', heading);
    const row = el('section', 'action equipment-use', header);
    if (editing !== key && action.image) row.append(actionImage(urls.get(current().media.get(action.image))));
    if (editing !== key && action.notes.trim()) row.append(el('p', 'copy use-note', action.notes));
    if (editing === key) {
      const notes = input('动作备注', action.notes, 'textarea');
      notes.name = 'notes';
      notes.placeholder = '座椅高度、靠背角度或动作体会';
      const photo = actionPhoto(action.image);
      const fields = [hint('备注和动作图片在所有 Cable Station 共享。'), field('动作备注', notes), photo.control];
      if (action.notes) fields.push(button('清空备注', () => {
        notes.value = '';
        notes.focus({ preventScroll: true });
      }, 'quiet-clear'));
      row.append(inlineForm(label, fields, '保存',
        (data, media) => setCableMetadata(data, key, { notes: notes.value, image: photo.save(media) }), key));
    } else if (editable && !editing) {
      const edit = button(label, () => change(key), 'quiet-detail-action');
      controls.set(key, edit);
      header.append(edit);
    }
    return row;
  }

  function render() {
    destroy();
    lifetime = new AbortController();
    controls.clear();
    const groups = new Map();
    for (const action of cableUses(current().data, equipment)) {
      if (!groups.has(action.group)) groups.set(action.group, []);
      groups.get(action.group).push(action);
    }
    const sections = [...groups].map(([group, actions]) =>
      el('section', 'cable-section', el('h3', 'cable-group-title', group), ...actions.map(actionRow)));
    if (editable && editing === addKey) sections.push(addition());
    else if (editable && !editing) {
      const add = button('添加动作', () => change(addKey), 'accent cable-directory-add');
      controls.set(addKey, add);
      sections.push(add);
    }
    view.replaceChildren(...sections);
  }
  render();
  return view;
}
