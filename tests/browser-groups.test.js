import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  groups, scenarioNames, groupsForShard, scenariosForShard, lanesForBatch, scenariosForLane, runTimedScenario,
} from './browser-groups.js';

test('local runs and existing shard shortcuts keep the full suite in order', () => {
  const original = ['library', 'gyms', 'offline', 'cable', 'workout', 'cardio'];
  assert.deepEqual(original.flatMap(groupsForShard), groups);
  assert.deepEqual(groupsForShard(), groups);
  assert.deepEqual(groupsForShard('gyms'), ['gymSetup', 'gymInventory']);
  assert.deepEqual(groupsForShard('workout'), ['workoutUI', 'workoutData']);
  assert.deepEqual(original.flatMap(scenariosForShard), scenarioNames);
  assert.deepEqual(scenariosForShard(), scenarioNames);
  assert.equal(new Set(scenarioNames).size, scenarioNames.length);
  assert.throws(() => groupsForShard(''), /Unknown synthetic/);
  assert.throws(() => lanesForBatch('chromium', 'inventory'), /Unknown browser batch/);
  assert.throws(() => lanesForBatch('unknown', 'library'), /Unknown browser batch/);
  assert.throws(() => lanesForBatch('webkit', 'toString'), /Unknown browser batch/);
});

const workflow = readFileSync(new URL('../.github/workflows/pages-release-smoke.yml', import.meta.url), 'utf8');
for (const engine of ['chromium', 'webkit']) {
  test(engine + ' CI batches run each scenario once in the named workflow jobs', () => {
    const jobs = Array.from(workflow.matchAll(new RegExp('^  ' + engine + '_([a-z_]+):', 'gm')), m => m[1]);
    assert.equal(jobs.length, engine === 'webkit' ? 8 : 4);
    const batches = jobs.map(name => lanesForBatch(engine, name));
    const size = engine === 'webkit' ? 1 : 2;
    assert.ok(batches.every(batch => batch.length === size && batch.every(lane => lane.length)));
    const assigned = batches.flat(2);
    assert.equal(new Set(assigned).size, assigned.length);
    assert.deepEqual(assigned.sort(), [...scenarioNames].sort());
    for (const job of jobs) {
      const lanes = lanesForBatch(engine, job);
      for (let i = 0; i < lanes.length; i++) assert.deepEqual(scenariosForLane(engine, job, String(i)), lanes[i]);
      assert.throws(() => scenariosForLane(engine, job, String(lanes.length)), /Unknown browser lane/);
    }
    assert.throws(() => lanesForBatch(engine, ''), /Unknown browser batch/);
    assert.throws(() => scenariosForLane(engine, 'library', ''), /Unknown browser lane/);
  });
}

test('per-scenario timing preserves success and propagates the original failure', async () => {
  const lines = [];
  const collect = line => lines.push(JSON.parse(line.slice('SCENARIO '.length)));
  const error = new Error('synthetic regression');
  await runTimedScenario('webkit', 'examplePass', async () => {}, collect);
  await assert.rejects(runTimedScenario('chromium', 'exampleFail', async () => { throw error; }, collect), e => e === error);
  assert.deepEqual(lines.map(({ ms, ...result }) => result), [
    { engine: 'webkit', name: 'examplePass', status: 'passed' },
    { engine: 'chromium', name: 'exampleFail', status: 'failed' },
  ]);
  assert.ok(lines.every(({ ms }) => Number.isInteger(ms) && ms >= 0));
});
