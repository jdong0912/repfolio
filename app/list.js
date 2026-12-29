import { el, button, sheet } from './ui.js';
import { animate } from './motion.js';
import { query } from './query.js';
import { gymDisplayOrder } from './gym-order.js';
import { catalogTypes, catalogTypeOrder, equipmentTypes, parts, gymTitle } from './model.js';
import { catalogGroupHeading, catalogDisplayRow } from './catalog-row.js';
import { photoURLs } from './photos.js';

const paths = {
  type: 'M12 2 2 7l10 5 10-5-10-5ZM2 12l10 5 10-5M2 17l10 5 10-5',
  search: 'M17.9 10.4a7.5 7.5 0 1 1-15 0a7.5 7.5 0 1 1 15 0M16 16l5 5',
  part: 'M2 17Q2 9 6 3Q7 2 9 3L13 4L11 8L8 7L7 13Q11 10 14 14C16 8 23 10 22 16Q20 24 3 19ZM14 14L13.5 15.4',
  gym: 'M12 22C9 19 4.5 14 4.5 9.5A7.5 7.5 0 1 1 19.5 9.5C19.5 14 15 19 12 22ZM9.5 9.5A2.5 2.5 0 1 0 14.5 9.5A2.5 2.5 0 1 0 9.5 9.5',
  brand: 'M3 5Q3 3 5 3H12L22 13L13 22L3 12ZM7 7A1 1 0 1 0 9 7A1 1 0 1 0 7 7',
};
export function catalogFilterIcon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg'),
    path = document.createElementNS(ns, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', paths[name]);
  svg.append(path);
  return svg;
}

// Connect a committed filter to its result count without moving the list.
export function confirmFilter(pill, count) {
  animate(pill, { backgroundColor: ['#d4e4ff', '#fff'] }, 260, 40);
  animate(count, { transform: ['translateY(-4px)', 'none'], opacity: [.5, 1] }, 210, 45);
}

