import { el, button, image } from './ui.js';
import { parts, displayVariant } from './model.js';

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

// Both views use the same computed query row, photo precedence and detail callback.
export function catalogRow(row, media, urls, open) {
  const { equipment, actions, label, part } = row;
  const src = urls.get(
    media.get((actions.length === 1 && actions[0].thumbnail) || equipment?.image)
  );
  const text = el('span', 'title', label);
  const caption = el('span', 'caption', text);
  const variants = actions.map((a) => displayVariant(a.variant)).filter(Boolean);
  if (variants.length) caption.append(el('span', 'sub', variants.join(' / ')));
  if (actions.some((a) => a.notes)) {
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
  item.append(caption, el('span', 'part', parts[part]), arrow);
  item.dataset.equipmentId = equipment?.id || '';
  item.dataset.actionIds = actions.map((a) => a.id).join(',');
  return item;
}

