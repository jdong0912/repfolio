import { el, sheet, button, input, field, hint, submit, confirmChange, image } from './ui.js';
import { title, gymTitle, displayVariant, remove, parts, newId, upsert, linkGyms } from './model.js';
import { photoSelection, photoURLs } from './photos.js';

function photoField(panel, current, existingFile, label = '图片（可选）', pickerLabel = '选择图片') {
  const picker = input(pickerLabel);
  picker.type = 'file';
  picker.accept = 'image/jpeg,image/png,image/webp';
  const url = photoURLs();
  panel.dialog.addEventListener('close', () => url.release());
  const preview = el('div', 'preview');
  let key = current,
    replacement;
  if (existingFile) preview.append(image(url.get(existingFile)));
  const discard = button(
    '移除图片',
    () => {
      key = null;
      replacement = null;
      picker.value = '';
      preview.replaceChildren();
      discard.hidden = true;
    },
    'accent'
  );
  discard.hidden = !current;
  picker.onchange = () =>
    panel.run(async () => {
      const file = picker.files[0];
      if (!file) return;
      try {
        const selected = await photoSelection(file);
        key = selected.key;
        replacement = selected.file;
        preview.replaceChildren(image(url.get(file)));
        discard.hidden = false;
      } catch (e) {
        picker.value = '';
        throw e;
      }
    });
  return {
    control: el('div', '', field(label, picker), preview, discard),
    save(media) {
      if (replacement) media.set(key, replacement);
      return key ?? null;
    },
  };
}

function actionCoreFields(action) {
  const part = input('主力部位', '', 'select');
  for (const [id, text] of Object.entries(parts)) part.add(new Option(text, id));
  part.value = action.muscle_tags?.[0] || 'chest';
  const notes = input('动作备注', action.notes, 'textarea');
  notes.placeholder = '座椅高度、靠背角度或动作体会';
  return {
    fields: [field('主力部位', part), field('动作备注', notes)],
    value() { return { notes: notes.value, muscle_tags: [part.value] }; },
  };
}

