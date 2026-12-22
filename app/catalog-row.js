import { el, button, image } from './ui.js';
import { displayVariant } from './model.js';
import { isCableStation } from './cable-catalog.js';

const typeIcons = Object.freeze({
  dumbbell: './icon-dumbbell.svg', barbell: './icon-barbell.svg', smith: './icon-smith.svg',
  cable: './icon-cable.svg', equipment: './icon-equipment.svg', other: './icon-other.svg',
});
export const typeIcon = type => typeIcons[type] ?? '';
const glyphs = {
  empty: 'M3 10v4m4-7v10m10-10v10m4-7v4M7 12h10',
  note: 'M4 3h16v13l-5 5H4ZM14 21v-6h6M8 8h8m-8 4h4',
};
function glyph(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const path = document.createElementNS(ns, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', glyphs[name]);
  svg.append(path);
  return svg;
}

export const catalogGroupHeading = (tag, label) => el(tag, 'catalog-group-heading', label);

// Both views show the equipment image, regardless of which use matched the filters.
export function catalogRow(row, media, urls, open, mode = null, { showNote = true } = {}) {
  const { equipment, actions, label } = row;
  const src = urls.get(media.get(row.snapshotImage ?? (row.directAction ? actions[0]?.image : equipment?.image))) || typeIcon(row.type);
  const text = el('span', 'title', label);
  const caption = el('span', 'caption', text);
  const variants = actions.map((a) => displayVariant(a.variant)).filter(Boolean);
  if (variants.length && !row.directAction) {
    const subtitle = isCableStation(equipment) && variants.length > 3
      ? variants.slice(0, 2).join(' / ') + ' 等 ' + variants.length + ' 个用法' : variants.join(' / ');
    caption.append(el('span', 'sub', subtitle));
  }
  if (showNote && actions.some((a) => a.notes)) {
    const note = el('span', 'note', glyph('note'));
    note.setAttribute('aria-label', '有备注');
    note.role = 'img';
    text.append(note);
  }
  const item = button(
    el('span', 'thumb', src ? image(src) : glyph('empty')),
    () => open(row),
    'row' + (row.boundary ? ' boundary' : '')
  );
  const arrow = el('i', 'arrow');
  arrow.setAttribute('aria-hidden', 'true');
  if (mode?.direct) {
    item.setAttribute('aria-pressed', String(mode.selected));
    item.disabled = mode.existing;
    if (mode.selected || mode.existing) {
      caption.append(el('span', 'workout-picked', mode.existing ? '已在本次训练' : '已选'));
    }
    arrow.classList.add('workout-direct-mark');
    if (mode.selected || mode.existing) arrow.textContent = '✓';
  } else if (mode) {
    item.setAttribute('aria-expanded', String(mode.expanded));
    arrow.classList.add(mode.expanded ? 'row-expanded' : 'row-collapsed');
    if (mode.checked) caption.append(el('span', 'workout-picked', '已选 ' + mode.checked + ' 个'));
  }
  item.append(caption, arrow);
  item.dataset.equipmentId = equipment?.id || '';
  item.dataset.actionIds = actions.map((a) => a.id).join(',');
  return item;
}

