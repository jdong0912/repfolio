// Preserve local order and the original REPFOLIO_WEBKIT_SHARD shortcuts.
const local = Object.freeze({
  library: ['photoDecodeFallback', 'currentCatalogOffline', 'historicalRestore', 'currentLibraryTab',
    'muscleFilterFlow', 'freeWeightFlow', 'dialogInitialFocus', 'scrollIsolation', 'eraseLibrary'],
  gymSetup: ['capacityOverviewFlow', 'largeBackupFlow', 'momentsFlow', 'photoCompressionFlow',
    'primaryHeadingsFlow', 'gymVisitsFlow', 'gymOnlyShortcut', 'gymOnlyStorageEdit', 'gymTabFlow',
    'createFlow320', 'createFlow390', 'equipmentUsesFlow', 'equipmentPhotosFlow'],
  gymInventory: ['gymMomentsFlow', 'gymSessionHistoryFlow', 'conflictsAndSeed', 'gymFiltersFlow',
    'gymNotesFlow', 'gymOrderFlow', 'hiitExerciseFlow'],
  offline: ['backupFreshnessFlow', 'storageRecoveryFlow', 'lifecycle', 'mobileViewportFlow', 'gymLinkFlow'],
  cable: ['inboxBrowserFlow', 'actionImageFlow', 'cableFlow'],
  workoutUI: ['catalogHistoryFlow', 'workoutMiniFlow', 'workoutMovementLabelFlow', 'overlayFlow', 'workoutOrphanFlow'],
  workoutData: ['planTrainingFlow', 'listEditAlignment', 'dayOrderFlow', 'workoutFlow'],
  cardio: ['planFlow', 'venuePlanFlow', 'venueFromIdeaFlow', 'horizontalFitFlow', 'cardioFlow','hiitTimerFlow'],
});
const gyms = ['gymSetup', 'gymInventory'];
const workout = ['workoutUI', 'workoutData'];
export const groups = Object.freeze(Object.keys(local));
export const scenarioNames = Object.freeze(groups.flatMap(group => local[group]));

export function groupsForShard(shard) {
  if (shard === undefined) return groups;
  if (shard === 'gyms') return gyms;
  if (shard === 'workout') return workout;
  if (!groups.includes(shard)) throw new Error('Unknown synthetic browser test group: ' + shard);
  return [shard];
}

export function scenariosForShard(shard) {
  return groupsForShard(shard).flatMap(group => local[group]);
}

// Named jobs retain the 12-job release gate. Each lane is a fresh child
// process; Chromium has two concurrent lanes, WebKit one. Group *scenarios*
// independently so a single overloaded legacy group cannot stall both engines.
const chromium = {
  library: [
    [...local.library, 'photoCompressionFlow', 'equipmentUsesFlow', 'equipmentPhotosFlow'],
    [...local.offline, 'capacityOverviewFlow', 'largeBackupFlow'],
  ],
  gyms: [
    ['momentsFlow'],
    [...local.gymInventory, 'gymVisitsFlow'],
  ],
  workout: [
    [...local.workoutUI, 'primaryHeadingsFlow', 'dayOrderFlow'],
    ['planTrainingFlow', 'listEditAlignment', 'workoutFlow', 'createFlow320', 'createFlow390'],
  ],
  cardio: [
    [...local.cable, 'gymOnlyShortcut', 'gymOnlyStorageEdit', 'gymTabFlow', 'venueFromIdeaFlow'],
    ['planFlow', 'venuePlanFlow', 'horizontalFitFlow', 'cardioFlow','hiitTimerFlow'],
  ],
};
const webkit = {
  library: [[...local.library, 'planTrainingFlow', 'photoCompressionFlow', 'createFlow320']],
  gyms: [['momentsFlow']],
  inventory: [[...local.gymInventory, 'gymVisitsFlow']],
  offline: [[...local.offline, 'capacityOverviewFlow', 'largeBackupFlow', 'primaryHeadingsFlow']],
  cable: [[...local.cable, 'listEditAlignment']],
  workout: [['workoutFlow', 'gymOnlyShortcut', 'gymOnlyStorageEdit', 'gymTabFlow',
    'createFlow390', 'equipmentUsesFlow', 'equipmentPhotosFlow']],
  history: [[...local.workoutUI, 'dayOrderFlow', 'venueFromIdeaFlow']],
  cardio: [['planFlow', 'venuePlanFlow', 'horizontalFitFlow', 'cardioFlow','hiitTimerFlow']],
};

export function lanesForBatch(engine, batch) {
  const plan = engine === 'webkit' ? webkit : engine === 'chromium' ? chromium : undefined;
  if (!plan || !Object.hasOwn(plan, batch)) throw new Error('Unknown browser batch: ' + engine + ' ' + batch);
  return plan[batch].map(lane => [...lane]);
}

export function scenariosForLane(engine, batch, lane) {
  const lanes = lanesForBatch(engine, batch);
  if (!/^[01]$/.test(lane) || Number(lane) >= lanes.length) throw new Error('Unknown browser lane: ' + lane);
  return lanes[Number(lane)];
}

export async function runTimedScenario(engine, name, run, report = console.log) {
  const start = performance.now();
  let status = 'failed';
  try {
    await run();
    status = 'passed';
  } finally {
    // Machine-readable but independent of the release gate: never include data,
    // paths, error messages or test output. Preserve the original failure.
    report('SCENARIO ' + JSON.stringify({ engine, name, status, ms: Math.round(performance.now() - start) }));
  }
}
