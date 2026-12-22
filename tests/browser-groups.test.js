import test from 'node:test';
import assert from 'node:assert/strict';
import { groupsForBatch } from './browser-groups.js';

test('the three required batches cover the full browser suite exactly once', () => {
  const full = groupsForBatch();
  const batches = ['library', 'gyms', 'workout'].map(groupsForBatch);
  assert.ok(batches.every(batch => batch.length > 0));
  assert.deepEqual(batches.flat().sort(), [...full].sort());
  assert.equal(new Set(full).size, full.length);
  for (const name of ['library', 'gyms', 'offline', 'cable', 'workout', 'cardio']) assert.ok(full.includes(name), name);
  assert.throws(() => groupsForBatch(''), /Unknown browser batch/);
  assert.throws(() => groupsForBatch('other'), /Unknown browser batch/);
});
