import assert from 'node:assert/strict';

// Preserve local order and the original REPFOLIO_WEBKIT_SHARD shortcuts.
const gyms = ['gymSetup', 'gymInventory'];
const workout = ['workoutUI', 'workoutData'];
export const groups = Object.freeze(['library', ...gyms, 'offline', 'cable', ...workout, 'cardio']);

export function groupsForShard(shard) {
  if (shard === undefined) return groups;
  if (shard === 'gyms') return gyms;
  if (shard === 'workout') return workout;
  if (!groups.includes(shard)) throw new Error('Unknown synthetic browser test group: ' + shard);
  return [shard];
}

// On hosted runners two Chromium processes fit comfortably. Concurrent
// WebKit processes compete for CPU, especially during storage recovery.
const chromium = new Map([
  ['library', ['library', 'offline']],
  ['gyms', gyms],
  ['workout', workout],
  ['cardio', ['cable', 'cardio']],
]);
const webkit = new Map([
  ['library', ['library']],
  ['gyms', ['gymSetup']],
  ['inventory', ['gymInventory']],
  ['offline', ['offline']],
  ['cable', ['cable']],
  ['workout', ['workoutData']],
  ['history', ['workoutUI']],
  ['cardio', ['cardio']],
]);

export function groupsForBatch(engine, batch) {
  const plan = engine === 'webkit' ? webkit : engine === 'chromium' ? chromium : undefined;
  const assigned = plan?.get(batch);
  if (!assigned) throw new Error('Unknown browser batch: ' + engine + ' ' + batch);
  return assigned;
}

// A batch is a scheduling boundary. Keep the two widths of createFlow
// distinct and assign each independent flow to exactly one group per engine.
export const flowsByGroup = {
  library: [
    'photoDecodeFallback', 'currentCatalogOffline', 'historicalRestore', 'currentLibraryTab',
    'muscleFilterFlow', 'freeWeightFlow', 'dialogInitialFocus', 'scrollIsolation', 'eraseLibrary',
    'primaryHeadingsFlow',
  ],
  gymSetup: [
    'gymVisitsFlow', 'gymOnlyShortcut', 'gymOnlyStorageEdit', 'gymTabFlow', 'create320', 'create390',
    'equipmentUsesFlow', 'equipmentPhotosFlow',
  ],
  gymInventory: ['conflictsAndSeed', 'gymNotesFlow', 'gymOrderFlow'],
  offline: ['backupFreshnessFlow', 'storageRecoveryFlow', 'lifecycle', 'mobileViewportFlow', 'gymLinkFlow'],
  cable: ['gymFiltersFlow', 'actionImageFlow', 'cableFlow'],
  workoutUI: [
    'catalogHistoryFlow', 'workoutMiniFlow', 'workoutMovementLabelFlow', 'overlayFlow', 'workoutOrphanFlow',
  ],
  workoutData: ['workoutTypeFlow', 'workoutCalendarFlow', 'workoutFlow'],
  cardio: ['horizontalFitFlow', 'cardioFlow'],
};

export function checkFlowPlan(flows, plan = flowsByGroup) {
  assert.deepEqual(Object.keys(plan), groups);
  for (const group of groups) assert.ok(plan[group].length, 'Empty browser group: ' + group);
  const assigned = Object.values(plan).flat();
  assert.deepEqual(assigned.sort(), Object.keys(flows).sort(), 'Missing, duplicate or unknown browser flow');
  assert.equal(new Set(Object.values(flows)).size, assigned.length, 'Same browser flow under multiple names');
}
