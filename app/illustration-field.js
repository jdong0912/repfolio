// Choose only bundled art. A personal photo and its underlying illustration
// are independent drafts. The outer form, not the picker, owns the commit.
import { el, button, image } from './ui.js';
import { photoField } from './photo-field.js';
import { catalogSearch, bindCatalogSearch } from './list.js';
import { illustrations, illustrationSource } from './illustration-registry.js';

export function illustrationField(panel, row, existingFile, { defaultSource, title, name }) {
  let selection; // undefined = untouched (including unknown future values), null = reset
  let hasPhoto = false;
  const original = row?.illustration_key;
  const selected = () => selection === undefined ? original : selection;
  const resolved = () => illustrationSource(selected()) || defaultSource();
  const boundName = () => illustrations.find(art => art.key === selected())?.name;
  const source = el('small', 'illustration-source');
  const status = () => {
    const name = boundName();
    const fallback = selected() ? '暂用默认图（插画未收录）' : '默认图';
    source.textContent = hasPhoto
      ? (name ? '当前为照片 · 移除后显示「' + name + '」' : '当前为照片 · 移除后显示默认图')
      : name ? '内置插画 · ' + name : fallback;
  };
  const photo = photoField(panel, row?.image, existingFile, title, '选择本地图片', {
    styled: true, name,
    emptyPreview: () => { const src = resolved(); return src ? image(src) : el('span'); },
    onPreview: present => { hasPhoto = present; status(); },
  });
  const choose = button('选择内置插画', open, 'equipment-photo-picker illustration-open');
  choose.dataset.illustrationPicker = '';
  const controls = photo.control.querySelector('.equipment-photo-actions');
  controls.prepend(choose);
  photo.control.append(source);

  function open() {
    const options = el('div', 'illustration-options');
    const { search, erase, view } = catalogSearch('搜索插画');
    const content = el('div', 'illustration-picker', view, options);
    const back = panel.replace('选择内置插画', content, null, choose, { backdrop: 'picker' });
    const chooseKey = key => {
      selection = key;
      photo.refresh();
      back();
    };
    function option(label, src, active, key) {
      const mark = el('span', 'illustration-check', active ? '✓' : '');
      mark.setAttribute('aria-hidden', 'true');
      const text = el('span', 'illustration-caption', label);
      const node = button('', () => chooseKey(key), 'illustration-option');
      node.setAttribute('aria-pressed', String(active));
      node.dataset.illustrationKey = key;
      node.append(el('span', 'illustration-tile', src ? image(src) : '', mark), text);
      return node;
    }
    const normalize = str => str.normalize('NFKC').trim().toLowerCase();
    function filter() {
      const term = normalize(search.value);
      erase.hidden = !search.value;
      options.replaceChildren();
      if (!term || '默认图'.includes(term)) {
        const reset = button(selected() ? '恢复默认图' : '使用默认图', () => chooseKey(null), 'illustration-default');
        reset.dataset.illustrationReset = '';
        reset.setAttribute('aria-pressed', String(!selected()));
        const icon = defaultSource();
        if (icon) reset.prepend(image(icon));
        if (!selected()) { const mark = el('span', '', '✓'); mark.setAttribute('aria-hidden','true'); reset.append(mark); }
        options.append(reset);
      }
      for (const art of illustrations) {
        if (term && !normalize(art.name + ' ' + art.key.replaceAll('-', ' ') + ' ' + art.key).includes(term)) continue;
        options.append(option(art.name, art.src, art.key === selected(), art.key));
      }
      if (!options.childElementCount) options.append(el('p', 'hint', '没有匹配的插画'));
    }
    bindCatalogSearch(search, erase, filter);
    filter();
  }

  return { control: photo.control, save: photo.save, binding: () => selection, refresh: photo.refresh };
}
