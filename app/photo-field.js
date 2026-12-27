import { el, button, input, field, image } from './ui.js';
import { photoSelection, photoURLs } from './photos.js';

export function photoField(panel, current, existingFile, label = '图片（可选）', pickerLabel = '选择图片', {
  renderPreview = (src) => src ? image(src) : '',
  removeLabel = '移除图片',
  styled = false,
  name, emptyPreview, onPreview,
} = {}) {
  const picker = input(pickerLabel);
  picker.id = 'photo-' + crypto.randomUUID();
  picker.type = 'file';
  picker.accept = 'image/jpeg,image/png,image/webp';
  const url = photoURLs();
  if (panel.photoLifetime) panel.photoLifetime.addEventListener('abort', () => url.release(), { once: true });
  else panel.dialog.addEventListener('close', () => url.release(), { once: true });
  const preview = el('div', 'preview');
  const choice = styled ? el('label', 'equipment-photo-picker') : field(label, picker);
  choice.htmlFor = picker.id;
  if (styled) {
    if (name === 'actionPhoto') picker.setAttribute('aria-labelledby', picker.id + '-title ' + picker.id + '-choice');
    choice.id = picker.id + '-choice';
    picker.classList.add('equipment-photo-input');
    picker.name = name ?? label;
    picker.removeAttribute('aria-label');
  }
  let key = current,
    replacement;
  const discard = button(
    removeLabel,
    () => {
      key = null;
      replacement = null;
      picker.value = '';
      show();
    },
    styled ? 'equipment-photo-remove' : 'accent'
  );
  let displayed;
  function show(file) {
    displayed = file;
    const src = url.get(file);
    preview.replaceChildren(styled && !src
      ? (emptyPreview?.() ?? el('span', 'equipment-photo-empty', current ? '保存后移除' : '未添加'))
      : renderPreview(src));
    onPreview?.(Boolean(src));
    discard.hidden = !key;
    if (styled) choice.textContent = src ? '更换图片' : pickerLabel;
  }
  show(existingFile);
  picker.onchange = () =>
    panel.run(async () => {
      const file = picker.files[0];
      if (!file) return;
      try {
        const selected = await photoSelection(file);
        key = selected.key;
        replacement = selected.file;
        show(selected.file);
      } catch (e) {
        picker.value = '';
        throw e;
      }
    });
  const control = styled
    ? el('div', 'equipment-photo',
      Object.assign(el('span', 'equipment-photo-title', label), { id: picker.id + '-title' }),
      el('div', 'equipment-photo-panel', preview,
        el('div', 'equipment-photo-actions', picker, choice, discard))
    )
    : el('div', '', choice, preview, discard);
  return {
    control,
    refresh: () => show(displayed),
    save(media) {
      if (replacement) media.set(key, replacement);
      return key ?? null;
    },
  };
}

export function actionImage(src) {
  return el('div', 'hero equipment-hero action-photo-display', image(src));
}
