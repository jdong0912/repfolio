// Preserve the original scenario order for full local runs. Each CI job has
// at most two independent origins, browser processes and sets of profiles.
export const groups = Object.freeze([
  'library', 'gymSetup', 'gymInventory', 'offline', 'cable', 'workoutUI', 'workoutData', 'cardio',
]);
const batches = new Map([
  ['library', ['library', 'offline']],
  ['gyms', ['gymSetup', 'gymInventory']],
  ['workout', ['workoutUI', 'workoutData']],
  ['cardio', ['cable', 'cardio']],
]);

export function groupsForBatch(batch) {
  if (batch === undefined) return groups;
  if (!batches.has(batch)) throw new Error('Unknown browser batch: ' + batch);
  return batches.get(batch);
}

export function groupsForShard(shard) {
  if (shard === undefined) return groups;
  // Existing local REPFOLIO_WEBKIT_SHARD commands still run the entire group.
  if (shard === 'gyms' || shard === 'workout') return groupsForBatch(shard);
  if (!groups.includes(shard)) throw new Error('Unknown synthetic browser test group: ' + shard);
  return [shard];
}
