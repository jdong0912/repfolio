import { el, sheet, button, input, field, hint, submit, confirmChange, image } from './ui.js';
import { displayVariant, remove, parts, newId, upsert } from './model.js';
import { photoURLs } from './photos.js';
import { photoField } from './photo-field.js';
import { equipmentDetail } from './equipment-detail.js';
import { equipmentGymAssociation } from './link-picker.js';

function actionCoreFields(action, { withClear = false, requireSelection = false } = {}) {
  const part = input('主力部位', '', 'select');
  if (requireSelection) {
    const placeholder = new Option('选择主力部位', '');
    placeholder.disabled = true;
    part.add(placeholder);
    part.required = true;
  }
  for (const [id, text] of Object.entries(parts)) part.add(new Option(text, id));
  part.value = action.muscle_tags?.[0] || (requireSelection ? '' : 'chest');
  const notes = input('动作备注', action.notes, 'textarea');
  notes.placeholder = '座椅高度、靠背角度或动作体会';
  const fields = [field('主力部位', part), field('动作备注', notes)];
  if (withClear && action.notes) {
    fields.push(button('清空备注', () => {
      notes.value = '';
      notes.focus({ preventScroll: true });
    }, 'quiet-clear'));
  }
  return {
    fields,
    value() { return { notes: notes.value, muscle_tags: [part.value] }; },
  };
}

function actionFields(panel, action, free = false, existingFile, requireUseName = false, withClear = false) {
  const label = free ? '动作名称' : requireUseName ? '用法名称' : '动作变式（可选）';
  const name = input(label, free ? action.name : action.variant);
  if (!free) name.placeholder = '如正握、对握';
  if (requireUseName) name.required = true;
  const core = actionCoreFields(action, { withClear });
  const photo = photoField(panel, action.thumbnail, existingFile);
  return {
    fields: [field(label, name), ...core.fields, photo.control],
    value(media) {
      const fields = core.value();
      const thumbnail = photo.save(media);
      if (withClear) {
        // A note-only edit must not rewrite a name or materialize absent
        // optional fields in a legacy backup just because the form shows them.
        const next = { ...action };
        if (name.value !== (action.variant ?? '')) next.variant = name.value.trim() || null;
        if (fields.notes !== (action.notes ?? '')) next.notes = fields.notes;
        if (fields.muscle_tags[0] !== action.muscle_tags[0]) next.muscle_tags = fields.muscle_tags;
        if (thumbnail !== (action.thumbnail ?? null)) next.thumbnail = thumbnail;
        return next;
      }
      return {
        ...action,
        ...(free ? { name: name.value.trim() } : { variant: name.value.trim() || null }),
        ...fields,
        thumbnail,
      };
    },
  };
}

function equipmentFields(panel, eq, existingFile, creating = false) {
  const brand = input('品牌', eq.brand),
    name = input('器械名称', eq.name),
    model = input('型号', eq.model);
  if (creating) name.required = true;
  const photo = creating
    ? photoField(panel, eq.image, existingFile, '器械图片（可选）', '选择器械图片')
    : photoField(panel, eq.image, existingFile);
  return {
    fields: [
      field('器械名称', name),
      field('品牌（可选）', brand),
      field('型号（可选）', model),
      photo.control,
    ],
    value(media) {
      return {
        ...eq,
        brand: brand.value.trim(),
        name: name.value.trim(),
        model: model.value.trim(),
        image: photo.save(media),
      };
    },
  };
}

