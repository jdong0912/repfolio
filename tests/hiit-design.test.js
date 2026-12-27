import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { createKit, checkSVG, read, here } from '../design/hiit/kit.mjs';
import { initial, render } from '../design/hiit/studio/engine.mjs';
import { studies } from '../design/hiit/studio/studies.mjs';
import { characters } from '../scripts/hiit/characters.mjs';
import { exerciseIcon } from '../app/hiit-model.js';

test('the offline studio reproduces both editions and every checked-in design asset', () => {
  const { assets, tools, meta } = createKit();
  for (const [path, source] of assets)
    assert(read(path) === source, 'Run node design/hiit/build.mjs --write for ' + path);
  for (const dir of ['characters', 'parts', 'examples']) {
    for (const file of readdirSync(new URL(dir + '/', here), { recursive: true })) {
      if (file.endsWith('.svg'))
        assert(assets.has(dir + '/' + file), 'Untracked by the design exporter: ' + file);
    }
  }
  for (const role of characters) {
    assert(meta.parts.filter((q) => q.owner === role).length >= 24);
    const assembled = meta.assemblies.find((q) => q.owner === role && !q.exploded);
    assert(assembled.links.length >= 20);
    assert(assembled.links.every((q) => q.gap < 0.001));
    for (const prop of ['none', 'bell', 'dumbbell', 'pair']) {
      const draft = { ...initial(role, 'farmers-walk'), canvas: 'solo', prop, lean: 12, angle: 6 };
      checkSVG(render(draft).svg, role + ' ' + prop);
    }
  }
  // The app's existing test checks the exact released HIIT filenames.
  // Check the separate design-only files and their cache boundary here.
  const files = readdirSync('dist', { recursive: true });
  const cache = JSON.parse(readFileSync('dist/sw.js', 'utf8').match(/^const ASSETS = (.+);$/m)[1]);
  const design = new Set([...assets.keys(), ...Object.keys(tools)].map((path) => path.split('/').at(-1)));
  for (const file of [...files, ...cache]) {
    assert(!design.has(file.split('/').at(-1)), file);
    assert.doesNotMatch(file, /(^|\/)design\//);
  }
  for (const icon_key of Object.keys(studies)) assert.equal(exerciseIcon({ icon_key }), '/icon-hiit.svg');
});

test('pose edits keep machine contacts fixed until detached and reject unknown input', () => {
  const kou = initial('kou', 'sandbag-lunge');
  assert.throws(() => render({ ...kou, role: 'dang' }), /Invalid Repfolio pose/);
  assert.ok(render(kou).svg.includes('id="sandbag"'));
  const doc = initial('kou', 'rower');
  const { points } = render(doc);
  doc.offsets.grip2 = [14, -31];
  doc.offsets.foot1 = [20, 7];
  const fixed = render(doc).points;
  const free = render({ ...doc, canvas: 'solo' }).points;
  for (const id of ['grip2', 'foot1']) {
    assert.deepEqual(fixed[id].raw, points[id].raw);
    assert.deepEqual(
      free[id].raw,
      points[id].raw.map((v, i) => v + doc.offsets[id][i]),
    );
  }
  for (const patch of [
    { version: 'repfolio-pose/2' },
    { key: '__proto__' },
    { svg: '<path/>' },
    { zoom: 0 },
    { role: 'other' },
    { face: '<script>' },
    { mood: 'shy' },
    { offsets: null },
    { lean: false },
    { look: NaN },
    { offsets: { ...doc.offsets, head: ['0', 45] } },
  ]) {
    assert.throws(() => render({ ...doc, ...patch }), /Invalid Repfolio pose/);
  }
});