// One catalog browser drives both library inspection and workout selection.
export function mountCatalog({
  current, search, filters, content, rows, summary, erase, showRow, selectOptions,
  groupHeadingTag = 'h2', equipmentPartHeadings = false, rowCounts = false, scope = null, showGymFilter = true, equipmentPicker = false,
}) {
  const urls = photoURLs();
  let value = {};
  const matchingRows = (data, filters = value) => query(data, { ...filters, scope, equipmentPicker });

  function clear() {
    search.value = '';
    value = {};
    render();
  }
  function options(key) {
    const data = current().data;
    if (key === 'type') return catalogTypeOrder
      .filter(type => !equipmentPicker || equipmentTypes.includes(type))
      .map(type => [type, catalogTypes[type]]);
    if (key === 'part') return Object.entries(parts);
    if (key === 'gym') return gymDisplayOrder(data).map((g) => [g.id, gymTitle(g)]);
    return [...new Set(data.equipment.map((e) => e.brand).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b))
      .map((brand) => [brand, brand]);
  }
  function select(key, label) {
    const choices = [['', '全部' + label], ...options(key)];
    function pick(next) {
      const changed = next !== value[key];
      value[key] = next;
      render(changed ? key : null);
      if (equipmentPicker) filters.querySelector('[data-picker-facet=' + key + ']')?.focus({preventScroll:true});
    }
    if (selectOptions) {
      selectOptions(label, choices, value[key] || '', pick);
      return;
    }
    const p = sheet('选择' + label, '取消', 'picker');
    for (const [id, name] of choices) {
      const item = button(name, () => { p.dialog.close(); pick(id); }, 'menu');
      if (rowCounts) {
        item.classList.add('catalog-count-option');
        item.setAttribute('aria-label', name);
        item.replaceChildren(el('span', 'facet-label', name));
        // Only types partition the list. The other “all” choices just clear their filter.
        if (id || key === 'type') {
          const count = matchingRows(current().data, { ...value, [key]: id }).length;
          item.setAttribute('aria-description', count + ' 项');
          const number = el('span', 'facet-count', String(count));
          number.setAttribute('aria-hidden', 'true');
          item.append(number);
        }
      }
      item.setAttribute('aria-pressed', String((value[key] || '') === id));
      p.body.append(item);
    }
  }
  function renderFilters(applied) {
    let selected;
    filters.replaceChildren();
    for (const [key, label] of [
      ['type', '类型'],
      ['part', '部位'],
      ...(showGymFilter ? [['gym', '健身房']] : []),
      ['brand', '品牌'],
    ]) {
      const name = options(key).find(([id]) => id === value[key])?.[1];
      if (!name) value[key] = '';
      const box = el('div', name ? 'selected' : '');
      const open = button(el('span', 'clip', name || label), () => select(key, label));
      open.setAttribute('aria-label', name ? label + '，' + name : label);
      if (equipmentPicker) open.dataset.pickerFacet = key;
      if (name) {
        const remove = button(
          '×',
          () => {
            value[key] = '';
            render();
            if (equipmentPicker) filters.querySelector('[data-picker-facet=' + key + ']')?.focus({preventScroll:true});
          },
          'reset'
        );
        remove.setAttribute('aria-label', '清除' + label);
        box.append(open, remove);
      } else {
        open.prepend(catalogFilterIcon(key));
        open.append(el('i', 'arrow'));
        box.append(open);
      }
      filters.append(box);
      if (name && key === applied) selected = box;
    }
    return selected;
  }
  function render(applied) {
    const pill = renderFilters(applied);
    display();
    content.scrollTop = 0;
    if (pill) confirmFilter(pill, summary.firstElementChild);
  }
  function display() {
    const { data, media } = current();
    const result = matchingRows(data);
    const count = rowCounts ? result.length : result.reduce((n, r) => n + r.actions.length, 0);
    const filtered = Object.values(value).some(Boolean);
    summary.hidden = !equipmentPicker && !filtered;
    if (equipmentPicker) summary.lastElementChild.hidden = !filtered;
    summary.firstElementChild.textContent = count + (rowCounts ? ' 项' : ' 个动作');
    erase.hidden = !search.value;
    rows.replaceChildren();
    if (!count) {
      rows.append(
        el(
          'section',
          'empty',
          el('h2', '', equipmentPicker ? '没有匹配的器械' : '没有匹配的动作'),
          button('清空搜索和筛选', clear, 'accent')
        )
      );
    }
    const partHeading = row => equipmentPartHeadings && row.type === 'equipment' && parts[row.part];
    const groupStart = row => row.groupStart || (partHeading(row) && row.boundary);
    for (const [index, row] of result.entries()) {
      const equipmentPart = partHeading(row);
      if (groupStart(row)) {
        const heading = catalogGroupHeading(groupHeadingTag,
          equipmentPart ? row.group + ' · ' + equipmentPart : row.group);
        if (row.boundary) heading.classList.add('catalog-part-heading');
        if (rowCounts) {
          let end = index + 1;
          while (end < result.length && !groupStart(result[end])) end++;
          const count = end - index;
          heading.setAttribute('aria-label', heading.textContent);
          heading.setAttribute('aria-description', count + ' 项');
          const number = el('span', 'catalog-group-count', ' ' + count);
          number.setAttribute('aria-hidden', 'true');
          heading.append(number);
        }
        rows.append(heading);
      }
      rows.append(showRow(row, media, urls));
    }
  }
  bindCatalogSearch(search, erase, () => {
    value.text = search.value.trim();
    display();
    content.scrollTop = 0;
  }, { preventSubmit: equipmentPicker });
  summary.lastElementChild.onclick = clear;
  search.disabled = false;
  render();
  return {
    redraw: display,
    release: () => urls.release(),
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


export function library({ current, detail, add }) {
  const byId = (id) => document.getElementById(id);
  const addButton = byId('add');
  addButton.disabled = false;
  addButton.onclick = add;
  return mountCatalog({
    current, search: byId('search'), filters: byId('filters'), content: byId('content'),
    rows: byId('rows'), summary: byId('summary'), erase: byId('erase'), equipmentPartHeadings: true, rowCounts: true,
    showRow(row, media, urls) {
      const item = catalogDisplayRow(row, media, urls, () => detail(row, item.querySelector('.thumb img')));
      return item;
    },
  });
}

export function bindCatalogSearch(search, erase, searchChanged, { preventSubmit = false } = {}) {
  let composing = false;
  search.addEventListener('compositionstart', () => { composing = true; });
  search.addEventListener('compositionend', () => {
    composing = false;
    searchChanged();
  });
  search.oninput = (e) => {
    if (!composing && !e.isComposing) searchChanged();
  };
  search.onkeydown = (e) => {
    if (e.key === 'Enter' && !composing && !e.isComposing && e.keyCode !== 229) {
      if (preventSubmit) e.preventDefault();
      search.blur();
    }
  };
  erase.onclick = () => {
    search.value = '';
    searchChanged();
    search.focus();
  };
}

export function catalogSearch(placeholder = '搜索品牌、器械或动作') {
  const search = el('input');
  search.type = 'search';
  search.placeholder = placeholder;
  search.setAttribute('aria-label', search.placeholder);
  search.enterKeyHint = 'search';
  search.autocomplete = 'off';
  const erase = button('×', null, 'catalog-erase');
  erase.setAttribute('aria-label', '清空搜索');
  const svg = catalogFilterIcon('search');
  return { search, erase, view: el('search', 'search', svg, search, erase) };
}

export function catalogTools(view, filters = null) {
  const tool=el('div','catalog-tools'+(filters?'':' catalog-tools-single'),view);
  if(filters)tool.append(filters);
  return tool;
}
