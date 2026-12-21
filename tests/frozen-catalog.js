import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { unzipSync } from 'fflate';
import { pack } from '../app/archive.js';
import { version } from '../app/model.js';

// Adapt the checked-in, synthetic historical test fixtures to v8 so unrelated browser
// flows retain their established fixture data. The app itself rejects these old ZIPs.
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
  const active = structuredClone(data);
  active.version = version;
  active.gyms ??= [];
  active.gym_equipment ??= [];
  for (const e of active.equipment) {
    e.type = e.cable_station ? 'cable' : 'equipment';
    delete e.cable_station;
    if (e.type === 'equipment') e.default_action_id ??=
      active.actions.find((a) => a.equipment_id === e.id && !a.archived && !a.variant)?.id ??
      active.actions.find((a) => a.equipment_id === e.id && !a.archived)?.id;
  }
  for (const a of active.actions) {
    if (a.thumbnail != null) a.image = a.thumbnail;
    delete a.thumbnail;
    if (a.equipment_id == null) {
      a.equipment_id = null;
      a.type = 'other';
      delete a.variant;
    } else delete a.name;
  }
  return { data: active, media, original, rawData: data, manifest: { kind: manifest.kind } };
}

export const catalogZIP = async (source) => Buffer.from(await (await pack(source)).arrayBuffer());
