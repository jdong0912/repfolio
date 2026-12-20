import { el, button, sheet, image, hint } from './ui.js';
import { query } from './query.js';
import { parts, gymTitle, canImport } from './model.js';
import { photoURLs } from './photos.js';

const paths = {
  part: 'M2 17Q2 9 6 3Q7 2 9 3L13 4L11 8L8 7L7 13Q11 10 14 14C16 8 23 10 22 16Q20 24 3 19ZM14 14L13.5 15.4',
  gym: 'M12 22C9 19 4.5 14 4.5 9.5A7.5 7.5 0 1 1 19.5 9.5C19.5 14 15 19 12 22ZM9.5 9.5A2.5 2.5 0 1 0 14.5 9.5A2.5 2.5 0 1 0 9.5 9.5',
  brand: 'M3 5Q3 3 5 3H12L22 13L13 22L3 12ZM7 7A1 1 0 1 0 9 7A1 1 0 1 0 7 7',
  empty: 'M3 10v4m4-7v10m10-10v10m4-7v4M7 12h10',
  note: 'M4 3h16v13l-5 5H4ZM14 21v-6h6M8 8h8m-8 4h4',
};
function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg'),
    path = document.createElementNS(ns, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', paths[name]);
  svg.append(path);
  return svg;
}

export function library({ current, detail, add, backup, gyms }) {
  const search = document.querySelector('#search'),
    filters = document.querySelector('#filters');
  const rows = document.querySelector('#rows'),
    summary = document.querySelector('#summary');
  const erase = document.querySelector('#erase');
  const urls = photoURLs();
  let value = {},
    composing = false;

  function clear() {
    search.value = '';
    value = {};
    render();
  }
  function options(key) {
    const data = current().data;
    if (key === 'part') return Object.entries(parts);
    if (key === 'gym') return data.gyms.map((g) => [g.id, gymTitle(g)]);
    return [...new Set(data.equipment.map((e) => e.brand).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b))
      .map((brand) => [brand, brand]);
  }
  function select(key, label) {
    const p = sheet('选择' + label);
    const pick = (next) => {
      value[key] = next;
      p.dialog.close();
      render();
    };
    for (const [id, name] of [['', '全部' + label], ...options(key)]) {
      const item = button(name, () => pick(id), 'menu');
      item.setAttribute('aria-pressed', String((value[key] || '') === id));
      p.body.append(item);
    }
    if (key === 'gym') p.body.append(button('管理健身房', gyms, 'menu accent'));
  }
  function renderFilters() {
    filters.replaceChildren();
    for (const [key, label] of [
      ['part', '部位'],
      ['gym', '健身房'],
      ['brand', '品牌'],
    ]) {
      const name = options(key).find(([id]) => id === value[key])?.[1];
      if (!name) value[key] = '';
      const box = el('div', name ? 'selected' : '');
      const open = button(el('span', 'clip', name || label), () => select(key, label));
      open.setAttribute('aria-label', name ? label + '，' + name : label);
      if (name) {
        const remove = button(
          '×',
          () => {
            value[key] = '';
            render();
          },
          'reset'
        );
        remove.setAttribute('aria-label', '清除' + label);
        box.append(open, remove);
      } else {
        open.prepend(icon(key));
        open.append(el('i', 'arrow'));
        box.append(open);
      }
      filters.append(box);
    }
  }
  function render() {
    renderFilters();
    display();
    window.scrollTo(0, 0);
  }
  function display() {
    const { data, media } = current();
    const result = query(data, value);
    const count = result.reduce((n, r) => n + r.actions.length, 0);
    summary.hidden = !Object.values(value).some(Boolean);
    summary.firstElementChild.textContent = count + ' 个动作';
    erase.hidden = !search.value;
    rows.replaceChildren();
    if (!data.actions.length) {
      const eligible = canImport(current());
      rows.append(
        el(
          'section',
          'empty',
          el('h2', '', '建立你的动作库'),
          hint(eligible ? '从私人备份导入，或添加第一台器械。' : '本机已有资料，可生成备份或添加第一台器械。'),
          button(eligible ? '导入私人资料' : '备份与恢复', backup, 'primary'),
          button('手动添加', add, 'accent')
        )
      );
    } else if (!count) {
      rows.append(
        el(
          'section',
          'empty',
          el('h2', '', '没有匹配的动作'),
          button('清空搜索和筛选', clear, 'accent')
        )
      );
    }
    for (const row of result) {
      const { equipment, actions, label, part } = row;
      const photo = urls.get(
        media.get((actions.length === 1 && actions[0].thumbnail) || equipment?.image)
      );
      const text = el('span', 'title', label);
      const caption = el('span', 'caption', text);
      const variants = actions.map((a) => a.variant).filter(Boolean);
      if (variants.length) caption.append(el('span', 'sub', variants.join(' / ')));
      if (actions.some((a) => a.notes)) {
        const note = el('span', 'note', icon('note'));
        note.setAttribute('aria-label', '有备注');
        note.role = 'img';
        text.append(note);
      }
      const item = button(
        el('span', 'thumb', photo ? image(photo) : icon('empty')),
        () => detail(row),
        'row' + (row.boundary ? ' boundary' : '')
      );
      item.append(caption, el('span', 'part', parts[part]), el('i', 'arrow'));
      item.dataset.equipmentId = equipment?.id || '';
      item.dataset.actionIds = actions.map((a) => a.id).join(',');
      rows.append(item);
    }
  }
  function searchChanged() {
    value.text = search.value.trim();
    display();
    window.scrollTo(0, 0);
  }
  search.addEventListener('compositionstart', () => {
    composing = true;
  });
  search.addEventListener('compositionend', () => {
    composing = false;
    searchChanged();
  });
  search.oninput = (e) => {
    if (!composing && !e.isComposing) searchChanged();
  };
  search.onkeydown = (e) => {
    if (e.key === 'Enter' && !composing && !e.isComposing && e.keyCode !== 229) search.blur();
  };
  erase.onclick = () => {
    search.value = '';
    searchChanged();
    search.focus();
  };
  summary.lastElementChild.onclick = clear;
  search.disabled = false;
  for (const [id, fn] of [
    ['add', add],
    ['gyms', gyms],
  ]) {
    const control = document.getElementById(id);
    control.disabled = false;
    control.onclick = fn;
  }
  render();
  return {
    clear: () => {
      urls.release();
      clear();
    },
    refresh: () => {
      urls.release();
      renderFilters();
      display();
    },
  };
}
