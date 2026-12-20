import { el, button, input, field, hint, image } from './ui.js';
import { check, displayVariant, equipmentUses, newId, parts, pinDefaultUse, remove, title, upsert } from './model.js';
import { photoURLs } from './photos.js';

const label = (action) => displayVariant(action.variant);
const submitButton = (caption) => Object.assign(el('button', 'primary', caption), { type: 'submit' });

export function equipmentDetail(panel, { id, current, commit, actionFields, equipmentFields, renderGyms }) {
  panel.dialog.classList.add('equipment-detail');
  const urls = photoURLs();
  let lifetime = new AbortController();
  let mode = null, metadataOpen = false, returnFocus = '';
  panel.dialog.addEventListener('close', () => {
    urls.release();
    lifetime.abort();
  }, { once: true });

  function change(next, key) {
    // Native toggle events may be coalesced. Capture the live disclosure
    // state before rebuilding its controls so an immediate Cancel restores it.
    metadataOpen = panel.body.querySelector('details.equipment-meta')?.open ?? metadataOpen;
    mode = next;
    returnFocus = key;
    render();
    if (mode) panel.body.querySelector('.inline-equipment-editor')?.scrollIntoView({ block: 'nearest' });
    else Array.from(panel.body.querySelectorAll('[data-inline-target]'))
      .find((target) => target.dataset.inlineTarget === returnFocus)?.focus({ preventScroll: true });
  }

  async function save(mutate) {
    await commit(mutate, false, true);
    change(null, returnFocus);
  }

  function trigger(caption, key, handler, cls) {
    const control = button(caption, handler, cls);
    control.dataset.inlineTarget = key;
    return control;
  }

  function inlineForm(caption, fields, fn) {
    const form = el('form', 'inline-equipment-editor',
      el('h4', '', caption), ...fields,
      el('div', 'tools inline-equipment-footer',
        button('取消', () => change(null, returnFocus), 'accent'), submitButton('保存')
      )
    );
    form.onsubmit = (event) => {
      event.preventDefault();
      panel.run(fn);
    };
    return form;
  }

  function confirm(caption, description, fn) {
    return el('div', 'inline-equipment-editor',
      el('h4', '', '确认' + caption), hint(description),
      el('div', 'tools inline-equipment-footer',
        button('取消', () => change(null, returnFocus), 'accent'),
        button('确认' + caption, () => panel.run(fn), 'danger primary')
      )
    );
  }

  function render() {
    if (!panel.dialog.open) return;
    const { data, media } = current();
    const eq = data.equipment.find((e) => e.id === id);
    if (!eq) { panel.dialog.close(); return; }
    const scroll = panel.dialog.scrollTop;
    const heading = panel.dialog.querySelector('.bar h2');
    if (heading) heading.textContent = title(eq);
    urls.release();
    lifetime.abort();
    lifetime = new AbortController();
    const formPanel = { ...panel, photoLifetime: lifetime.signal };
    const content = [];
    if (eq.image) content.push(el('div', 'hero', image(urls.get(media.get(eq.image)))));
    const uses = equipmentUses(data, eq);
    const actions = el('div', 'detail-actions');
    actions.append(el('h3', 'uses-title', '训练用法'));
    uses.forEach((action, i) => {
      const isDefault = i === 0;
      const name = label(action) || (isDefault ? '默认用法' : '用法');
      const header = el('h4', 'use-title', name, el('span', 'use-part', parts[action.muscle_tags[0]]));
      if (isDefault && label(action)) header.append(el('span', 'default-use-marker', '默认'));
      const row = el('section', 'action', header);
      if (action.thumbnail) row.append(el('div', 'preview', image(urls.get(media.get(action.thumbnail)))));
      row.append(el('h4', 'use-note-label', '动作备注'), el('p', action.notes ? 'copy' : 'hint', action.notes || '暂无备注'));
      const selected = mode?.id === action.id ? mode.type : null;
      if (selected === 'note') {
        const notes = input('动作备注', action.notes, 'textarea');
        notes.rows = 4;
        row.append(inlineForm(action.notes ? '编辑备注' : '添加备注', [
          field('动作备注', notes),
          button('清空备注', () => { notes.value = ''; notes.focus({ preventScroll: true }); }, 'danger'),
        ], () => save((draft) => {
          pinDefaultUse(draft, id);
          upsert(draft.actions, { id: action.id, notes: notes.value });
        })));
      } else if (selected === 'edit') {
        const edit = actionFields(formPanel, action, false, media.get(action.thumbnail), !isDefault);
        row.append(inlineForm('编辑用法', edit.fields, () => save((draft, assets) => {
          pinDefaultUse(draft, id);
          const next = edit.value(assets);
          check(isDefault || label(next), '请填写用法名称');
          upsert(draft.actions, next);
        })));
      } else if (selected === 'retire') {
        row.append(confirm('删除动作', '「' + name + '」将从可选用法移除，原 ID、备注和图片继续保留在备份中。', () =>
          save((draft) => remove(draft, 'actions', action.id))
        ));
      } else if (!mode) {
        const controls = el('div', 'tools',
          trigger(action.notes ? '编辑备注' : '添加备注', 'note-' + action.id,
            () => change({ type: 'note', id: action.id }, 'note-' + action.id), 'accent'),
          trigger('编辑动作', 'edit-' + action.id,
            () => change({ type: 'edit', id: action.id }, 'edit-' + action.id))
        );
        if (!isDefault) controls.append(trigger('删除动作', 'retire-' + action.id,
          () => change({ type: 'retire', id: action.id }, 'retire-' + action.id), 'danger'));
        row.append(controls);
      }
      actions.append(row);
    });
    if (mode?.type === 'add') {
      const form = actionFields(formPanel, { id: newId(), equipment_id: id, muscle_tags: uses[0].muscle_tags }, false, undefined, true);
      actions.append(inlineForm('添加用法', form.fields, () => save((draft, assets) => {
        pinDefaultUse(draft, id);
        const next = form.value(assets);
        check(label(next), '请填写用法名称');
        draft.actions.push(next);
      })));
    } else if (!mode) {
      actions.append(trigger('＋ 添加用法', 'add', () => change({ type: 'add' }, 'add'), 'add-use accent'));
    }
    content.push(actions);
    if (!mode && renderGyms) content.push(renderGyms({ equipment: eq, data }));
    const metadata = el('details', 'equipment-meta', el('summary', '', '器械资料'));
    metadata.open = metadataOpen || ['equipment', 'delete-equipment'].includes(mode?.type);
    if (eq.brand) metadata.append(hint('品牌 · ' + eq.brand));
    if (eq.model) metadata.append(hint('型号 · ' + eq.model));
    if (mode?.type === 'equipment') {
      const form = equipmentFields(formPanel, eq, media.get(eq.image));
      metadata.append(inlineForm('编辑器械', form.fields, () =>
        save((draft, assets) => upsert(draft.equipment, form.value(assets)))
      ));
    } else if (mode?.type === 'delete-equipment') {
      const count = data.actions.filter((a) => a.equipment_id === id).length;
      metadata.append(confirm('删除器械', '将删除「' + title(eq) + '」、关联的 ' + count +
        ' 个动作、备注、图片和场馆关联。此操作无法撤销。', () =>
        commit((draft) => remove(draft, 'equipment', id))
      ));
    } else if (!mode) {
      metadata.append(el('div', 'tools',
        trigger('编辑器械', 'equipment', () => change({ type: 'equipment' }, 'equipment'), 'accent'),
        trigger('删除器械', 'delete-equipment', () => change({ type: 'delete-equipment' }, 'delete-equipment'), 'danger')
      ));
    }
    content.push(metadata);
    panel.body.replaceChildren(...content.filter(Boolean));
    panel.dialog.scrollTop = scroll;
  }
  render();
}
