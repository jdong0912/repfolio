import { cableNoteScopes } from './cable-catalog.js';
import { typeIcon } from './catalog-row.js';
import { illustrationSource } from './illustration-registry.js';
import { button, el, field, hint, image, input, submit } from './ui.js';
import { actionTarget, catalogHistory, saveWorkoutNote, workoutNoteFields, workoutNotes } from './workout-model.js';
import { catalogTypes, parts, title } from './model.js';

export const historyDate = (date, withYear = false) => {
  const [year, month, day] = date.split('-').map(Number);
  return (withYear ? year + ' 年 ' : '') + month + ' 月 ' + day + ' 日';
};

// One read-only renderer for both entry points. Keep the reference session filter
// in the model: the catalog has no "current session" and includes the latest sets.
export function historyList(events) {
  if (!events.length) return hint('还没有已完成的历史组。');
  const items = el('div', 'workout-history-list action-history-list');
  for (const { workout, sets } of events) {
    const date = historyDate(workout.date, true);
    const list = el('ol', 'workout-history-sets');
    list.setAttribute('aria-label', date + '已完成的组');
    list.setAttribute('role', 'list'); // Keep list semantics in WebKit with list-style:none.
    for (const s of sets) {
      const result = s.weight === null
        ? el('b', 'history-result', String(s.reps), ' ', el('span', 'history-unit', '次'))
        : el('b', 'history-result', String(s.weight), ' ', el('span', 'history-unit', s.unit), ' ',
          el('span', 'history-times', '×'), ' ', String(s.reps));
      const tile = el('li', 'workout-history-set');
      if (s.warmup) tile.append(el('small', 'warmup', '热身'));
      tile.append(result);
      list.append(tile);
    }
    items.append(el('article', 'workout-history-item',
      el('div','workout-history-heading',el('b','',date),
        workout.gym_name ? el('span','workout-gym-badge',workout.gym_name) : ''), list));
  }
  return items;
}

function notePanel(notes, title = '用法备注', clamp = true) {
  const section = el('section','workout-detail-section history-note-panel',
    el('div','history-section-title',el('h3','',title)));
  if (!notes?.trim()) { section.append(hint('暂无备注')); return section; }
  const p = el('p','workout-note',notes);
  section.append(p);
  if (!clamp) return section;
  // Decide from the actual three-line box at its mounted width; never trim or
  // change stored text, and do not offer a dead "more" on a one-line note.
  p.classList.add('history-note-preview');
  const toggle = button('展开备注', () => {
    const expand = toggle.getAttribute('aria-expanded') !== 'true';
    p.classList.toggle('history-note-preview', !expand);
    toggle.setAttribute('aria-expanded', String(expand));
    toggle.textContent = expand ? '收起备注' : '展开备注';
  },'history-note-toggle');
  toggle.setAttribute('aria-expanded','false');
  toggle.hidden = true;
  section.append(toggle);
  requestAnimationFrame(() => {
    if (p.isConnected) toggle.hidden = p.scrollHeight <= p.clientHeight + 1;
  });
  return section;
}

export function cableNotePanels(data, target) {
  const { station, shared } = cableNoteScopes(data, target.equipment_id, target.cable_definition_id);
  const panels = [];
  if (station.trim()) panels.push(notePanel(station, '本器械备注'));
  if (shared.trim()) panels.push(notePanel(shared, '通用备注'));
  return panels.length ? panels : [notePanel('')];
}

// The workout is not re-rendered. A protected editor replaces the contents
// of this same native sheet, then returns to the very same history rows.
export function workoutNotePanels(panel, current, entry, write) {
  return workoutNoteFields(current().data, entry).map(({key, label, value, editable}) => {
    let section = notePanel(value, label, key !== 'use');
    if (!editable) return section;
    const edit = button('编辑', () => {
      const control = input(label, value, 'textarea');
      control.name = 'notes';
      control.rows = 4;
      const original = control.value; // Textareas normalize legacy CRLF on read.
      const back = panel.replace('编辑' + label, hint([entry.name, entry.use].filter(Boolean).join(' · ')), null, edit);
      submit(panel, [field(label, control)], async () => {
        const next = control.value;
        if (next !== original) {
          await write(data => saveWorkoutNote(data, entry, key, value, next));
          value = workoutNoteFields(current().data, entry).find(f => f.key === key).value;
        }
        back();
        const updated = notePanel(value, label, key !== 'use');
        updated.firstElementChild.append(edit);
        section.replaceWith(updated);
        section = updated;
        // panel.run releases inert only after this handler completes.
        requestAnimationFrame(() => { if (edit.isConnected && panel.dialog.open) edit.focus({ preventScroll:true }); });
      });
      control.focus({preventScroll:true});
    }, 'accent workout-note-edit');
    edit.setAttribute('aria-label', '编辑' + label);
    section.firstElementChild.append(edit);
    return section;
  });
}

export function actionHistoryTrigger(panel, current, equipment, action, name, heading = null, src = null) {
  const control = button('', () => {
    const target = actionTarget({equipment},action), {data} = current();
    const cable = !!target.cable_definition_id;
    const caption = [equipment ? title(equipment) : (action.type !== 'other' ? catalogTypes[action.type] : ''),
      parts[action.muscle_tags[0]]].filter(Boolean).join(' · ');
    const picture = image(src || typeIcon(equipment?.type ?? action.type));
    if (!equipment && src && src === illustrationSource(action.illustration_key)) picture.classList.add('catalog-illustration');
    const view = el('div','catalog-action-history',
      el('header','history-identity', picture,
        el('div','', el('h3','',name), el('span','',caption))),
      ...(cable ? cableNotePanels(data,target) : [notePanel(workoutNotes(data,target))]),
      el('section','workout-detail-section',el('h3','',cable ? '这台器械的历史' : '动作历史'),
        historyList(catalogHistory(data,target))));
    panel.replace('历史与备注',view,null,control,{ backLabel:'返回', backdrop:'view' });
  },heading ? 'history-action-link' : 'standalone-history-link');
  control.setAttribute('aria-label','查看' + name + '的历史与备注');
  if (heading) {
    // Preserve the existing heading's accessible name (muscle and default
    // state included) independently of its new interactive child.
    heading.setAttribute('aria-label',heading.textContent.trim());
    const identity = el('span','history-action-name',...heading.childNodes);
    const chevron = el('span','history-action-chevron');
    chevron.setAttribute('aria-hidden','true');
    control.append(identity,chevron);
    heading.replaceChildren(control);
  } else control.textContent = '历史与备注 ›';
  return control;
}
