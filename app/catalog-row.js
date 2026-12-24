import { el, button, image } from './ui.js';
import { displayVariant } from './model.js';
import { isCableStation } from './cable-catalog.js';

const typeIcons = Object.freeze({
  dumbbell: './icon-dumbbell.svg', barbell: './icon-barbell.svg', smith: './icon-smith.svg',
  cable: './icon-cable.svg', equipment: './icon-equipment.svg', other: './icon-other.svg',
});
export const typeIcon = type => typeIcons[type] ?? '';
function emptyGlyph() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const path = document.createElementNS(ns, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', 'M3 10v4m4-7v10m10-10v10m4-7v4M7 12h10');
  svg.append(path);
  return svg;
}

export const catalogGroupHeading = (tag, label) => el(tag, 'catalog-group-heading', label);

// Catalog imagery is reusable inside a non-interactive candidate row as well
// as an action picker; no copied blobs, nested buttons, or separate image cache.
export function catalogThumb(row, media, urls) {
  const src = urls.get(media.get(row.snapshotImage ?? (row.directAction ? row.actions[0]?.image : row.equipment?.image))) || typeIcon(row.type);
  return el('span', 'thumb', src ? image(src) : emptyGlyph());
}

// Catalog rows show the equipment image, regardless of which use matched the filters.
export function catalogRow(row, media, urls, open, mode = null) {
  const { equipment, actions, label } = row;
  const text = el('span', 'title', label);
  const caption = el('span', 'caption', text);
  const variants = actions.map((a) => displayVariant(a.variant)).filter(Boolean);
  if (variants.length && !row.directAction) {
    const subtitle = isCableStation(equipment) && variants.length > 3
      ? variants.slice(0, 2).join(' / ') + ' 等 ' + variants.length + ' 个用法' : variants.join(' / ');
    caption.append(el('span', 'sub', subtitle));
  }
  const item = button(
    catalogThumb(row, media, urls),
    () => open(row),
    'row' + (row.boundary ? ' boundary' : '')
  );
  const arrow = el('i', 'arrow');
  arrow.setAttribute('aria-hidden', 'true');
  if (mode?.direct) {
    item.setAttribute('aria-pressed', String(mode.selected));
    item.disabled = mode.existing;
    if (mode.selected || mode.existing) {
      caption.append(el('span', 'workout-picked', mode.existing ? (mode.existingLabel || '已在本次训练') : '已选'));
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

