import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { illustrationSource, illustrations } from '../app/illustration-registry.js';
import { exerciseIcon, hiitExercises } from '../app/hiit-model.js';
import { characters, studio } from '../scripts/hiit/characters.mjs';
import { framing } from '../scripts/hiit/framing.mjs';
import { draw, plates } from '../scripts/hiit/library.mjs';

const presets = hiitExercises({});
const keys = illustrations.map(({key}) => key).sort();
const files = illustrations.map(({src}) => src.slice(1)).sort();
const read = path => readFileSync(path, 'utf8');

// Check the small vocabulary emitted by this artist's tool. Its output has
// exactly one tag per line. No raw markup, URLs, events, CSS or embedded media.
function checkDrawing(path, expected) {
  const svg = read(path);
  assert.ok(svg === expected, 'Regenerate ' + path + ' with node scripts/hiit/export.mjs');
  const ids = new Set();
  const attr = / (?:width|height|viewBox|stroke-linejoin|stroke-linecap|transform|id|d|fill|stroke|stroke-width|cx|cy|rx|ry)="([a-zA-Z0-9 .#()-]+)"/g;
  for (const line of svg.trim().split('\n')) {
    const tag = line.trim().replace(' xmlns="http://www.w3.org/2000/svg"', '').replace(attr, '');
    assert.match(tag, /^<(?:svg|g|\/svg|\/g|path\/|ellipse\/)>$/);
    assert.doesNotMatch(line, /url\s*\(|undefined|NaN|Infinity/i);
    const id = line.match(/ id="([^"]+)"/)?.[1];
    if (id) {
      assert(!ids.has(id), path + ' repeats layer ' + id);
      ids.add(id);
    }
  }
}

test('existing HIIT preset artwork still resolves without needing explicit bindings', () => {
  for (const row of presets) {
    assert.equal(exerciseIcon(row), illustrationSource(row.icon_key));
    assert(illustrationSource(row.icon_key));
  }
});

test('all registered masters reproduce their drawings, preserving both original preset editions', () => {
  assert.deepEqual(Object.keys(plates).sort(), keys);
  assert.deepEqual(Object.keys(framing).sort(), keys);
  for (const { key, character } of illustrations) {
    const roles = character ? [character] : characters;
    assert.deepEqual(Object.keys(framing[key]).sort(), [...roles].sort(), key);
    if (presets.some(row => row.icon_key === key)) assert.equal(character, undefined);
  }
  for (const character of characters) {
    const root = 'art/hiit/' + character;
    checkDrawing(root + '.svg', studio(character, { model: true }).contactSheet());
    const masters = illustrations.filter(art => !art.character || art.character === character);
    assert.deepEqual(readdirSync(root).sort(), masters.map(art => art.src.slice(1)).sort());
    for (const { key, src } of masters) {
      checkDrawing(root + src, draw(character, key, framing[key][character]));
    }
  }
});

test('build and precache contain exactly one complete illustration edition at the registry URLs', () => {
  const isArtwork = file => /^hiit-.*\.svg$/.test(file);
  assert.deepEqual(readdirSync('dist').filter(isArtwork).sort(), files);
  const assets = JSON.parse(read('dist/sw.js').match(/^const ASSETS = (.+);$/m)[1]);
  assert.deepEqual(assets.map(url => url.slice(1)).filter(isArtwork).sort(), files);
  const editions = characters.filter(edition => illustrations.every(({ src, character }) =>
    read('dist' + src) === read('art/hiit/' + (character ?? edition) + src)));
  assert.equal(editions.length, 1, 'Mixed or stale release artwork');
});
