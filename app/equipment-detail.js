import { el, button, hint, image } from './ui.js';
import {
  check, displayVariant, equipmentUses, freeWeightTitle, freeWeightTypes, newId, parts, pinDefaultUse, remove, title, upsert,
} from './model.js';
import { freeWeightActionTitle } from './query.js';
import { photoURLs } from './photos.js';
import { isCableStation } from './cable-catalog.js';
import { cableDetail } from './cable-detail.js';

const label = (action) => displayVariant(action.variant);
const submitButton = (caption) => Object.assign(el('button', 'primary', caption), { type: 'submit' });

export function equipmentDetail(panel, { id, focusActionId, current, commit, actionFields, equipmentFields, renderGyms, editable }) {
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
    if (mode) {
      const editor = panel.body.querySelector('.inline-equipment-editor');
      editor?.scrollIntoView({ block: 'nearest' });
      if (mode.type === 'delete-equipment') editor?.querySelector('.equipment-delete-cancel')?.focus({ preventScroll: true });
    } else {
      Array.from(panel.body.querySelectorAll('[data-inline-target]'))
        .find((target) => target.dataset.inlineTarget === returnFocus)?.focus({ preventScroll: true });
    }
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

  function confirm(caption, description, fn, {
    cancel = () => change(null, returnFocus), equipment = false,
  } = {}) {
    const back = button('取消', cancel, equipment ? 'accent equipment-delete-cancel' : 'accent');
    const proceed = button('确认' + caption, () => panel.run(fn), 'danger primary');
    // The equipment trigger is on the far right; confirmation is on the left
    // so a repeated tap at the trigger cannot immediately confirm deletion.
    const controls = equipment ? [proceed, back] : [back, proceed];
    return el('div', equipment ? 'inline-equipment-editor equipment-delete-review' : 'inline-equipment-editor',
      el('h4', '', '确认' + caption), hint(description),
      el('div', 'tools inline-equipment-footer', ...controls)
    );
  }

  function render() {
    if (!panel.dialog.open) return;
    const { data, media } = current();
    const eq = data.equipment.find((e) => e.id === id);
    if (!eq) { panel.dialog.close(); return; }
    const allUses = isCableStation(eq) ? [] : equipmentUses(data, eq);
    const focusAction = focusActionId && eq.free_weight ? allUses.find((a) => a.id === focusActionId) : null;
    if (focusActionId && eq.free_weight && !focusAction) { panel.dialog.close(); return; }
    const scroll = panel.dialog.scrollTop;
    const heading = panel.dialog.querySelector('.bar h2');
    if (heading) heading.textContent = focusAction ? freeWeightActionTitle(title(eq), focusAction) : title(eq);
    urls.release();
    lifetime.abort();
    lifetime = new AbortController();
    const formPanel = { ...panel, photoLifetime: lifetime.signal };
    const content = [];
    if (eq.image) content.push(el('div', 'hero equipment-hero', image(urls.get(media.get(eq.image)))));
    if (isCableStation(eq)) {
      content.push(cableDetail(formPanel, { equipment: eq, current, commit, editable: editable && !mode }));
    } else {
      const uses = focusAction ? [focusAction] : allUses;
      const multiple = !focusAction && uses.length > 1;
      const actions = el('div', 'detail-actions equipment-uses');
      if (multiple) actions.append(el('h3', 'uses-title', '用法'));
      uses.forEach((action) => {
        const isDefault = action.id === allUses[0]?.id;
        const named = label(action);
        const part = parts[action.muscle_tags[0]];
        const name = named || (multiple && isDefault ? '基础用法' : '主练 · ' + part);
        const heading = el(multiple ? 'h4' : 'h3', 'use-title', focusAction ? part : name);
        const labels = [];
        if (!focusAction && named && part && !named.includes(part)) labels.push(part);
        else if (!named && multiple && part) labels.push(part);
        if (multiple && isDefault) labels.push('默认');
        if (labels.length) heading.append(' ', el('span', 'use-context', labels.join(' · ')));
        const header = el('div', 'use-line', heading);
        const row = el('section', 'action equipment-use', header);
        const editing = mode?.type === 'edit' && mode.id === action.id;
        if (action.notes?.trim() && !editing) row.append(el('p', 'copy use-note', action.notes));
        if (editing) {
          const edit = actionFields(action, { requireUseName: !isDefault, withClear: true });
          const form = inlineForm('编辑用法', edit.fields, () => save((draft) => {
            pinDefaultUse(draft, id);
            const next = edit.value();
            check(isDefault || label(next), '请填写用法名称');
            upsert(draft.actions, next);
          }));
          row.append(form);
          if (!isDefault) {
            const retire = button('删除用法', () => {
              form.hidden = true;
              const confirmation = confirm('删除用法',
                '「' + name + '」将从可选用法移除，原备注和记录仍会保留。',
                () => save((draft) => remove(draft, 'actions', action.id)),
                { cancel: () => {
                  confirmation.remove();
                  form.hidden = false;
                  retire.focus({ preventScroll: true });
                } }
              );
              row.append(confirmation);
              confirmation.querySelector('button').focus({ preventScroll: true });
              confirmation.scrollIntoView({ block: 'nearest' });
            }, 'quiet-retire danger');
            form.append(retire);
          }
        } else if (editable && !mode) {
          header.append(trigger('编辑用法', 'edit-' + action.id,
            () => change({ type: 'edit', id: action.id }, 'edit-' + action.id), 'quiet-detail-action'));
        }
        actions.append(row);
      });
      if (mode?.type === 'add') {
        const form = actionFields({ id: newId(), equipment_id: id, muscle_tags: uses[0].muscle_tags }, { requireUseName: true });
        actions.append(inlineForm('添加用法', form.fields, () => save((draft) => {
          pinDefaultUse(draft, id);
          const next = form.value();
          check(label(next), '请填写用法名称');
          draft.actions.push(next);
        })));
      } else if (editable && !mode) {
        actions.append(trigger('＋ 添加用法', 'add', () => change({ type: 'add' }, 'add'), 'add-use accent'));
      }
      content.push(actions);
    }
    const secondary = el('div', 'equipment-secondary');
    if (!mode) {
      if (renderGyms) secondary.append(renderGyms({ equipment: eq, data }));
      if (eq.brand || eq.model || eq.free_weight) {
        const metaTitle = el('summary', 'equipment-meta-summary', el('span', '', '器械资料'));
        if (eq.model) metaTitle.append(el('span', 'equipment-model-summary', eq.model));
        metaTitle.append(el('span', 'equipment-meta-chevron'));
        const metadata = el('details', 'equipment-meta', metaTitle);
        metadata.open = metadataOpen;
        if (eq.brand) metadata.append(hint('品牌 · ' + eq.brand));
        if (eq.model) metadata.append(hint('型号 · ' + eq.model));
        if (eq.free_weight) metadata.append(hint('归类 · ' + freeWeightTitle + ' · ' + freeWeightTypes[eq.free_weight]));
        secondary.append(metadata);
      }
      if (editable) {
        secondary.append(el('div', 'tools equipment-management',
          trigger('编辑器械', 'equipment', () => change({ type: 'equipment' }, 'equipment'), 'accent'),
          trigger('删除器械', 'delete-equipment', () => change({ type: 'delete-equipment' }, 'delete-equipment'), 'danger')
        ));
      }
    } else if (mode.type === 'equipment') {
      const form = equipmentFields(formPanel, eq, media.get(eq.image));
      const editor = inlineForm('编辑器械', form.fields, () => save((draft, assets) => {
        const next = form.value(assets);
        const stored = draft.equipment.find((item) => item.id === id);
        if (stored && !next.free_weight) delete stored.free_weight;
        upsert(draft.equipment, next);
      }));
      editor.classList.add('equipment-identity-editor');
      secondary.append(editor);
    } else if (mode.type === 'delete-equipment') {
      const count = data.actions.filter((a) => a.equipment_id === id).length;
      secondary.append(confirm('删除器械', '将删除「' + title(eq) + '」、关联的 ' + count +
        ' 个动作、备注、图片和场馆关联。此操作无法撤销。', () =>
        commit((draft) => remove(draft, 'equipment', id)), { equipment: true }
      ));
    }
    if (secondary.childElementCount) content.push(secondary);
    panel.body.replaceChildren(...content.filter(Boolean));
    panel.dialog.scrollTop = scroll;
  }
  render();
}
