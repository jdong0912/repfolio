import { el, sheet, button, input, field, hint, submit, confirmChange, image } from './ui.js';
import { title, gymTitle, remove, parts, newId, upsert, linkGyms } from './model.js';
import { photoSelection, photoURLs } from './photos.js';

function photoField(panel, current, existingFile) {
  const picker = input('选择图片');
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
    control: el('div', '', field('图片（可选）', picker), preview, discard),
    save(media) {
      if (replacement) media.set(key, replacement);
      return key ?? null;
    },
  };
}

function actionFields(panel, action, free = false, existingFile) {
  const label = free ? '动作名称' : '动作变式（可选）';
  const name = input(label, free ? action.name : action.variant);
  if (!free) name.placeholder = '如正握、对握';
  const part = input('主力部位', '', 'select');
  for (const [id, text] of Object.entries(parts)) part.add(new Option(text, id));
  part.value = action.muscle_tags?.[0] || 'chest';
  const notes = input('动作备注', action.notes, 'textarea');
  notes.placeholder = '座椅高度、靠背角度或动作体会';
  const photo = photoField(panel, action.thumbnail, existingFile);
  return {
    fields: [field(label, name), field('主力部位', part), field('动作备注', notes), photo.control],
    value(media) {
      return {
        ...action,
        ...(free ? { name: name.value.trim() } : { variant: name.value.trim() || null }),
        notes: notes.value,
        muscle_tags: [part.value],
        thumbnail: photo.save(media),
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
  const name = input('新健身房名称');
  name.placeholder = '填写后同时创建并关联';
  list.append(field('新健身房名称', name), hint('同一台器械的所有动作共用场馆。'));
  return {
    list,
    save(draft) {
      if (name.value.trim()) {
        const gym = { id: newId(), name: name.value.trim(), city: '' };
        draft.gyms.push(gym);
        selected.add(gym.id);
      }
      linkGyms(draft, equipmentId, selected);
    },
  };
}

export function editors({ current, commit }) {
  function equipmentForm(existing) {
    const eq = existing || { id: newId() };
    const p = sheet(existing ? '编辑器械' : '添加器械');
    const brand = input('品牌', eq.brand),
      name = input('器械名称', eq.name),
      model = input('型号', eq.model);
    const photo = photoField(p, eq.image, current().media.get(eq.image));
    const gyms = assignGyms(current().data, eq.id);
    const fields = [
      field('器械名称', name),
      field('品牌（可选）', brand),
      field('型号（可选）', model),
      photo.control,
    ];
    const first = !existing && actionFields(p, { id: newId(), equipment_id: eq.id });
    if (first) fields.push(el('h3', '', '第一个动作'), ...first.fields.slice(0, 3));
    fields.push(gyms.list);
    submit(p, fields, () =>
      commit((data, media) => {
        upsert(data.equipment, {
          ...eq,
          brand: brand.value.trim(),
          name: name.value.trim(),
          model: model.value.trim(),
          image: photo.save(media),
        });
        if (first) data.actions.push(first.value(media));
        gyms.save(data);
      }, !existing)
    );
  }

  function actionForm(eq, existing) {
    const action = existing || { id: newId(), equipment_id: eq?.id ?? null };
    const p = sheet(existing ? '编辑动作' : eq ? '添加动作变式' : '添加无器械动作');
    if (eq) p.body.append(hint(title(eq)));
    const form = actionFields(p, action, !eq, current().media.get(action.thumbnail));
    const gyms = eq && assignGyms(current().data, eq.id);
    if (gyms) form.fields.push(gyms.list);
    submit(p, form.fields, () =>
      commit((data, media) => {
        const next = form.value(media);
        upsert(data.actions, next);
        gyms?.save(data);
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
        notes.focus();
      },
      'danger'
    );
    submit(p, [field('动作备注', notes), clear], () =>
      commit((data) => {
        upsert(data.actions, { id: action.id, notes: notes.value });
      })
    );
    notes.focus();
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
        button('编辑器械', () => equipmentForm(eq), 'menu accent'),
        button('添加动作变式', () => actionForm(eq), 'menu accent')
      );
    }
    for (const a of siblings) {
      const variant = a.variant || (eq && siblings.length > 1 ? '默认动作' : '动作');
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
          () => noteForm(a, [label, a.variant].filter(Boolean).join(' · ')),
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
                '删除「' + (a.variant || label) + '」及该动作的备注和专属图片？',
                '删除动作',
                () => commit((d) => remove(d, 'actions', a.id))
              ),
            'danger'
          )
        );
      }
      section.append(buttons);
      p.body.append(section);
    }
    if (eq) {
      if (siblings.length === 1) p.body.append(hint('仅剩一个动作。删除它会一并删除这台器械。'));
      p.body.append(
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

  function gymForm(gym) {
    const p = sheet(gym ? '编辑健身房' : '添加健身房');
    const name = input('健身房名称', gym?.name),
      city = input('城市', gym?.city);
    const notes = input('场馆备注', gym?.notes, 'textarea');
    submit(p, [field('健身房名称', name), field('城市', city), field('场馆备注', notes)], () =>
      commit((d) => {
        upsert(d.gyms, {
          id: gym?.id || newId(),
          name: name.value.trim(),
          city: city.value.trim(),
          notes: notes.value,
        });
      })
    );
    if (gym)
      p.body.append(
        button(
          '删除健身房',
          () =>
            confirmChange('只删除场馆和关联，保留器械与动作。', '删除健身房', () =>
              commit((d) => remove(d, 'gyms', gym.id))
            ),
          'menu danger'
        )
      );
  }

  function gyms() {
    const p = sheet('健身房', '关闭');
    p.body.append(hint('在器械或动作编辑中设置所属健身房。'));
    for (const g of current().data.gyms) {
      p.body.append(button(gymTitle(g), () => gymForm(g), 'menu'));
    }
    p.body.append(button('添加健身房', () => gymForm(), 'menu accent'));
  }
  return { detail, gyms, equipmentForm, actionForm };
}
