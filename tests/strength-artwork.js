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
    // A decoded SVG can still be blank. Sample the images served by the
    // disconnected app at the list's actual device-pixel resolution.
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    return Promise.all(nodes.map(async node => {
      const img = node.querySelector('.thumb img.catalog-illustration');
      await img.decode();
      const { width, height } = img.getBoundingClientRect();
      canvas.width = width * devicePixelRatio;
      canvas.height = height * devicePixelRatio;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      return [node.dataset.actionIds, [
        img.getAttribute('src'), width, height, node.getBoundingClientRect().height,
        getComputedStyle(img).padding, getComputedStyle(img.parentNode).borderRadius,
        canvas.width, canvas.height, rgba.some((c, i) => i % 4 === 3 && c === 255),
      ]];
    }));
  });
  const byId = new Map(results);
  for (const { key, src } of strength) {
    assert.deepEqual(byId.get(id(key)), [src, 48, 48, 66, '0px', '15px', 144, 144, true], key);
  }
  const photo = list.locator('[data-action-ids="photo-art"] img');
  assert.match(await photo.getAttribute('src'), /^blob:/);
  assert.equal(await photo.evaluate(async img => { await img.decode(); return img.naturalWidth; }), 192);
  assert.equal(await list.locator('[data-action-ids="future-art"] img').getAttribute('src'), './icon-smith.svg');
  console.log('Offline strength artwork: ' + strength.length + ' rendered at 48 CSS px, 3x, photo and fallback intact');
}
