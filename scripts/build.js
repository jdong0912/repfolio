import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { illustrations } from '../app/illustration-registry.js';

// One file per URL. A character-specific master stays the same in either build.
const character = process.env.REPFOLIO_HIIT_CHARACTER ?? 'kou';
if (!['kou', 'dang'].includes(character)) throw new Error('Expected HIIT character kou or dang');

// Explicit allowlist: the runtime has no catalog inputs and cannot pick up local backups.
// A malformed or duplicated registered key is a build error, not a path
// from which the build may copy arbitrary files.
const artworkFiles = new Map(illustrations.map(({ key, src, character: owner = character }) => {
  if (!/^[a-z][a-z0-9-]*$/.test(key) || src !== `/hiit-${key}.svg`) throw new Error('Invalid illustration registry entry');
  if (!['kou', 'dang'].includes(owner)) throw new Error('Invalid illustration character');
  return [src.slice(1), owner];
}));
if (artworkFiles.size !== illustrations.length) throw new Error('Duplicate illustration registry key');
const app = [
  'index.html',
  'style.css',
  'main.js', 'manual-update.js',
  'hiit.js', 'hiit-model.js', 'wod.js', 'wod-model.js', 'hiit.css', 'icon-hiit.svg',
  'hiit-heart-rate.js', 'hiit-timer.js', 'hiit-timer-model.js', 'hiit-timer-audio.js', 'hiit-timer-samples.js', 'hiit-audio-probe.js', 'hiit-timer.css',
  'illustration-registry.js', 'illustration-field.js',
  ...artworkFiles.keys(),
  'journey.js', 'journey-model.js', 'motion.js',
  'journey.css', 'journey-cover.svg', 'journey-prints.svg',
  'moments.js',
  'moment-model.js',
  'moment-media.js',
  'moments.css',
  'plans.js',
  'plan-layers.svg',
  'plan-traces.svg',
  'plan-model.js',
  'venue-plan-model.js',
  'venue-plans.js',
  'venue-group-list.js',
  'venue-group-list.css',
  'plans.css',
  'color-rules.js',
  'inbox.js',
  'inbox-candidate.js',
  'storage.js',
  'model.js',
  'query.js',
  'archive.js',
  'zip-store.js',
  'schema.js',
  'photos.js',
  'photo-field.js',
  'catalog-row.js',
  'icon-dumbbell.svg',
  'icon-barbell.svg',
  'icon-equipment.svg',
  'icon-cable.svg',
  'icon-smith.svg',
  'icon-other.svg',
  'list.js',
  'list-order.js',
  'gym-filters.js',
  'gyms.js',
  'gym-order.js',
  'gyms.css',
  'editors.js',
  'equipment-detail.js',
  'cable-catalog.js',
  'cable-detail.js',
  'link-picker.js',
  'backup.js',
  'analysis-export.js',
  'capacity-overview.js',
  'capacity.css',
  'cardio-model.js',
  'cardio-icons.js',
  'cardio.js',
  'cardio.css',
  'workout-model.js',
  'plan-training-model.js', 'plan-training.js',
  'action-history.js',
  'day-order.js',
  'day-order-sheet.js',
  'calendar-plan.js',
  'workout-calendar.js',
  'workout-calendar.css',
  'workout-dial.svg',
  'workouts.js',
  'workouts.css',
  'ui.js',
  'manifest.webmanifest',
  '_headers',
];
rmSync('dist', { force: true, recursive: true });
mkdirSync('dist');
const hash = createHash('sha256');
function emit(name, contents) {
  hash.update(name).update(contents);
  writeFileSync('dist/' + name, contents);
}
for (const name of app) {
  const folder = artworkFiles.has(name) ? 'art/hiit/' + artworkFiles.get(name) + '/' : 'app/';
  const source = readFileSync(folder + name, 'utf8');
  emit(name, name === 'zip-store.js' ? source.replace("from 'fflate'", "from './zip.js'") : source);
}
emit('zip.js', readFileSync('node_modules/fflate/esm/browser.js'));
emit('fflate-LICENSE.txt', readFileSync('node_modules/fflate/LICENSE'));
const assets = [
  '/',
  ...app.filter((n) => !['_headers', 'index.html'].includes(n)).map((n) => '/' + n),
  '/zip.js',
  '/apple-touch-icon.png',
  '/icon-192.png',
  '/icon-512.png',
];
const worker = readFileSync('app/sw.js', 'utf8');
const revision = hash
  .update(worker)
  .update(readFileSync('scripts/icons.py'))
  .digest('hex')
  .slice(0, 16);
// Same build ID in the document, network-only marker and service worker.
// The marker is intentionally outside ASSETS: an offline cache cannot assert freshness.
writeFileSync('dist/index.html', readFileSync('dist/index.html', 'utf8').replace('__REV__', revision));
writeFileSync('dist/app-version.json', JSON.stringify({release:revision}));
writeFileSync(
  'dist/sw.js',
  worker.replace('__ASSETS__', JSON.stringify(assets)).replace('__REV__', revision)
);

// Server-only Pages entry points: in the verified release artifact, never in the SW's asset list.
writeFileSync('dist/_worker.js', readFileSync('edge/inbox-gateway.js'));
writeFileSync('dist/_routes.json', readFileSync('edge/inbox-routes.json'));
