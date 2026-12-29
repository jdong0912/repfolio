import { animate, supportsAnimation } from './motion.js';
import { el, sheet, button, input, field, hint, submit, confirmChange } from './ui.js';
import { catalogTypes, equipmentTypes, standaloneTypes, displayVariant, remove, parts, newId, upsert } from './model.js';
import { typeIcon, standaloneImageSource } from './catalog-row.js';
import { illustrationField } from './illustration-field.js';
import { illustrationSource, applyIllustrationBinding } from './illustration-registry.js';
import { photoURLs } from './photos.js';
import { actionImage, photoField } from './photo-field.js';
import { actionHistoryTrigger } from './action-history.js';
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

function actionFields(panel, action, existingFile, { free = false, requireUseName = false, withClear = false, getType = () => action.type } = {}) {
  const label = free ? '动作名称' : requireUseName ? '用法名称' : '动作变式（可选）';
  const name = input(label, free ? action.name : action.variant);
  if (!free) name.placeholder = '如正握、对握';
  if (free || requireUseName) name.required = true;
  const core = actionCoreFields(action, { withClear });
  const photo = free ? actionPhotoField(panel, action, existingFile, getType) : null;
  return {
    photo,
    fields: [field(label, name), ...core.fields, ...(photo ? [photo.control] : [])],
    value(media) {
      const fields = core.value();
      const next = {
        ...action,
        ...(free ? { name: name.value.trim() } : { variant: name.value.trim() || null }),
        ...fields,
      };
      if (withClear) {
        if (name.value === (action.variant ?? '') && !Object.hasOwn(action, 'variant')) delete next.variant;
        if (fields.notes === (action.notes ?? '') && !Object.hasOwn(action, 'notes')) delete next.notes;
      }
      if (photo) {
        const picture = photo.save(media);
        if (picture || Object.hasOwn(action, 'image')) next.image = picture;
      }
      return next;
    },
  };
}

function actionPhotoField(panel, action, existing, getType) {
  return illustrationField(panel, action, existing, {
    defaultSource: () => typeIcon(getType()), title: '动作图片（可选）', name: 'actionPhoto',
  });
}

function equipmentFields(panel, eq, existingFile, creating = false) {
  const brand = input('品牌', eq.brand),
    name = input('器械名称', eq.name),
    model = input('型号', eq.model);
  if (creating) name.required = true;
  const photo = photoField(panel, eq.image, existingFile, '器械图片（可选）', '选择图片', { styled: true, name: 'equipmentPhoto' });
  return {
    fields: [
      field('器械名称', name),
      field('品牌（可选）', brand),
      field('型号（可选）', model),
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
      return next;
    },
  };
}

