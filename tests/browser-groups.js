// Pair the two longest flows with short ones. Keep the local full-suite order.
export const groups = Object.freeze(['library', 'gyms', 'offline', 'cable', 'workout', 'cardio']);
const batches = new Map([
  ['library', ['library', 'offline']],
  ['gyms', ['gyms', 'cable']],
  ['workout', ['workout', 'cardio']],
]);

export function groupsForBatch(batch) {
  if (batch === undefined) return groups;
  if (!batches.has(batch)) throw new Error('Unknown browser batch: ' + batch);
  return batches.get(batch);
}
