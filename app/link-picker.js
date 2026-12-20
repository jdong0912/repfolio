import { button, el, field, hint, input } from './ui.js';
import { gymTitle, linkGyms, newId } from './model.js';

const normalize = (value) => value.normalize('NFKC').toLowerCase().trim();

export function linkPicker(panel, { title, searchLabel, options, selected, empty, save, refresh, invoker }) {
  const before = new Set(selected);
  const draft = new Set(before);
  const search = input(searchLabel);
  search.type = 'search';
  search.name = 'filter';
  search.autocomplete = 'off';
  search.autocapitalize = 'none';
  search.setAttribute('autocorrect', 'off');
  search.spellcheck = false;
  search.enterKeyHint = 'search';
  const count = hint('');
  const choices = el('div', 'link-choices');
  const form = el('form', 'link-picker', field(searchLabel, search), count, choices);
  form.id = 'link-picker-' + newId();
  const done = button('完成', null, 'link-picker-done');
  done.type = 'submit';
  done.setAttribute('form', form.id);
  const back = panel.replace(title, form, done, invoker);
  const entries = options.map((item) => ({
    ...item, keywords: normalize([item.label, item.detail, item.extra].filter(Boolean).join(' ')),
  }));
  let composing = false;

  function showCount() {
    count.textContent = '已选 ' + draft.size + ' 项';
  }
  function showMatches() {
    const terms = normalize(search.value).split(/\s+/);
    const rows = entries.filter((item) => terms.every((term) => item.keywords.includes(term)));
    choices.replaceChildren(...rows.map(({ id, label, detail }) => {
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
      const caption = el('span', '', label);
      if (detail) caption.append(el('small', 'link-choice-detail', detail));
      return el('label', 'check link-choice', box, caption);
    }));
    if (!rows.length) choices.append(hint(entries.length ? '没有匹配的结果。' : empty));
  }
  search.addEventListener('compositionstart', () => { composing = true; });
  search.addEventListener('compositionend', () => {
    composing = false;
    showMatches();
  });
  search.oninput = (event) => {
    if (!composing && !event.isComposing) showMatches();
  };
  search.onkeydown = (event) => {
    if (event.key === 'Enter' && !composing && !event.isComposing && event.keyCode !== 229) {
      event.preventDefault();
      search.blur();
    }
  };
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
  showMatches();
}

export function equipmentGymAssociation(panel, { equipmentId, current, commitLinks, editable }) {
  const gymIds = (catalog) => new Set(catalog.gym_equipment
    .filter((link) => link.equipment_id === equipmentId).map((link) => link.gym_id));
  const summary = hint('');
  function refresh() {
    const catalog = current().data;
    const linked = gymIds(catalog);
    const names = catalog.gyms.filter((gym) => linked.has(gym.id)).map(gymTitle);
    summary.textContent = names.length ? names.join('、') : '尚未关联健身房';
  }
  refresh();
  if (!editable) return summary;

  const edit = button('编辑', () => {
    const catalog = current().data;
    const options = catalog.gyms
      .map((gym) => ({ id: gym.id, label: gym.name, detail: gym.city }))
      .sort((a, b) => a.label.localeCompare(b.label, 'zh-Hans') || a.id.localeCompare(b.id));
    linkPicker(panel, {
      title: '所在健身房', searchLabel: '搜索健身房或城市', options,
      selected: gymIds(catalog), empty: '还没有健身房。可先到「健身房」添加。',
      save: (selected) => commitLinks((draft) => linkGyms(draft, equipmentId, selected)),
      refresh, invoker: edit,
    });
  }, 'accent');
  edit.setAttribute('aria-label', '编辑所在健身房');
  return el('div', 'detail-association',
    el('div', 'association-line', el('h3', '', '所在健身房'), edit),
    summary
  );
}
