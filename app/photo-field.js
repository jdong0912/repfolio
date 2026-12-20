import { el, button, input, field, image } from './ui.js';
import { photoSelection, photoURLs } from './photos.js';

export function photoField(panel, current, existingFile, label = '图片（可选）', pickerLabel = '选择图片', {
  renderPreview = (src) => src ? image(src) : '',
  removeLabel = '移除图片',
} = {}) {
  const picker = input(pickerLabel);
  picker.id = 'photo-' + crypto.randomUUID();
  picker.type = 'file';
  picker.accept = 'image/jpeg,image/png,image/webp';
  const url = photoURLs();
  if (panel.photoLifetime) panel.photoLifetime.addEventListener('abort', () => url.release(), { once: true });
  else panel.dialog.addEventListener('close', () => url.release(), { once: true });
  const preview = el('div', 'preview');
  let key = current,
    replacement;
  const show = (file) => preview.replaceChildren(renderPreview(url.get(file)));
  show(existingFile);
  const discard = button(
    removeLabel,
    () => {
      key = null;
      replacement = null;
      picker.value = '';
      show();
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
        show(selected.file);
        discard.hidden = false;
      } catch (e) {
        picker.value = '';
        throw e;
      }
    });
  const photoLabel = field(label, picker);
  photoLabel.htmlFor = picker.id;
  return {
    control: el('div', '', photoLabel, preview, discard),
    save(media) {
      if (replacement) media.set(key, replacement);
      return key ?? null;
    },
  };
}
