import { el, button, image } from './ui.js';
import { displayVariant, standaloneTypes } from './model.js';
import { illustrationSource } from './illustration-registry.js';
import { isCableStation } from './cable-catalog.js';

const typeIcons = Object.freeze({
  dumbbell: './icon-dumbbell.svg', barbell: './icon-barbell.svg', smith: './icon-smith.svg',
  cable: './icon-cable.svg', equipment: './icon-equipment.svg', other: './icon-other.svg',
});
export const typeIcon = type => typeIcons[type] ?? '';
export const standaloneImageSource = (action, media, urls) =>
  urls.get(media.get(action.image)) ||
  (standaloneTypes.includes(action.type) ? illustrationSource(action.illustration_key) : null) || typeIcon(action.type);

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

function gymAvatar() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 48 48');
  svg.setAttribute('class', 'gym-avatar');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const shapes = [
    ['rect', { x: 1, y: 1, width: 46, height: 46, rx: 13, class: 'gym-avatar-tile' }],
    ['path', { d: 'M12 36h24M15 36V22a9 9 0 0 1 18 0v14', class: 'gym-avatar-door' }],
    ['path', { d: 'M18 27h12m-9-4v8m6-8v8', class: 'gym-avatar-barbell' }],
  ];
  for (const [tag, attrs] of shapes) {
    const shape = document.createElementNS(ns, tag);
    for (const [name, value] of Object.entries(attrs)) shape.setAttribute(name, value);
    svg.append(shape);
  }
  return svg;
}

export function gymCover(src) {
  if (!src) return gymAvatar();
  const photo = image(src);
  photo.addEventListener('error', () => photo.replaceWith(gymAvatar()), { once: true });
  return photo;
}

export const catalogGroupHeading = (tag, label) => el(tag, 'catalog-group-heading', label);

// Catalog imagery is reusable inside a non-interactive candidate row as well
// as an action picker; no copied blobs, nested buttons, or separate image cache.
export function catalogThumb(row, media, urls) {
  const photo = urls.get(media.get(row.snapshotImage ?? (row.directAction ? row.actions[0]?.image : row.equipment?.image)));
  const illustration = standaloneTypes.includes(row.type) && !row.equipment
    ? illustrationSource(Object.hasOwn(row, 'snapshotImage')
      ? row.snapshotIllustrationKey : row.directAction ? row.actions[0]?.illustration_key : null)
    : null;
  const src = photo || illustration || typeIcon(row.type);
  const picture = src ? image(src) : emptyGlyph();
  if (!photo && illustration) picture.classList.add('catalog-illustration');
  return el('span', 'thumb', picture);
}

// A list caption describes matching uses, not other uses of a multi-action machine.
export function catalogUsesLabel(row) {
  const variants = row.actions.map((action) => displayVariant(action.variant)).filter(Boolean);
  return isCableStation(row.equipment) && variants.length > 3
    ? variants.slice(0, 2).join(' / ') + ' 等 ' + variants.length + ' 个用法' : variants.join(' / ');
}

// Catalog rows show the equipment image, regardless of which use matched the filters.
export function catalogRow(row, media, urls, open, mode = null) {
  const { equipment, actions, label } = row;
  const text = el('span', 'title', label);
  const caption = el('span', 'caption', text);
  const subtitle = catalogUsesLabel(row);
  if (subtitle && !row.directAction) caption.append(el('span', 'sub', subtitle));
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


// Visual hierarchy only; retain the original full label for stale/standalone
// identities. CSS transforms the brand, not its stored text.
export function catalogTitle(label, equipment, tag='span') {
  const node=el(tag,'title',label);
  if(equipment?.brand&&equipment.name&&label===[equipment.brand,equipment.name].join(' ')) {
    node.replaceChildren(el('span','library-brand',equipment.brand),' ',equipment.name);
  }
  return node;
}
export function catalogDisplayRow(row, media, urls, open, mode=null) {
  const item=catalogRow(row,media,urls,open,mode);
  const title=item.querySelector('.title');
  title.replaceWith(catalogTitle(row.label,row.equipment));
  if(row.directAction&&!row.actions[0].image)item.classList.add('library-symbol');
  return item;
}

// Entity choices preserve their existing label/detail and native checkbox or
// single-choice button. The picture is decorative and uses the same resolver.
export function catalogEntity(option, media, urls) {
  const {label,detail,equipment,gym}=option;
  const thumb=equipment ? catalogThumb({equipment,type:equipment.type,actions:[]},media,urls)
    : el('span','thumb gym-selection-thumb',gymCover(urls.get(media.get(gym?.cover_image))));
  const caption=el('span','caption',catalogTitle(label,equipment));
  if(detail)caption.append(el('small','sub link-choice-detail',detail));
  return [thumb,caption];
}
