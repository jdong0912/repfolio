import { el, button, sheet, hint } from './ui.js';
import { query } from './query.js';
import { parts, gymTitle, canImport } from './model.js';
import { catalogRow } from './catalog-row.js';
import { photoURLs } from './photos.js';

const paths = {
  part: 'M2 17Q2 9 6 3Q7 2 9 3L13 4L11 8L8 7L7 13Q11 10 14 14C16 8 23 10 22 16Q20 24 3 19ZM14 14L13.5 15.4',
  gym: 'M12 22C9 19 4.5 14 4.5 9.5A7.5 7.5 0 1 1 19.5 9.5C19.5 14 15 19 12 22ZM9.5 9.5A2.5 2.5 0 1 0 14.5 9.5A2.5 2.5 0 1 0 9.5 9.5',
  brand: 'M3 5Q3 3 5 3H12L22 13L13 22L3 12ZM7 7A1 1 0 1 0 9 7A1 1 0 1 0 7 7',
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

export function library({ current, detail, add }) {
  const search = document.querySelector('#search'),
    filters = document.querySelector('#filters');
  const content = document.getElementById('content');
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
    content.scrollTop = 0;
  }
  function display() {
    const { data, media } = current();
    const result = query(data, value);
    const count = result.reduce((n, r) => n + r.actions.length, 0);
    summary.hidden = !Object.values(value).some(Boolean);
    summary.firstElementChild.textContent = count + ' 个动作';
    erase.hidden = !search.value;
    rows.replaceChildren();
    if (!data.actions.length && !data.equipment.length) {
      const eligible = canImport(current());
      rows.append(
        el(
          'section',
          'empty',
          el('h2', '', '建立你的动作库'),
          hint(eligible ? '添加第一个动作，或使用「更多」里的「备份与恢复」导入私人资料。' : '添加第一个动作；完整资料可通过「更多」里的「备份与恢复」保存。'),
          button('手动添加', add, 'primary')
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
    for (const row of result) rows.append(catalogRow(row, media, urls, detail));
  }
  function searchChanged() {
    value.text = search.value.trim();
    display();
    content.scrollTop = 0;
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
  const addButton = document.getElementById('add');
  addButton.disabled = false;
  addButton.onclick = add;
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
