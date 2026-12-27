// Default writes the ignored offline tools only. --check is entirely read-only.
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createKit, here, read } from './kit.mjs';
const args = process.argv.slice(2);
if (args.length > 1 || (args.length && !['--check', '--write'].includes(args[0])))
  throw Error('Usage: node design/hiit/build.mjs [--check | --write]');
const { assets, tools, meta } = createKit();
function save(path, src) {
  const url = new URL(path, here);
  assert(url.href.startsWith(here.href));
  mkdirSync(new URL('.', url), { recursive: true });
  writeFileSync(url, src);
}
if (args[0] === '--write') for (const [path, source] of assets) save(path, source);
if (args[0] === '--check')
  for (const [path, source] of assets) assert(source === read(path), 'Stale design asset: ' + path);
console.log(
  meta.parts.length,
  'parts,',
  meta.parts.reduce((n, p) => n + p.sockets.length, 0),
  'sockets,',
  meta.assemblies.length,
  'assemblies',
);
if (args[0] !== '--check') {
  for (const [path, source] of Object.entries(tools)) {
    save('out/' + path, source);
    console.log('design/hiit/out/' + path);
  }
} else console.log('Verified', assets.size, 'design files');
