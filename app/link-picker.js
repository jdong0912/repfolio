import { button, el, hint } from './ui.js';
import { gymTitle, linkGyms, newId } from './model.js';
import { gymDisplayOrder } from './gym-order.js';
import { catalogSearch, catalogTools, mountCatalog } from './list.js';
import { catalogEntity, catalogUsesLabel } from './catalog-row.js';
import { photoURLs } from './photos.js';

const normalize = (value) => value.normalize('NFKC').toLowerCase().trim();

export function linkPicker(panel, { title, searchLabel, options, selected, empty, save, refresh, invoker, media, equipmentCatalog = null }) {
  const before = new Set(selected);
  const draft = new Set(before);
  const {search,erase,view}=catalogSearch(searchLabel);
  const urls=photoURLs();
  search.name = 'filter';
  search.autocomplete = 'off';
  search.autocapitalize = 'none';
  search.setAttribute('autocorrect', 'off');
  search.spellcheck = false;
  search.enterKeyHint = 'search';
  const count = equipmentCatalog ? el('span') : hint('');
  const filters = equipmentCatalog ? el('div','catalog-filters') : null;
  const summary = equipmentCatalog ? el('div','catalog-summary equipment-picker-summary',
    el('span'), count, button('清空搜索和筛选')) : null;
  const choices = el('div', 'link-choices catalog-list');
  const form = el('form', 'link-picker', catalogTools(view, filters), summary || count, choices);
  if (equipmentCatalog) {
    filters.setAttribute('aria-label', '筛选');
    summary.firstElementChild.setAttribute('role', 'status');
    count.setAttribute('role', 'status');
  }
  form.id = 'link-picker-' + newId();
  const done = button('完成', null, 'link-picker-done');
  done.type = 'submit';
  done.setAttribute('form', form.id);
  let catalog;
  const back = panel.replace(title, form, done, invoker, { backdrop: 'picker', onLeave:() => {
    urls.release();
    catalog?.release();
    if (equipmentCatalog) panel.dialog.classList.remove('equipment-link-sheet');
  } });
  if (equipmentCatalog) panel.dialog.classList.add('equipment-link-sheet');
  const entries = (options ?? []).map((item) => ({
    ...item, keywords: normalize([item.label, item.detail, item.extra].filter(Boolean).join(' ')),
  }));
  let composing = false;

  function showCount() {
    count.textContent = '已选 ' + draft.size + ' 项';
  }
  function choice(option, media, urls) {
    const {id}=option;
    const box = el('input');
    box.type = 'checkbox';
    box.name = 'selection';
    box.value = id;
    box.checked = draft.has(id);
    box.onchange = () => {
      if (box.checked) draft.add(id);
      else draft.delete(id);
      showCount();
    };
    return el('label','check link-choice catalog-entity-row',...catalogEntity(option,media,urls),box);
  }
  function showMatches() {
    const terms = normalize(search.value).split(/\s+/);
    const rows = entries.filter((item) => terms.every((term) => item.keywords.includes(term)));
    erase.hidden=!search.value;
    choices.replaceChildren(...rows.map(option => choice(option, media, urls)));
    if (!rows.length) choices.append(hint(entries.length ? '没有匹配的结果。' : empty));
  }
  search.addEventListener('compositionstart', () => { composing = true; });
  search.addEventListener('compositionend', () => {
    composing = false;
    if (!equipmentCatalog) showMatches();
  });
  if (!equipmentCatalog) {
    search.oninput = (event) => {
      if (!composing && !event.isComposing) showMatches();
    };
    search.onkeydown = (event) => {
      if (event.key === 'Enter' && !composing && !event.isComposing && event.keyCode !== 229) {
        event.preventDefault();
        search.blur();
      }
    };
    erase.onclick=()=>{search.value='';showMatches();search.focus();};
  }
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (composing || done.disabled) return;
    if (draft.size === before.size && [...draft].every((id) => before.has(id))) {
      back();
      return;
    }
    done.disabled = true;
    let saved = false;
    try {
      await panel.run(async () => {
        await save(draft);
        saved = true;
      });
      if (saved) {
        refresh();
        back();
      }
    } finally {
      done.disabled = false;
    }
  };
  showCount();
  if (equipmentCatalog) {
    catalog = mountCatalog({
      current: equipmentCatalog, search, erase, filters, content:choices, rows:choices, summary,
      groupHeadingTag:'h3', equipmentPartHeadings:true, rowCounts:true, equipmentPicker:true,
      showRow(row, media, urls) {
        return choice({
          id:row.equipment.id, equipment:row.equipment, label:row.label,
          detail:[row.equipment.model, catalogUsesLabel(row)].filter(Boolean).join(' · '),
        }, media, urls);
      },
    });
  } else showMatches();
}

export function equipmentGymAssociation(panel, { equipmentId, current, commitLinks, editable }) {
  const gymIds = (catalog) => new Set(catalog.gym_equipment
    .filter((link) => link.equipment_id === equipmentId).map((link) => link.gym_id));
  const value = el('span', 'association-value');
  const namesList = el('ul', 'association-names');
  const cells = [el('span', 'association-label', '所在健身房'), value];
  function refresh() {
    const catalog = current().data;
    const linked = gymIds(catalog);
    const venues = gymDisplayOrder(catalog).filter((gym) => linked.has(gym.id));
    const names = venues.map(gymTitle);
    value.title = names.join('、');
    value.classList.toggle('many', names.length > 1);
    value.replaceChildren(names.length > 1
      ? el('span', 'association-first', venues[0].name)
      : (names[0] || '未关联'));
    if (names.length > 1) value.append(el('span', 'association-count', '等 ' + names.length + ' 家'));
    namesList.replaceChildren(...names.map((name) => el('li', '', name)));
    return names.length;
  }
  const count = refresh();
  if (!editable) {
    if (count < 2) return el('div', 'detail-association association-row', ...cells);
    return el('details', 'detail-association association-disclosure',
      el('summary', 'association-row', ...cells, el('span', 'association-chevron')), namesList);
  }

  const edit = button('', () => {
    const catalog = current().data;
    const options = gymDisplayOrder(catalog)
      .map((gym) => ({ id: gym.id, label: gym.name, detail: gym.city, gym }));
    linkPicker(panel, {
      title: '所在健身房', searchLabel: '搜索健身房或城市', options,
      selected: gymIds(catalog), empty: '还没有健身房。可先到「健身房」添加。',
      save: (selected) => commitLinks((draft) => linkGyms(draft, equipmentId, selected)),
      refresh, invoker: edit, media: current().media,
    });
  }, 'accent');
  edit.className = 'association-row association-edit';
  edit.setAttribute('aria-label', '编辑所在健身房');
  edit.append(...cells, el('span', 'association-chevron'));
  return el('div', 'detail-association', edit);
}
