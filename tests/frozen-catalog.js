import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { unzipSync } from 'fflate';
import { pack } from '../app/archive.js';
import { upgradeLocalCatalog } from '../app/catalog-upgrade.js';

// Historic immutable bytes remain useful as independent input to the local
// migration. Test other flows with a new v7 ZIP, not via a production fallback.
export async function frozenCatalog(file, expected) {
  const original = Buffer.from(await readFile(file, 'utf8'), 'base64');
  if (expected?.zipSha256) assert.equal(createHash('sha256').update(original).digest('hex'), expected.zipSha256);
  const files = unzipSync(original);
  const json = (name) => JSON.parse(Buffer.from(files[name]).toString('utf8'));
  const data = json('data/catalog.json');
  for (const key of ['equipment', 'actions', 'gyms', 'gym_equipment']) data[key] = json('data/' + key + '.json');
  const media = new Map(Object.keys(files).filter((path) => path.startsWith('media/')).map((path) => [
    path, new Blob([files[path]], { type: 'image/' + ({ png: 'png', webp: 'webp', jpg: 'jpeg' })[path.split('.').at(-1)] }),
  ]));
  const manifest = json('manifest.json');
  const upgraded = upgradeLocalCatalog(data, media);
  return { ...upgraded, original, rawData: data, manifest: { kind: manifest.kind } };
}

export const catalogZIP = async (source) => Buffer.from(await (await pack(source)).arrayBuffer());
