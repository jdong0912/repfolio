import assert from 'node:assert/strict';
import test from 'node:test';
import { earlierPRs, measure, report } from '../scripts/ci-performance.js';

const time = seconds => new Date(Date.UTC(2027, 0, 1, 0, 0, seconds)).toISOString();
const run = {
  id: 100, html_url: 'https://example.org/run/100', path: '.github/workflows/pages-release-smoke.yml',
  event: 'pull_request', conclusion: 'success', run_attempt: 1,
  created_at: time(0), run_started_at: time(3), updated_at: time(140),
};
const job = (name, start, end) => ({
  name, started_at: time(start), completed_at: time(end), conclusion: 'success',
});
const sample = (total, testSeconds = 30) => ({
  total, queue: 2, build: 15, gate: 4, longest: testSeconds, minutes: 27,
  browsers: Array.from({ length: 12 }, (_, i) => ({
    name: 'webkit_group_' + i, layout: 'v1', test: i ? 20 : testSeconds, wait: 2, setup: 40, finish: 2,
  })),
});

test('separate elapsed, queue, setup, coverage, finish and per-job rounded usage', () => {
  const jobs = [
    job('build', 3, 14), job('lint', 3, 32),
    { ...job('webkit_gyms', 25, 129), steps: [
      job('Install', 30, 50), job('Verify offline startup, upgrades and recovery with synthetic data', 60, 109),
    ] },
    job('test', 133, 137), { ...job('deploy', 137, 138), conclusion: 'skipped' },
  ];
  assert.deepEqual(measure(run, jobs), {
    total: 140, queue: 3, build: 11, gate: 4, longest: 49, minutes: 5,
    browsers: [{ name: 'webkit_gyms', layout: 'v1', wait: 11, setup: 35, test: 49, finish: 20 }],
  });
  assert.equal(measure({ ...run, run_attempt: 2 }, jobs).total, 137);
});

test('missing and skipped steps are unknown, never fast passes', () => {
  const row = measure(run, [{ ...job('chromium_library', 30, 65), steps: [
    { ...job('Verify offline startup', 45, 45), conclusion: 'skipped' },
  ] }]);
  assert.equal(row.longest, null);
  assert.equal(row.browsers[0].test, null);
  assert.match(report(run, row).markdown, /Incomplete timings/);
  assert.equal(measure(run, []).minutes, null);
});

test('trend selects only the latest ten earlier, completed, successful PR first attempts', () => {
  const old = { ...run, id: 77, created_at: time(-500), updated_at: time(-350) };
  const history = [
    { ...old, event: 'push' }, { ...old, event: 'workflow_dispatch' }, { ...old, path: 'other' },
    { ...old, run_attempt: 2 }, { ...old, id: run.id }, { ...old, updated_at: time(1) },
    { ...old, conclusion: 'failure' }, { ...old, conclusion: 'cancelled' },
    { ...old, created_at: '2026-12-01T10:00:00Z' }, run,
    ...Array.from({ length: 12 }, (_, id) => ({ ...old, id, created_at: time(-600 + id) })),
  ];
  assert.deepEqual(earlierPRs(run, history).map(r => r.id), [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
});

test('targets are inclusive and alerts start at the documented thresholds', () => {
  assert.deepEqual(report(run, { ...sample(240, 110), build: 20, minutes: 32 }).warnings, []);
  const warning = report(run, { ...sample(241, 111), build: 21, minutes: 33 });
  assert.equal(warning.warnings.filter(w => w.startsWith('Over target')).length, 4);
  const alert = report(run, { ...sample(300, 130), build: 30, minutes: 36 });
  assert.equal(alert.warnings.filter(w => w.startsWith('Investigate')).length, 4);
  assert.match(alert.markdown, /Rolling median needs ten/);
});

test('rolling windows include the current run and exclude the oldest prior run', () => {
  const prior = [250, 250, 210, 210, 250, 250, 210, 210, 210, 5].map(n => sample(n));
  const result = report(run, sample(250), prior);
  assert.match(result.markdown, /Rolling 10 PR median \| 230 /);
  assert.match(result.markdown, /3 of the last 5/);
  assert.doesNotMatch(report(run, sample(220), prior).markdown, /3 of the last 5/);
  for (const other of [{ run_attempt: 2 }, { event: 'workflow_dispatch' }, { conclusion: 'failure' }]) {
    const excluded = report({ ...run, ...other }, sample(230), prior);
    assert.match(excluded.markdown, /Outside the PR trend/);
    assert.deepEqual(excluded.warnings, []);
  }
});

test('warn on repeated slow jobs and material same-job regressions with enough samples', () => {
  const prior = [111, 112, 30, 30, 30].map(t => sample(125, t));
  assert.match(report(run, sample(125, 111), prior).markdown, /Review balance webkit_group_0/);
  assert.match(report(run, sample(125, 40), prior).markdown, /Check regression/);
  assert.doesNotMatch(report(run, sample(125, 39), prior).markdown, /Check regression/);
  assert.doesNotMatch(report(run, sample(125, 49), prior.slice(0, 4)).markdown, /Check regression/);
});

test('changed browser layout resets only individual job comparisons, not the overall trend', () => {
  const old = Array.from({ length: 10 }, () => sample(200, 65));
  const current = sample(190, 85);
  current.browsers.forEach(b => { b.layout = 'v2'; });
  const result = report(run, current, old);
  assert.match(result.markdown, /Rolling 10 PR median \| 200 /);
  assert.match(result.markdown, /webkit_group_0 \| v2 \| 2 \| 40 \| 85 \| — \| —/);
  assert.doesNotMatch(result.markdown, /Review balance webkit_group_0|Check regression in webkit_group_0/);
  const one = measure(run, [{ ...job('webkit_gyms', 20, 110), steps: [
    job('Install locked test dependencies (browser layout v3)', 30, 40),
    job('Verify offline startup, upgrades and recovery with synthetic data', 42, 108),
  ] }]);
  assert.equal(one.browsers[0].layout, 'v3');
  assert.equal(one.browsers[0].test, 66);
});

test('observed v3 baseline does not trigger a budget warning or imply a regression', () => {
  const current = { ...sample(216, 97), build: 19, minutes: 29 };
  current.browsers.forEach(b => { b.layout = 'v3'; });
  const old = Array.from({ length: 10 }, () => sample(215, 144));
  assert.deepEqual(report(run, current, old).warnings, []);
  const delayed = report(run, { ...current, total: 310 }, old);
  assert.ok(delayed.warnings.some(w => w.startsWith('Investigate')));
  assert.match(delayed.markdown, /no rerun or ablation solely for a budget miss/);
});
