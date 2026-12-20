import { button, el, hint } from './ui.js';

const iconPaths = {
  building: 'M2 21h20M4 21V9l8-6 8 6v12M9 21v-7h6v7M8 10h.01m8 0h.01',
  search: 'M15.5 15.5 21 21M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z',
};
function glyph(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const path = document.createElementNS(ns, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', iconPaths[name]);
  svg.append(path);
  return svg;
}

const normalize = (text) => text.trim().normalize('NFC').toLowerCase();

// No derived metadata is written back to the catalog; keep source order until the spec sets it.
export function matchGyms(gyms, text) {
  const needle = normalize(text);
  return needle
    ? gyms.filter(({ name, city }) => normalize([name, city].filter(Boolean).join(' ')).includes(needle))
    : gyms;
}

// The shell owns visibility, scroll and view-switch focus. Only the current data snapshot
// and a capability to open a gym are injected here; this view never writes to storage.
export function mountGyms(container, { onSelect } = {}) {
  const key = 'gyms-' + crypto.randomUUID();
  const heading = el('h1', '', '健身房');
  const search = el('input');
  search.id = key + '-query';
  search.type = 'search';
  search.name = 'q';
  search.placeholder = '搜索健身房或城市';
  search.enterKeyHint = 'search';
  search.setAttribute('autocorrect', 'off');
  search.autocapitalize = 'none';
  search.spellcheck = false;
  const label = el('label', 'gym-visually-hidden', search.placeholder);
  label.htmlFor = search.id;
  const clear = button('×', () => {
    search.value = '';
    display();
    search.focus();
  }, 'gym-clear');
  clear.setAttribute('aria-label', '清除健身房搜索');
  const status = el('p', 'gym-visually-hidden');
  status.setAttribute('role', 'status');
  const list = el('ul', 'gym-list');
  // Safari can drop list semantics with list-style:none; retain them for VoiceOver.
  list.setAttribute('role', 'list');
  const empty = el('div', 'gym-empty');
  const searchArea = el('search', 'search gym-search', label, glyph('search'), search, clear);
  searchArea.setAttribute('aria-label', '健身房');
  const top = el('div', 'gym-view-top', el('div', 'heading', heading), searchArea);
  container.append(el('section', 'gym-view', top, status, list, empty));
  let gyms = [];
  let composing = false;

  function display() {
    const matches = matchGyms(gyms, search.value);
    clear.hidden = !search.value;
    list.hidden = !matches.length;
    empty.hidden = !!matches.length;
    if (matches.length) {
      empty.replaceChildren();
    } else if (gyms.length) {
      empty.replaceChildren(
        el('h2', '', '没有匹配的健身房'),
        hint('试试其他名称或城市。')
      );
    } else {
      empty.replaceChildren(
        el('h2', '', '还没有健身房'),
        hint('这里会显示你的健身房。')
      );
    }
    const result = search.value.trim() ? matches.length + ' 家健身房' : '';
    if (status.textContent !== result) status.textContent = result;

    list.replaceChildren(...matches.map((gym) => {
      const item = onSelect
        ? button('', () => onSelect(gym.id), 'row gym-row')
        : el('div', 'row gym-row');
      const caption = el('span', 'caption', el('span', 'title', gym.name));
      if (gym.city?.trim()) caption.append(el('span', 'sub', gym.city));
      item.append(el('span', 'thumb', glyph('building')), caption);
      if (onSelect) {
        const arrow = el('span', 'arrow');
        arrow.setAttribute('aria-hidden', 'true');
        item.append(arrow);
      }
      return el('li', '', item);
    }));
  }

  search.addEventListener('compositionstart', () => { composing = true; });
  search.addEventListener('compositionend', () => {
    composing = false;
    display();
  });
  search.addEventListener('input', (event) => {
    if (!composing && !event.isComposing) display();
  });
  search.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || composing || event.isComposing || event.keyCode === 229) return;
    // Quiet the on-screen keyboard only after an explicit search gesture.
    search.blur();
  });

  display();
  return {
    render(data) {
      gyms = data.gyms;
      display();
    },
  };
}
