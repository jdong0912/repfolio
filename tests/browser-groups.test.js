import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { groups, groupsForBatch, groupsForShard, flowsByGroup, checkFlowPlan } from './browser-groups.js';

test('local runs and existing shard shortcuts keep the full suite in order', () => {
  const original = ['library', 'gyms', 'offline', 'cable', 'workout', 'cardio'];
  assert.deepEqual(original.flatMap(groupsForShard), groups);
  assert.deepEqual(groupsForShard(), groups);
  assert.deepEqual(groupsForShard('gyms'), ['gymSetup', 'gymInventory']);
  assert.deepEqual(groupsForShard('workout'), ['workoutUI', 'workoutData']);
  assert.throws(() => groupsForShard(''), /Unknown synthetic/);
  assert.throws(() => groupsForBatch('chromium', 'inventory'), /Unknown browser batch/);
  assert.throws(() => groupsForBatch('unknown', 'library'), /Unknown browser batch/);
});

for (const engine of ['chromium', 'webkit']) {
  test(engine + ' CI batches run each scenario once with at most two processes', () => {
    const jobs = ['library', 'gyms', 'workout', 'cardio'];
    if (engine === 'webkit') jobs.push('inventory', 'offline', 'cable', 'history');
    const batches = jobs.map(name => groupsForBatch(engine, name));
    const size = engine === 'webkit' ? 1 : 2;
    assert.ok(batches.every(batch => batch.length === size));
    const assigned = batches.flat().flatMap(groupsForShard);
    assert.equal(new Set(assigned).size, assigned.length);
    assert.deepEqual(assigned.sort(), [...groups].sort());
    const flows = assigned.flatMap(group => flowsByGroup[group]);
    assert.equal(new Set(flows).size, flows.length);
    assert.throws(() => groupsForBatch(engine, ''), /Unknown browser batch/);
  });
}

test('every standalone browser flow has one owner and flows do not call each other', async () => {
  const directory = new URL('.', import.meta.url);
  const files = (await readdir(directory)).filter(file => file.endsWith('-flow.js'));
  const assigned = Object.values(flowsByGroup).flat();
  const standalone = new Set();
  for (const file of files) {
    const url = new URL(file, directory);
    const entries = Object.keys(await import(url)).filter(name => name.endsWith('Flow'));
    assert.ok(entries.length, file);
    for (const entry of entries) {
      assert.equal(assigned.filter(name => name === entry).length, 1, entry);
      assert.ok(!standalone.has(entry), 'Repeated export: ' + entry);
      standalone.add(entry);
    }
  }
  // Guard against the previous nested "await freeWeightFlow(...)" pattern.
  // Local helper calls, including selectWorkoutDate, remain valid.
  for (const file of [...files, 'browser.js']) {
    const source = await readFile(new URL(file, directory), 'utf8');
    for (const [, name] of source.matchAll(/\bawait\s+(\w+Flow)\s*\(/g)) {
      assert.ok(!standalone.has(name), file + ': schedule ' + name + ' in flowsByGroup');
    }
  }
  for (const required of ['historicalRestore', 'currentCatalogOffline', 'create320', 'create390']) {
    assert.ok(assigned.includes(required), required);
  }
});

test('the dispatcher rejects incomplete, duplicate, unknown and aliased assignments', () => {
  const flows = Object.fromEntries(Object.values(flowsByGroup).flat().map(name => [name, () => {}]));
  checkFlowPlan(flows);
  const replace = workoutData => ({ ...flowsByGroup, workoutData });
  const original = flowsByGroup.workoutData;
  for (const group of [[], original.slice(1), [...original, 'freeWeightFlow'], [...original, 'unknown']]) {
    assert.throws(() => checkFlowPlan(flows, replace(group)));
  }
  assert.throws(() => checkFlowPlan({ ...flows, workoutFlow: flows.freeWeightFlow }), /multiple names/);
});
