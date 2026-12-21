import { el, sheet, button, input, field, hint, submit, confirmChange } from './ui.js';
import { displayVariant, freeWeightTitle, freeWeightTypes, remove, parts, newId, upsert } from './model.js';
import { isCableStation } from './cable-catalog.js';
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

function actionFields(action, { free = false, requireUseName = false, withClear = false } = {}) {
  const label = free ? '动作名称' : requireUseName ? '用法名称' : '动作变式（可选）';
  const name = input(label, free ? action.name : action.variant);
  if (!free) name.placeholder = '如正握、对握';
  if (requireUseName) name.required = true;
  const core = actionCoreFields(action, { withClear });
  return {
    fields: [field(label, name), ...core.fields],
    value() {
      const fields = core.value();
      if (withClear) {
        // A note-only edit must not rewrite a name or materialize absent
        // optional fields in a legacy backup just because the form shows them.
        const next = { ...action };
        if (name.value !== (action.variant ?? '')) next.variant = name.value.trim() || null;
        if (fields.notes !== (action.notes ?? '')) next.notes = fields.notes;
        if (fields.muscle_tags[0] !== action.muscle_tags[0]) next.muscle_tags = fields.muscle_tags;
        return next;
      }
      return {
        ...action,
        ...(free ? { name: name.value.trim() } : { variant: name.value.trim() || null }),
        ...fields,
      };
    },
  };
}

function equipmentFields(panel, eq, existingFile, creating = false) {
  const brand = input('品牌', eq.brand),
    name = input('器械名称', eq.name),
    model = input('型号', eq.model);
  if (creating) name.required = true;
  const category = input('器械归类', '', 'select');
  category.add(new Option('不归类', ''));
  for (const [key, label] of Object.entries(freeWeightTypes))
    category.add(new Option(freeWeightTitle + ' · ' + label, key));
  category.value = eq.free_weight ?? '';
  category.disabled = isCableStation(eq);
  const categoryField = field('归类（可选）', category);
  const photo = photoField(panel, eq.image, existingFile, '器械图片（可选）', '选择图片', { equipment: true });
  return {
    name, category, categoryField,
    fields: [
      field('器械名称', name),
      field('品牌（可选）', brand),
      field('型号（可选）', model),
      ...(!category.disabled ? [categoryField] : []),
      photo.control,
    ],
    value(media) {
      const next = {
        ...eq,
        brand: brand.value.trim(),
        name: name.value.trim(),
        model: model.value.trim(),
        image: photo.save(media),
      };
      if (!category.disabled && category.value) next.free_weight = category.value;
      else delete next.free_weight;
      return next;
    },
  };
}

export function editors({ current, commit, commitLinks }) {
  function createForm() {
    const p = sheet('新建器械');
    p.dialog.classList.add('create-sheet');
    const typeGroup = el('fieldset', 'create-types', el('legend', 'create-type-title', '类型'));
    const typeRow = el('div', 'create-type-row');
    typeGroup.append(typeRow);
    for (const [value, caption] of [['equipment', '器械'], ['cable', 'Cable Station'], ['free', '动作']]) {
      const radio = el('input');
      radio.type = 'radio';
      radio.name = 'equipmentType';
      radio.value = value;
      radio.checked = value === 'equipment';
      radio.onchange = () => syncMode(value);
      typeRow.append(el('label', 'create-type', radio, el('span', '', caption)));
    }

    const eq = { id: newId() };
    const actionId = newId();
    const equipment = equipmentFields(p, eq, undefined, true);
    const equipmentGroup = el('fieldset', 'create-group',
      el('legend', '', '器械资料'),
      ...equipment.fields
    );
    const freeName = input('动作名称');
    freeName.required = true;
    const freeGroup = el('fieldset', 'create-group',
      el('legend', '', '动作资料'),
      field('动作名称', freeName)
    );
    const core = actionCoreFields({}, { requireSelection: true });
    const usualAction = el('fieldset', 'create-core', ...core.fields);
    const prompt = hint('名称和主力部位为必填项。');
    const nameDrafts = { equipment: '', cable: 'Cable Station' };
    let active = 'equipment';

    function syncMode(next) {
      if (active !== 'free') nameDrafts[active] = equipment.name.value;
      active = next;
      if (active !== 'free') equipment.name.value = nameDrafts[active];
      const free = active === 'free', cable = active === 'cable';
      p.heading.textContent = free ? '新建动作' : cable ? '新建 Cable Station' : '新建器械';
      prompt.textContent = cable ? '名称为必填项。' : '名称和主力部位为必填项。';
      equipment.categoryField.hidden = equipment.category.disabled = active !== 'equipment';
      equipmentGroup.hidden = equipmentGroup.disabled = free;
      freeGroup.hidden = freeGroup.disabled = !free;
      usualAction.hidden = usualAction.disabled = cable;
      p.dialog.querySelector('.error').textContent = '';
    }
    const form = submit(p, [
      typeGroup, prompt, equipmentGroup, freeGroup, usualAction,
    ], () => commit((data, media) => {
      if (active === 'cable') {
        data.equipment.push({ ...equipment.value(media), cable_station: true });
        return;
      }
      const common = { id: actionId, ...core.value() };
      if (active === 'free') {
        data.actions.push({
          ...common, equipment_id: null, name: freeName.value.trim(),
        });
      } else {
        data.equipment.push({ ...equipment.value(media), default_action_id: actionId });
        data.actions.push({
          ...common, equipment_id: eq.id, variant: null,
        });
      }
    }, true));
    form.setAttribute('aria-labelledby', p.dialog.getAttribute('aria-labelledby'));
    for (const control of form.querySelectorAll('input, textarea, select')) {
      if (!control.name) control.name = control.getAttribute('aria-label');
    }
    syncMode('equipment');
  }

  function actionForm(action) {
    const p = sheet('编辑动作');
    const form = actionFields(action, { free: true });
    submit(p, form.fields, () =>
      commit((data) => upsert(data.actions, form.value()))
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

  function renderDetail({ equipment: eq, actions, label, directAction }, editable) {
    const p = sheet(label, '关闭');
    if (eq) {
      equipmentDetail(p, {
        id: eq.id, focusActionId: directAction ? actions[0].id : undefined, current, commit, actionFields, equipmentFields, editable,
        renderGyms({ equipment }) {
          return equipmentGymAssociation(p, { current, commitLinks, equipmentId: equipment.id, editable });
        },
      });
      return;
    }
    const actionGroups = el('div', 'detail-actions');
    p.body.append(actionGroups);
    for (const a of actions) {
      const variant = displayVariant(a.variant) || '动作';
      const section = el('section', 'action', el('h3', '', variant + ' · ' + parts[a.muscle_tags[0]]));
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
                '删除「' + (displayVariant(a.variant) || label) + '」及其备注和附属资料？',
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
