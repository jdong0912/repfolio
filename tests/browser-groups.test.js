import test from 'node:test';
import assert from 'node:assert/strict';
import { groupsForBatch, groupsForShard } from './browser-groups.js';

test('each engine runs every original scenario exactly once in four bounded batches', () => {
  const full = groupsForBatch();
  const batches = ['library', 'gyms', 'workout', 'cardio'].map(groupsForBatch);
  assert.ok(batches.every(batch => batch.length === 2));
  assert.deepEqual(batches.flat().sort(), [...full].sort());
  assert.equal(new Set(full).size, full.length);
  assert.deepEqual(batches.flat().flatMap(groupsForShard), batches.flat());
  assert.deepEqual(['library', 'gyms', 'offline', 'cable', 'workout', 'cardio'].flatMap(groupsForShard), full);
  assert.deepEqual(groupsForShard('gyms'), ['gymSetup', 'gymInventory']);
  assert.deepEqual(groupsForShard('workout'), ['workoutUI', 'workoutData']);
  assert.throws(() => groupsForBatch(''), /Unknown browser batch/);
  assert.throws(() => groupsForBatch('other'), /Unknown browser batch/);
  assert.throws(() => groupsForShard(''), /Unknown synthetic/);
});
