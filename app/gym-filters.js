import { button, el, hint, sheet } from './ui.js';
import { bindCatalogSearch, catalogFilterIcon, catalogSearch, catalogTools, confirmFilter } from './list.js';
import { title } from './model.js';
import { catalogEquipment } from './cable-catalog.js';
import { catalogEntity } from './catalog-row.js';
import { photoURLs } from './photos.js';

const fold = text => (text ?? '').normalize('NFKC').trim().toLowerCase();
const cityKey = gym => fold(gym.city);
const collator = new Intl.Collator('zh-Hans-u-co-pinyin', { sensitivity:'base', numeric:true });
const byName = (a, b) => collator.compare(a.label, b.label) || collator.compare(a.detail || '', b.detail || '') ||
  (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function gymFilterOptions(data) {
  const cities = new Map();
  for (const gym of data.gyms) {
    const id = cityKey(gym);
    if (!cities.has(id)) cities.set(id, {id, label:gym.city?.trim() || '未填写城市'});
  }
  return {
    cities:[...cities.values()].sort((a, b) => Number(!a.id) - Number(!b.id) || byName(a, b)),
    // The same catalog equipment universe as gym links, including built-ins.
    equipment:catalogEquipment(data).map(item => ({id:item.id, label:title(item), detail:item.model})).sort(byName),
  };
}

export function matchingGyms(data, ordered, cities, equipment, name = '') {
  const term = fold(name);
  if (!term && !cities.size && !equipment.size) return ordered;
  const matches = new Map();
  if (equipment.size) {
    for (const link of data.gym_equipment) {
      if (!equipment.has(link.equipment_id)) continue;
      if (!matches.has(link.gym_id)) matches.set(link.gym_id, new Set());
      matches.get(link.gym_id).add(link.equipment_id);
    }
  }
  return ordered.filter(gym => (!term || fold(gym.name).includes(term)) &&
    (!cities.size || cities.has(cityKey(gym))) &&
    (!equipment.size || matches.get(gym.id)?.size === equipment.size));
}

// Counts keep the name search and the other committed facet.
function facetCounts(data, ordered, selection, key) {
  const scoped = matchingGyms(data, ordered,
    key === 'cities' ? new Set() : selection.cities,
    key === 'equipment' ? new Set() : selection.equipment, selection.name);
  const counts = new Map();
  if (key === 'cities') {
    for (const gym of scoped) {
      const id = cityKey(gym);
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  } else {
    const ids = new Set(scoped.map(gym => gym.id));
    const distinct = new Map();
    for (const {gym_id, equipment_id} of data.gym_equipment) {
      if (!ids.has(gym_id)) continue;
      if (!distinct.has(equipment_id)) distinct.set(equipment_id, new Set());
      distinct.get(equipment_id).add(gym_id);
    }
    for (const [id, gyms] of distinct) counts.set(id, gyms.size);
  }
  return { counts, total: scoped.length };
}

function chooseFilter({ label, searchable, options, selected, invoker, apply, counts, total, equipmentById, media }) {
  const p = sheet('选择' + label, '取消', 'picker');
  p.dialog.classList.add('gym-filter-picker');
  const draft = new Set(selected);
  const done = button('完成', () => { p.dialog.close(); apply(draft); }, 'link-picker-done');
  p.dialog.querySelector('.bar-tools').append(done);
  p.dialog.addEventListener('close', () => {
    if (invoker.isConnected && !invoker.closest('[hidden]')) invoker.focus({preventScroll:true});
  }, {once:true});
  const prompt = hint(searchable ? '多选时，只显示拥有全部所选器械的健身房。' : '多选时，显示任一所选城市的健身房。');
  const count = el('p', 'gym-filter-pick-count');
  count.setAttribute('role', 'status');
  function showCount() { count.textContent = '已选 ' + draft.size + ' 项'; }
  const rows = el('div', 'link-choices'+(searchable?' catalog-list':''));
  rows.setAttribute('role', 'group');
  rows.setAttribute('aria-label', label + '选项');
  const searchUI=searchable?catalogSearch('搜索品牌、器械或型号'):null;
  const search=searchUI?.search;
  const urls=searchable ? photoURLs() : null;
  if (urls) p.dialog.addEventListener('close', urls.release, { once:true });
  if (search) {
    search.type = 'search';
    search.autocomplete = 'off';
    search.autocapitalize = 'none';
    search.setAttribute('autocorrect', 'off');
    search.spellcheck = false;
    search.enterKeyHint = 'search';
  }
  const all = el('span', 'facet-count', '全部' + label + ' ' + total);
  p.body.append(el('div', 'link-picker gym-filter-picker-body',
    ...(search ? [catalogTools(searchUI.view)] : []), prompt,
    el('div', 'gym-filter-count-line', count, all), rows));

  const entries = options.map(option => ({...option, keywords:fold([option.label, option.detail].filter(Boolean).join(' '))}));
  function updateChoices() {
    const terms = fold(search?.value).split(/\s+/);
    const hits = entries.filter(entry => terms.every(term => entry.keywords.includes(term)));
    if(searchUI)searchUI.erase.hidden=!search.value;
    rows.replaceChildren(...hits.map(({id, label, detail}) => {
      const box = el('input');
      box.type = 'checkbox';
      box.value = id;
      box.checked = draft.has(id);
      box.onchange = () => {
        if (box.checked) draft.add(id);
        else draft.delete(id);
        showCount();
      };
      const matches = counts.get(id) ?? 0;
      const number = el('span', 'facet-count', String(matches));
      number.setAttribute('aria-hidden', 'true');
      box.setAttribute('aria-description', matches + ' 家健身房');
      if(searchable)return el('label','check link-choice catalog-entity-row catalog-facet-row',
        ...catalogEntity({label,detail,equipment:equipmentById.get(id)},media,urls),number,box);
      const caption = el('span', '', label);
      if (detail) caption.append(el('small', 'link-choice-detail', detail));
      return el('label', 'check link-choice', box, caption, number);
    }));
    if (!hits.length) rows.append(hint(entries.length ? '没有匹配的器械。' : '动作库里还没有可选器械。'));
  }
  if (search) {
    searchUI.erase.onclick=()=>{search.value='';updateChoices();search.focus();};
    let composing = false;
    search.addEventListener('compositionstart', () => { composing = true; });
    search.addEventListener('compositionend', () => { composing = false; updateChoices(); });
    search.oninput = event => { if (!composing && !event.isComposing) updateChoices(); };
    search.onkeydown = event => {
      if (event.key === 'Enter' && !composing && !event.isComposing && event.keyCode !== 229) {
        event.preventDefault();
        search.blur();
      }
    };
  }
  showCount();
  updateChoices();
}

export function mountGymFilters(onChange) {
  let options = {cities:[], equipment:[]};
  let latestData, latestMedia, latestOrder = [];
  const selection = {name:'', cities:new Set(), equipment:new Set()};
  const {search, erase, view} = catalogSearch('搜索健身房名称');
  search.autocapitalize = 'none';
  search.setAttribute('autocorrect', 'off');
  search.spellcheck = false;
  erase.hidden = true;
  bindCatalogSearch(search, erase, () => {
    erase.hidden = !search.value;
    const name = fold(search.value);
    if (selection.name === name) return;
    selection.name = name;
    onChange();
  });
  function reset() {
    search.value = '';
    selection.name = '';
    erase.hidden = true;
    selection.cities.clear();
    selection.equipment.clear();
  }
  const bar = el('div', 'catalog-filters gym-filter-bar');
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', '筛选健身房');
  const status = el('span');
  status.setAttribute('role', 'status');
  const clear = button('全部清除', () => {
    reset();
    for (const control of controls) control.refresh();
    onChange();
    controls[0].open.focus({preventScroll:true});
  }, 'accent');
  const summary = el('div', 'catalog-summary gym-filter-summary', status, clear);
  const element = el('div', 'gym-filters', el('div', 'catalog-tools', view, bar), summary);
  const controls = [['cities', '城市', 'gym'], ['equipment', '器械', 'type']].map(([key, label, icon]) => {
    const caption = el('span', 'clip', label);
    const glyph = catalogFilterIcon(icon);
    const arrow = el('i', 'arrow');
    arrow.setAttribute('aria-hidden', 'true');
    const open = button('', () => chooseFilter({
      label, searchable:key === 'equipment', options:options[key], selected:selection[key], invoker:open,
      ...facetCounts(latestData, latestOrder, selection, key),
      equipmentById:key === 'equipment' ? new Map(catalogEquipment(latestData).map(item=>[item.id,item])) : null,
      media:latestMedia,
      apply:next => {
        const previous = selection[key];
        selection[key] = next;
        refresh();
        onChange();
        const applied = selection[key];
        if (applied.size && (applied.size !== previous.size || [...applied].some(id => !previous.has(id)))) {
          confirmFilter(pill, status);
        }
      },
    }));
    open.setAttribute('aria-haspopup', 'dialog');
    open.append(glyph, caption, arrow);
    const remove = button('×', () => {
      selection[key].clear();
      refresh();
      onChange();
      open.focus({preventScroll:true});
    }, 'reset');
    remove.setAttribute('aria-label', '清除' + label);
    const pill = el('div', '', open, remove);
    bar.append(pill);
    function refresh() {
      const names = options[key].filter(({id}) => selection[key].has(id));
      selection[key] = new Set(names.map(({id}) => id));
      const size = names.length;
      caption.textContent = size === 0 ? label : size === 1 ? names[0].label : label + ' · ' + size;
      open.setAttribute('aria-label', size === 0 ? label : size === 1 ? label + '，' + names[0].label : label + '，已选 ' + size + ' 项');
      glyph.toggleAttribute('hidden', size > 0);
      arrow.hidden = size > 0;
      remove.hidden = size === 0;
      pill.classList.toggle('selected', size > 0);
    }
    return {open, refresh};
  });

  return {
    element,
    refresh(data, ordered, media) {
      latestData = data; latestMedia=media;
      latestOrder = ordered;
      if (!ordered.length) reset();
      options = gymFilterOptions(data);
      for (const control of controls) control.refresh();
    },
    select() {
      return matchingGyms(latestData, latestOrder, selection.cities, selection.equipment, selection.name);
    },
    get active() { return !!selection.name || selection.cities.size + selection.equipment.size > 0; },
    get emptyHint() {
      if (!selection.name) return '试试减少筛选条件。';
      return selection.cities.size || selection.equipment.size
        ? '试试其他馆名，或减少筛选条件。' : '试试只输入馆名中的几个字。';
    },
    show(count, hidden) {
      element.hidden = hidden;
      summary.hidden = !this.active;
      status.textContent = count + ' 家健身房';
    },
  };
}
