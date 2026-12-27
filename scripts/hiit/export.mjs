// Authoring only. The app build copies one approved set of already drawn SVGs.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { characters, studio } from './characters.mjs';
import { plates, draw } from './library.mjs';
import { framing } from './framing.mjs';

const root = fileURLToPath(new URL('../../art/hiit/', import.meta.url));
const check = process.argv.includes('--check');
function save(file, source) {
  const path = join(root, file + '.svg');
  if (check) {
    if (source !== readFileSync(path, 'utf8')) throw Error('Stale illustration: ' + file);
  } else {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, source);
  }
}
for (const character of characters) {
  save(character, studio(character, { model: true }).contactSheet());
  for (const key of Object.keys(plates)) {
    save(character + '/hiit-' + key, draw(character, key, framing[key][character]));
  }
}
