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
