import test from 'node:test';
import assert from 'node:assert/strict';
import { groupsForBatch } from './browser-groups.js';

test('both hosted WebKit batches execute the full original roster exactly once', () => {
  const full = groupsForBatch();
  const a = groupsForBatch('first');
  const b = groupsForBatch('second');
  assert.ok(a.length && b.length);
  assert.deepEqual([...a, ...b], full);
  assert.equal(new Set(full).size, full.length);
  // These historically required groups cannot quietly disappear from both lanes.
  for (const name of ['library', 'gyms', 'offline', 'cable', 'workout', 'cardio']) assert.ok(full.includes(name), name);
  assert.throws(() => groupsForBatch(''), /Unknown WebKit/);
  assert.throws(() => groupsForBatch('third'), /Unknown WebKit/);
});
