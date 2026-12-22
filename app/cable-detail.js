import { actionHistoryTrigger } from './action-history.js';
import { cableNoteScopes, cableUses, genericCableStation, normalizeCableName } from './cable-catalog.js';
import { addCableDefinition, newId, parts, setCableNotes, setCableStationNotes } from './model.js';
import { button, el, field, hint, input } from './ui.js';

export function cableDetail(panel, { equipment, current, commit, editable, stationImage }) {
  const view = el('div', 'detail-actions cable-directory');
  let editing = '';
  const controls = new Map();
  const addKey = Symbol('add');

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
    return inlineForm('新建目录用法', [
      hint('此动作会加入所有 Cable Station。'), field('用法名称', name), field('主力部位', part),
    ], '加入目录', (data) => {
      const id = newId();
      addCableDefinition(data, { id, name: name.value, part: part.value });
    }, addKey);
  }

  function actionRow(action, presetNames) {
    const key = action.cable_definition_id;
    const label = '编辑动作';
    const heading = el('h4', 'use-title', action.variant);
    // Old backups may contain a distinct custom use that shares a preset's name.
    const legacyTwin = !action.isPreset && presetNames.has(normalizeCableName(action.variant));
    if (legacyTwin) heading.append(' ', el('span', 'use-context', '自建'));
    if (editable && !editing) {
      const history = actionHistoryTrigger(panel,current,equipment,action,action.variant,heading,stationImage);
      if (legacyTwin) history.setAttribute('aria-label', '查看' + action.variant + '（自建）的历史与备注');
    }
    const header = el('div', 'use-line', heading);
    const row = el('section', 'action equipment-use', header);
    const concrete = equipment.id !== genericCableStation.id;
    const scopes = cableNoteScopes(current().data, equipment.id, key);
    if (editing !== key) {
      for (const [scope, text] of [['本器械备注', scopes.station], ['通用备注', scopes.shared]]) {
        if (text.trim()) row.append(el('p', 'copy use-note',
          el('small', 'cable-note-scope', scope + ' · '), el('span', '', text)));
      }
    }
    if (editing === key) {
      const fields = [];
      function noteField(label, value, placeholder) {
        const box = input(label, value, 'textarea');
        box.rows = 2;
        box.placeholder = placeholder;
        fields.push(field(label, box));
        if (value) fields.push(button('清空' + label, () => {
          box.value = '';
          box.focus({ preventScroll: true });
        }, 'quiet-clear'));
        return box;
      }
      const station = concrete && noteField('本器械备注', scopes.station, '仅这台绳索架，例如滑轮调到第几格');
      const shared = noteField('通用备注', scopes.shared, '所有绳索架共用，例如发力提示');
      // Textareas normalize CRLF to LF. Editing the other scope must never
      // rewrite byte-for-byte legacy notes merely by opening this form.
      const originalStation = station && station.value, originalShared = shared.value;
      row.append(inlineForm(label, fields, '保存', (data) => {
        if (station && station.value !== originalStation) setCableStationNotes(data, equipment.id, key, station.value);
        if (shared.value !== originalShared) setCableNotes(data, key, shared.value);
      }, key));
    } else if (editable && !editing) {
      const edit = button(label, () => change(key), 'quiet-detail-action');
      controls.set(key, edit);
      header.append(edit);
    }
    return row;
  }

  function render() {
    controls.clear();
    const directory = cableUses(current().data, equipment);
    const presetNames = new Set(directory.filter(action => action.isPreset)
      .map(action => normalizeCableName(action.variant)));
    const groups = new Map(Object.keys(parts).map(part => [part, []]));
    for (const action of directory) groups.get(action.muscle_tags[0]).push(action);
    const sections = [];
    for (const [part, actions] of groups) {
      if (actions.length) sections.push(el('section', 'cable-section',
        el('h3', 'cable-group-title', parts[part]), ...actions.map(action => actionRow(action, presetNames))));
    }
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