function actionFields(panel, action, free = false, existingFile) {
  const label = free ? '动作名称' : '动作变式（可选）';
  const name = input(label, free ? action.name : action.variant);
  if (!free) name.placeholder = '如正握、对握';
  const core = actionCoreFields(action);
  const photo = photoField(panel, action.thumbnail, existingFile);
  return {
    fields: [field(label, name), ...core.fields, photo.control],
    value(media) {
      return {
        ...action,
        ...(free ? { name: name.value.trim() } : { variant: name.value.trim() || null }),
        ...core.value(),
        thumbnail: photo.save(media),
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

function assignGyms(data, equipmentId) {
  const list = el('fieldset', '', el('legend', '', '所属健身房'));
  const selected = new Set(
    data.gym_equipment.filter((g) => g.equipment_id === equipmentId).map((g) => g.gym_id)
  );
  for (const gym of data.gyms) {
    const box = el('input');
    box.type = 'checkbox';
    box.checked = selected.has(gym.id);
    box.onchange = () => (box.checked ? selected.add(gym.id) : selected.delete(gym.id));
    list.append(el('label', 'check', box, gymTitle(gym)));
  }
  list.append(hint('同一台器械的所有动作共用场馆。健身房将在独立页面管理。'));
  return {
    list,
    save(draft) {
      linkGyms(draft, equipmentId, selected);
    },
  };
}

export function editors({ current, commit }) {
  function createForm() {
    const p = sheet('新建动作');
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
    const variant = input('动作变式（可选）');
    variant.placeholder = '如正握、对握';
    const equipmentGroup = el('fieldset', 'create-group',
      el('legend', '', '器械资料'),
      ...equipment.fields,
      field('动作变式（可选）', variant)
    );
    const freeName = input('动作名称');
    freeName.required = true;
    const freePhoto = photoField(p, null, undefined, '动作图片（可选）', '选择动作图片');
    const freeGroup = el('fieldset', 'create-group',
      el('legend', '', '动作资料'),
      field('动作名称', freeName),
      freePhoto.control
    );
    const core = actionCoreFields({});
    function syncMode() {
      const free = toggle.checked;
      equipmentGroup.hidden = equipmentGroup.disabled = free;
      freeGroup.hidden = freeGroup.disabled = !free;
      // Common controls never move or reset. Both mode-specific drafts stay in the DOM.
      p.dialog.querySelector('.error').textContent = '';
    }
    toggle.onchange = syncMode;
    const form = submit(p, [
      toggleLabel, hint('名称为必填项。'), equipmentGroup, freeGroup, ...core.fields,
    ], () => commit((data, media) => {
      const common = { id: actionId, ...core.value() };
      if (toggle.checked) {
        data.actions.push({
          ...common, equipment_id: null, name: freeName.value.trim(), thumbnail: freePhoto.save(media),
        });
      } else {
        data.equipment.push(equipment.value(media));
        data.actions.push({
          ...common, equipment_id: eq.id, variant: variant.value.trim() || null, thumbnail: null,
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

  function equipmentForm(eq) {
    const p = sheet('编辑器械');
    const equipment = equipmentFields(p, eq, current().media.get(eq.image));
    const gyms = assignGyms(current().data, eq.id);
    submit(p, [...equipment.fields, gyms.list], () =>
      commit((data, media) => {
        upsert(data.equipment, equipment.value(media));
        gyms.save(data);
      })
    );
  }

  function actionForm(eq, existing) {
    const action = existing || { id: newId(), equipment_id: eq?.id ?? null };
    const p = sheet(existing ? '编辑动作' : eq ? '添加动作变式' : '添加无器械动作');
    if (eq) p.body.append(hint(title(eq)));
    const form = actionFields(p, action, !eq, current().media.get(action.thumbnail));
    submit(p, form.fields, () =>
      commit((data, media) => {
        const next = form.value(media);
        upsert(data.actions, next);
      }, !existing)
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

  function detail({ equipment: eq, actions, label }) {
    const { data, media } = current();
    const p = sheet(label, '关闭');
    const urls = photoURLs();
    p.dialog.addEventListener('close', () => urls.release());
    const siblings = eq ? data.actions.filter((a) => a.equipment_id === eq.id) : actions;
    if (eq) {
      if (eq.image) p.body.append(el('div', 'hero', image(urls.get(media.get(eq.image)))));
      if (eq.model) p.body.append(hint('型号 · ' + eq.model));
      const gyms = data.gyms.filter((g) =>
        data.gym_equipment.some((l) => l.gym_id === g.id && l.equipment_id === eq.id)
      );
      p.body.append(
        hint(gyms.length ? gyms.map(gymTitle).join('、') : '尚未关联健身房'),
        el('div', 'detail-controls',
          button('编辑器械', () => equipmentForm(eq), 'menu accent'),
          button('添加动作变式', () => actionForm(eq), 'menu accent')
        )
      );
    }
    const actionGroups = el('div', 'detail-actions');
    p.body.append(actionGroups);
    for (const a of siblings) {
      const variant = displayVariant(a.variant) || (eq && siblings.length > 1 ? '默认动作' : '动作');
      const section = el(
        'section',
        'action',
        el('h3', '', variant + ' · ' + parts[a.muscle_tags[0]])
      );
      if (a.thumbnail)
        section.append(el('div', 'preview', image(urls.get(media.get(a.thumbnail)))));
      section.append(
        el('h4', '', '动作备注'),
        el('p', a.notes ? 'copy' : 'hint', a.notes || '暂无备注')
      );
      const buttons = el(
        'div',
        'tools',
        button(
          a.notes ? '编辑备注' : '添加备注',
          () => noteForm(a, [label, displayVariant(a.variant)].filter(Boolean).join(' · ')),
          'accent'
        ),
        button('编辑动作', () => actionForm(eq, a))
      );
      if (!eq || siblings.length > 1) {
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
      }
      section.append(buttons);
      actionGroups.append(section);
    }
    if (eq) {
      const footer = el('div', 'detail-footer');
      if (siblings.length === 1) footer.append(hint('仅剩一个动作。删除它会一并删除这台器械。'));
      p.body.append(footer);
      footer.append(
        button(
          '删除器械',
          () =>
            confirmChange(
              '将删除「' +
                label +
                '」、关联的 ' +
                siblings.length +
                ' 个动作、备注、图片和场馆关联。此操作无法撤销。',
              '删除器械',
              () => commit((d) => remove(d, 'equipment', eq.id))
            ),
          'menu danger'
        )
      );
    }
  }

  return { detail, createForm };
}