export function editors({ current, commit, commitLinks }) {
  function createForm() {
    const p = sheet('新建器械');
    p.dialog.classList.add('create-sheet');
    const toggle = el('input');
    toggle.type = 'checkbox';
    toggle.name = 'withoutEquipment';
    toggle.id = 'create-without-equipment';
    const toggleLabel = el('label', 'check create-toggle', toggle, '无器械');
    toggleLabel.htmlFor = toggle.id;

    const eq = { id: newId() };
    const actionId = newId();
    const equipment = equipmentFields(p, eq, undefined, true);
    const equipmentGroup = el('fieldset', 'create-group',
      el('legend', '', '器械资料'),
      ...equipment.fields
    );
    const freeName = input('动作名称');
    freeName.required = true;
    const freePhoto = photoField(p, null, undefined, '动作图片（可选）', '选择动作图片');
    const freeGroup = el('fieldset', 'create-group',
      el('legend', '', '动作资料'),
      field('动作名称', freeName),
      freePhoto.control
    );
    const core = actionCoreFields({}, { requireSelection: true });
    function syncMode() {
      const free = toggle.checked;
      p.heading.textContent = free ? '新建无器械动作' : '新建器械';
      equipmentGroup.hidden = equipmentGroup.disabled = free;
      freeGroup.hidden = freeGroup.disabled = !free;
      // Common controls never move or reset. Both mode-specific drafts stay in the DOM.
      p.dialog.querySelector('.error').textContent = '';
    }
    toggle.onchange = syncMode;
    const form = submit(p, [
      toggleLabel, hint('名称和主力部位为必填项。'), equipmentGroup, freeGroup, ...core.fields,
    ], () => commit((data, media) => {
      const common = { id: actionId, ...core.value() };
      if (toggle.checked) {
        data.actions.push({
          ...common, equipment_id: null, name: freeName.value.trim(), thumbnail: freePhoto.save(media),
        });
      } else {
        data.equipment.push({ ...equipment.value(media), default_action_id: actionId });
        data.actions.push({
          ...common, equipment_id: eq.id, variant: null, thumbnail: null,
        });
      }
    }, true));
    form.setAttribute('aria-labelledby', p.dialog.getAttribute('aria-labelledby'));
    // Use field names for semantics; persistence still uses the existing explicit model validator.
    for (const control of form.querySelectorAll('input, textarea, select')) {
      if (!control.name) control.name = control.getAttribute('aria-label');
    }
    syncMode();
  }

  function actionForm(action) {
    const p = sheet('编辑动作');
    const form = actionFields(p, action, true, current().media.get(action.thumbnail));
    submit(p, form.fields, () =>
      commit((data, media) => {
        const next = form.value(media);
        upsert(data.actions, next);
      })
    );
  }

  function noteForm(action, label) {
    const p = sheet(action.notes ? '编辑备注' : '添加备注');
    const notes = input('动作备注', action.notes, 'textarea');
    notes.rows = 7;
    p.body.append(hint(label));
    const clear = button(
      '清空备注',
      () => {
        notes.value = '';
        notes.focus({ preventScroll: true });
      },
      'danger'
    );
    submit(p, [field('动作备注', notes), clear], () =>
      commit((data) => {
        upsert(data.actions, { id: action.id, notes: notes.value });
      })
    );
    notes.focus({ preventScroll: true });
  }

  function renderDetail({ equipment: eq, actions, label }, editable) {
    const p = sheet(label, '关闭');
    if (eq) {
      equipmentDetail(p, {
        id: eq.id, current, commit, actionFields, equipmentFields, editable,
        renderGyms({ equipment }) {
          return equipmentGymAssociation(p, { current, commitLinks, equipmentId: equipment.id, editable });
        },
      });
      return;
    }
    const { media } = current();
    const urls = photoURLs();
    p.dialog.addEventListener('close', () => urls.release(), { once: true });
    const actionGroups = el('div', 'detail-actions');
    p.body.append(actionGroups);
    for (const a of actions) {
      const variant = displayVariant(a.variant) || '动作';
      const section = el('section', 'action', el('h3', '', variant + ' · ' + parts[a.muscle_tags[0]]));
      if (a.thumbnail)
        section.append(el('div', 'preview', image(urls.get(media.get(a.thumbnail)))));
      section.append(
        el('h4', '', '动作备注'),
        el('p', a.notes ? 'copy' : 'hint', a.notes || '暂无备注')
      );
      if (!editable) {
        actionGroups.append(section);
        continue;
      }
      const buttons = el(
        'div',
        'tools',
        button(
          a.notes ? '编辑备注' : '添加备注',
          () => noteForm(a, [label, displayVariant(a.variant)].filter(Boolean).join(' · ')),
          'accent'
        ),
        button('编辑动作', () => actionForm(a))
      );
      buttons.append(
          button(
            '删除动作',
            () =>
              confirmChange(
                '删除「' + (displayVariant(a.variant) || label) + '」及该动作的备注和专属图片？',
                '删除动作',
                () => commit((d) => remove(d, 'actions', a.id))
              ),
            'danger'
          )
      );
      section.append(buttons);
      actionGroups.append(section);
    }
  }

  return {
    detail: (row) => renderDetail(row, true),
    inspectEquipment: (row) => renderDetail(row, false),
    createForm,
  };
}
