import test from 'node:test';
import assert from 'node:assert/strict';
import { groups, groupsForBatch, groupsForShard } from './browser-groups.js';

test('local runs and existing shard shortcuts keep the full suite in order', () => {
  const original = ['library', 'gyms', 'offline', 'cable', 'workout', 'cardio'];
  assert.deepEqual(original.flatMap(groupsForShard), groups);
  assert.deepEqual(groupsForShard(), groups);
  assert.deepEqual(groupsForShard('gyms'), ['gymSetup', 'gymInventory']);
  assert.deepEqual(groupsForShard('workout'), ['workoutUI', 'workoutData']);
  assert.throws(() => groupsForShard(''), /Unknown synthetic/);
  assert.throws(() => groupsForBatch('chromium', 'inventory'), /Unknown browser batch/);
});

for (const engine of ['chromium', 'webkit']) {
  test(engine + ' CI batches run each scenario once with at most two processes', () => {
    const jobs = ['library', 'gyms', 'workout', 'cardio'];
    if (engine === 'webkit') jobs.push('inventory');
    const batches = jobs.map(name => groupsForBatch(engine, name));
    assert.ok(batches.every(batch => batch.length > 0 && batch.length <= 2));
    const assigned = batches.flat().flatMap(groupsForShard);
    assert.equal(new Set(assigned).size, assigned.length);
    assert.deepEqual(assigned.sort(), [...groups].sort());
    assert.throws(() => groupsForBatch(engine, ''), /Unknown browser batch/);
  });
}
