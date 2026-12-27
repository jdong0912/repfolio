import assert from 'node:assert/strict';
import { illustrations } from '../app/illustration-registry.js';

const strength = illustrations.filter(art => art.character === 'kou');
const id = key => 'art-' + key;

// Reuse the synthetic install, device and offline restart in currentCatalogOffline.
export function strengthSamples() {
  const samples = strength.map(({ key, name }) => {
    const family = key.split('-')[0];
    const type = ['dumbbell', 'barbell', 'smith'].includes(family) ? family : 'other';
    return { id: id(key), name, type, equipment_id: null, muscle_tags: ['back'], illustration_key: key };
  });
  return [
    ...samples,
    { ...samples[0], id: 'photo-art', name: '照片优先', image: 'media/sample.png' },
    { ...samples[0], id: 'future-art', name: '未知插画', type: 'smith', illustration_key: 'future-art' },
  ];
}

export async function checkStrengthArtwork(page) {
  const list = page.locator('#rows');
  const rows = list.locator('[data-action-ids^="art-"]');
  assert.equal(await rows.count(), strength.length);
  const results = await rows.evaluateAll(async nodes => {
    // A decoded SVG can still be blank. Sample the disconnected list at
    // device resolution, using one canvas allocation and one readback.
    const images = nodes.map(node => node.querySelector('.thumb img.catalog-illustration'));
    await Promise.all(images.map(img => img.decode()));
    const side = 48 * devicePixelRatio;
    const columns = Math.ceil(Math.sqrt(images.length));
    const canvas = document.createElement('canvas');
    canvas.width = side * columns;
    canvas.height = side * Math.ceil(images.length / columns);
    const ctx = canvas.getContext('2d');
    const tiles = images.map((img, i) => {
      const x = (i % columns) * side;
      const y = Math.floor(i / columns) * side;
      ctx.drawImage(img, x, y, side, side);
      return { x, y, img, row: nodes[i] };
    });
    const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    return tiles.map(({ x, y, img, row }) => {
      let covered = 0;
      for (let v = y; v < y + side; v++) {
        let alpha = 4 * (v * canvas.width + x) + 3;
        for (let u = 0; u < side; u++, alpha += 4) if (rgba[alpha] === 255) covered++;
      }
      const { width, height } = img.getBoundingClientRect();
      return [row.dataset.actionIds, [
        img.getAttribute('src'), width, height, row.getBoundingClientRect().height,
        getComputedStyle(img).padding, getComputedStyle(img.parentNode).borderRadius,
        side, covered > side * side * 0.05,
      ]];
    });
  });
  const byId = new Map(results);
  for (const { key, src } of strength) {
    assert.deepEqual(byId.get(id(key)), [src, 48, 48, 66, '0px', '15px', 144, true], key);
  }
  const photo = list.locator('[data-action-ids="photo-art"] img');
  assert.match(await photo.getAttribute('src'), /^blob:/);
  assert.equal(await photo.evaluate(async img => { await img.decode(); return img.naturalWidth; }), 192);
  assert.equal(await list.locator('[data-action-ids="future-art"] img').getAttribute('src'), './icon-smith.svg');
  console.log('Offline strength artwork: ' + strength.length + ' rendered at 48 CSS px, 3x, photo and fallback intact');
}