export function editors({ current, commit, commitLinks }) {
  function createForm() {
    const p = sheet('新建动作');
    p.dialog.classList.add('create-sheet');
    const typeGroup = el('fieldset', 'create-types', el('legend', '', '类型'));
    const typeRow = el('div', 'create-type-row');
    typeGroup.append(typeRow);
    for (const [value, caption] of Object.entries(catalogTypes)) {
      const radio = el('input');
      radio.type = 'radio';
      radio.name = 'catalogType';
      radio.value = value;
      radio.checked = false;
      radio.onchange = () => syncMode(value);
      typeRow.append(el('label', 'create-type', radio, el('span', '', caption)));
    }

    const eq = { id: newId() };
    const actionId = newId();
    // Separate mode drafts keep their controls, but inactive controls must
    // not take focus or participate in the current form's native validation.
    const modeFields = (...fields) => {
      const group = el('fieldset', 'create-mode-fields', ...fields);
      group.setAttribute('role', 'presentation');
      return group;
    };
    const hardwareForms = new Map(equipmentTypes.map((type) => {
      const fields = equipmentFields(p, { ...eq, name: type === 'cable' ? 'Cable Station' : '' }, undefined, true);
      return [type, { group: modeFields(...fields.fields), fields }];
    }));
    const freeName = input('动作名称');
    freeName.required = true;
    const freeGroup = modeFields(field('动作名称', freeName));
    const core = actionCoreFields({}, { requireSelection: true });
    let active = '';
    const photo = actionPhotoField(p, null, undefined, () => active);
    const usualAction = modeFields(...core.fields);
    const useLabel = '用法名称（可选）';
    const useName = input(useLabel);
    useName.placeholder = '如正握、对握';
    const machineCore = actionCoreFields({}, { requireSelection: true });
    const initialUse = el('fieldset', 'create-mode-fields create-initial-use',
      el('legend', 'create-use-heading', '默认动作'), field(useLabel, useName), ...machineCore.fields,
    );
    const standalonePhoto = modeFields(photo.control);
    const prompt = hint('名称和主力部位为必填项。');

    function syncMode(next) {
      active = next;
      if (standaloneTypes.includes(active)) photo.refresh();
      const hardware = hardwareForms.has(active);
      const action = standaloneTypes.includes(active);
      const cable = active === 'cable';
      p.heading.textContent = cable ? '新建 Cable Station' : hardware ? '新建器械' : '新建动作';
      prompt.textContent = active ? '' : '先选类型，再填写资料。';
      prompt.hidden = Boolean(active);
      for (const [type, { group }] of hardwareForms) group.hidden = group.disabled = type !== active;
      freeGroup.hidden = freeGroup.disabled = !action;
      // Keep draft values on detached controls without giving the active
      // form duplicate action labels, validators or keyboard targets.
      usualAction.remove();
      standalonePhoto.remove();
      initialUse.remove();
      if (action) freeGroup.after(usualAction, standalonePhoto);
      else if (active === 'equipment') freeGroup.after(initialUse);
      p.dialog.querySelector('form button.primary').disabled = !active;
      p.dialog.querySelector('.error').textContent = '';
    }
    const form = submit(p, [
      typeGroup, prompt, ...[...hardwareForms.values()].map(({ group }) => group), freeGroup, usualAction, initialUse,
    ], () => commit((data, media) => {
      if (active === 'cable') {
        data.equipment.push({ ...hardwareForms.get(active).fields.value(media), type: 'cable' });
        return;
      }
      if (standaloneTypes.includes(active)) {
        const row = {
          id: actionId, ...core.value(), equipment_id: null, type: active, name: freeName.value.trim(), image: photo.save(media),
        };
        data.actions.push(applyIllustrationBinding(row, photo.binding()));
      } else {
        data.equipment.push({ ...hardwareForms.get(active).fields.value(media), type: 'equipment', default_action_id: actionId });
        data.actions.push({
          id: actionId, ...machineCore.value(), equipment_id: eq.id, variant: useName.value.trim() || null,
        });
      }
    }, true));
    form.setAttribute('aria-labelledby', p.dialog.getAttribute('aria-labelledby'));
    for (const control of form.querySelectorAll('input, textarea, select')) {
      if (!control.name) control.name = control.getAttribute('aria-label');
    }
    syncMode('');
  }

  function actionForm(action) {
    const p = sheet('编辑动作');
    const type = input('类型', '', 'select');
    for (const key of standaloneTypes) type.add(new Option(catalogTypes[key], key));
    type.value = action.type;
    const form = actionFields(p, action, current().media.get(action.image), { free: true, getType: () => type.value });
    type.onchange = form.photo.refresh;
    submit(p, [field('类型', type), ...form.fields], () =>
      commit((data, media) => {
        upsert(data.actions, { ...form.value(media), type: type.value });
        applyIllustrationBinding(data.actions.find(a => a.id === action.id), form.photo.binding());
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

  function renderDetail({ equipment: eq, actions, label }, editable, source) {
    const p = sheet(label, '关闭', 'view');
    if (eq) {
      equipmentDetail(p, {
        id: eq.id, current, commit, actionFields, equipmentFields, editable,
        renderGyms({ equipment }) {
          return equipmentGymAssociation(p, { current, commitLinks, equipmentId: equipment.id, editable });
        },
      });
      revealEquipment(source, p.dialog);
      return;
    }
    const urls = photoURLs();
    p.dialog.addEventListener('close', () => urls.release(), { once: true });
    const actionGroups = el('div', 'detail-actions');
    p.body.append(actionGroups);
    for (const a of actions) {
      const section = el('section', 'action', el('h3', '', catalogTypes[a.type] + ' · ' + parts[a.muscle_tags[0]]));
      const src = standaloneImageSource(a, current().media, urls);
      if (src) {
        const hero = actionImage(src);
        if (src === illustrationSource(a.illustration_key)) hero.querySelector('img').classList.add('catalog-illustration');
        section.append(hero);
      }
      section.append(
        el('h4', '', '动作备注'),
        el('p', a.notes ? 'copy' : 'hint', a.notes || '暂无备注')
      );
      if (!editable) {
        actionGroups.append(section);
        continue;
      }
      section.append(actionHistoryTrigger(p,current,null,a,a.name || label,null,src));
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
    detail: (row, source) => renderDetail(row, true, source),
    inspectEquipment: (row) => renderDetail(row, false),
    createForm,
  };
}

// Keep the native sheet and its focus target in place. Only the decoded
// thumbnail travels, inside the dialog's top layer and outside its scroll flow.
function revealEquipment(source, dialog) {
  if (!source?.naturalWidth || !source.src.startsWith('blob:') || !supportsAnimation()) return;
  const hero = dialog.querySelector('.equipment-hero');
  if (!hero) return;
  const from = source.getBoundingClientRect(), to = hero.getBoundingClientRect();
  if (!from.width || !to.width || from.bottom <= 0 || from.top >= innerHeight) return;
  const photo = el('div', 'equipment-flight', source.cloneNode());
  photo.setAttribute('aria-hidden', 'true');
  dialog.append(photo);
  const frame = ({ left, top, width, height }) => ({
    left: left + 'px', top: top + 'px', width: width + 'px', height: height + 'px',
  });
  const hiddenHero = animate(hero, { opacity: [0, 0] }, 350);
  animate(source, { opacity: [0, 1] }, 160, 135);
  const flight = animate(photo, [frame(from), frame(to)], 350, 0, () => {
    photo.remove();
    dialog.removeEventListener('scroll', stop);
  });
  function stop() { flight.cancel(); hiddenHero.cancel(); }
  dialog.addEventListener('scroll', stop);
}
