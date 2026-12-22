// The local full run and both hosted WebKit lanes share this ordered roster.
// Each group still runs in its own browser process and disposable profiles.
const groups = Object.freeze(['library', 'gyms', 'offline', 'cable', 'workout', 'cardio']);
export function groupsForBatch(batch) {
  if (batch === undefined) return groups;
  const middle = Math.ceil(groups.length / 2);
  if (batch === 'first') return groups.slice(0, middle);
  if (batch === 'second') return groups.slice(middle);
  throw new Error('Unknown WebKit release batch: ' + batch);
}
