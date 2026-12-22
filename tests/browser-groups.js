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

export function groupsForBatch(engine, batch) {
  if (batch === 'library') return ['library', 'offline'];
  if (batch === 'workout') return workout;
  if (batch === 'cardio') return ['cable', 'cardio'];
  // The two WebKit gym flows compete for the same runner's CPU. Give each
  // its own job while keeping the shorter Chromium pair together.
  if (batch === 'gyms') return engine === 'webkit' ? ['gymSetup'] : gyms;
  if (batch === 'inventory' && engine === 'webkit') return ['gymInventory'];
  throw new Error('Unknown browser batch: ' + batch);
}
