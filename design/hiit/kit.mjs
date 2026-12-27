import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { illustrations } from '../../app/illustration-registry.js';
import { characters, studio } from '../../scripts/hiit/characters.mjs';
import { framing } from '../../scripts/hiit/framing.mjs';
import { plates, draw } from '../../scripts/hiit/library.mjs';
import { initial, render } from './studio/engine.mjs';
import { studies } from './studio/studies.mjs';
import { build } from './parts/design.mjs';
import { assemble } from './parts/assemble.mjs';
import { partners } from './examples/cover.mjs';
import { pages } from './pages.mjs';

export const here = new URL('./', import.meta.url);
export const read = (path) => readFileSync(new URL(path, here), 'utf8');
export const roster = illustrations.map(({ key, name, character }) => [
  key, name, false, character ? [character] : characters,
]);
export const views = ['front', 'turn', 'profile', 'back', 'think', 'greet'];

// Small static vocabulary shared with the app. The editor only inserts trusted
// generated shapes into its canvas. A pose JSON can never supply SVG strings.
export function checkSVG(svg, name) {
  const ids = new Set();
  const attr =
    / (?:width|height|viewBox|stroke-linejoin|stroke-linecap|transform|id|d|fill|stroke|stroke-width|cx|cy|rx|ry)="[a-zA-Z0-9 .#()-]+"/g;
  for (const line of svg.trim().split('\n')) {
    const tag = line.trim().replace(' xmlns="http://www.w3.org/2000/svg"', '').replace(attr, '');
    assert.match(tag, /^<(?:svg|g|\/svg|\/g|path\/|ellipse\/)>$/, name);
    assert.doesNotMatch(line, /url\s*\(|undefined|NaN|Infinity/i, name);
    const id = line.match(/ id="([^"]+)"/)?.[1];
    if (id) {
      assert(!ids.has(id), name + ' duplicate ' + id);
      ids.add(id);
    }
  }
}

export function createKit() {
  const expected = roster.map(([key]) => key).sort();
  assert.deepEqual(Object.keys(plates).sort(), expected);
  assert.deepEqual(Object.keys(framing).sort(), expected);
  const assets = new Map();
  function svg(name, data) {
    assert(!assets.has(name), name);
    checkSVG(data, name);
    assets.set(name, data);
  }
  const menu = [...roster];
  for (const [key, study] of Object.entries(studies)) {
    assert(/^[a-z][a-z0-9-]*$/.test(key) && !(key in plates), 'Invalid or conflicting study key: ' + key);
    menu.push([key, study.name, true, characters]);
  }
  for (const [key, , study, roles] of menu) {
    const frames = study ? studies[key].frame : framing[key];
    assert.deepEqual(Object.keys(frames).sort(), [...roles].sort(), 'Wrong set of frames: ' + key);
  }
  for (const c of characters) {
    for (const view of views)
      svg('characters/' + c + '/' + view + '.svg', studio(c, { model: true }).modelSheet(view));
    for (const [key, , study, roles] of menu) {
      if (!roles.includes(c)) continue;
      const pose = render(initial(c, key));
      assert.equal(Object.keys(pose.points).length, 14, key);
      if (study) svg('examples/' + c + '-' + key + '.svg', pose.svg);
      else assert(pose.svg === draw(c, key, framing[key][c]), 'Editor drift: ' + c + ' ' + key);
    }
  }
  svg('examples/Partners.svg', partners());
  for (const id of ['kou-listen', 'dang-ready']) {
    svg('examples/' + id + '.svg', render(JSON.parse(read('examples/' + id + '.json'))).svg);
  }
  const parts = build();
  const poses = characters.flatMap((c) => [assemble(parts, c), assemble(parts, c, true)]);
  const index = ({ svg: source, ...data }) => {
    const file = data.group ? 'art/' + data.owner + '/' + data.slug + '.svg' : 'layers/' + data.id + '.svg';
    svg('parts/' + file, source);
    return { ...data, file, sha256: createHash('sha256').update(source).digest('hex') };
  };
  const meta = {
    version: 1,
    coordinates: 'SVG viewBox units, +x right, +y down, origin top left',
    parts: parts.map(index),
    assemblies: poses.map(index),
  };
  assets.set('parts/index.json', JSON.stringify(meta, null, 2) + '\n');
  return { assets, meta, tools: pages(menu, parts, poses) };
}
