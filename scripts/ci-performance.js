// No dependencies or PR code. Read only GitHub Actions run/job metadata.
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const workflow = '.github/workflows/pages-release-smoke.yml';
const coverage = 'Verify offline startup, upgrades and recovery with synthetic data';
// First run of the #74 layout. Keep the old serial pipeline out of the baseline.
const since = '2026-12-22T18:10:55Z';
const seconds = (start, end) => {
  const diff = Date.parse(end) - Date.parse(start);
  return Number.isFinite(diff) && diff >= 0 ? diff / 1000 : null;
};
const duration = job => seconds(job?.started_at, job?.completed_at);
const median = values => {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  const n = sorted.length;
  return n ? (sorted[Math.floor((n - 1) / 2)] + sorted[Math.floor(n / 2)]) / 2 : null;
};

export function measure(run, jobs) {
  const start = run.run_attempt === 1 ? run.created_at : run.run_started_at;
  const active = jobs.filter(job => job.conclusion !== 'skipped');
  const build = active.find(job => job.name === 'build');
  const browsers = active.filter(job => /^(chromium|webkit)_[a-z_]+$/.test(job.name)).map(job => {
    const step = job.steps?.find(s => s.name === coverage && s.conclusion !== 'skipped');
    const marker = job.steps?.map(s => s.name.match(/^Install locked test dependencies \(browser layout (v\d+)\)$/))
      .find(Boolean);
    return {
      name: job.name,
      layout: marker?.[1] ?? 'v1',
      wait: seconds(build?.completed_at, job.started_at),
      setup: seconds(job.started_at, step?.started_at),
      test: duration(step),
      finish: seconds(step?.completed_at, job.completed_at),
    };
  });
  const times = active.map(duration);
  const tests = browsers.map(b => b.test).filter(Number.isFinite);
  return {
    total: seconds(start, run.updated_at),
    queue: seconds(start, active.map(j => j.started_at).filter(Boolean).sort()[0]),
    build: duration(build),
    gate: duration(active.find(j => j.name === 'test')),
    longest: tests.length ? Math.max(...tests) : null,
    minutes: times.length && times.every(Number.isFinite)
      ? times.reduce((sum, t) => sum + Math.ceil(t / 60), 0) : null,
    browsers,
  };
}

function comparable(run) {
  return run.event === 'pull_request' && run.conclusion === 'success' &&
    run.run_attempt === 1 && run.created_at >= since && run.path === workflow;
}

export function earlierPRs(current, runs) {
  return runs.filter(run => comparable(run) && run.id !== current.id &&
    run.created_at < current.created_at && run.updated_at <= current.created_at)
    .sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 10);
}

const show = value => value ?? '—';
function delta(value, base) {
  if (value == null || base == null) return '—';
  return (value > base ? '+' : '') + (value - base);
}

export function report(run, current, prior = []) {
  const warnings = [];
  const include = comparable(run);
  const lines = [
    '## Repfolio CI performance',
    '', '[Source run ' + run.id + '](' + run.html_url + ') · attempt ' + run.run_attempt +
      ' · ' + run.event + ' · ' + run.conclusion,
    '', 'Prior successful first-attempt PRs: ' + prior.length + '. Times in seconds unless marked. ' +
      'A dash means unavailable.',
    '', '| Metric | Current | Prior median | Change | Target | Alert |',
    '| --- | ---: | ---: | ---: | ---: | ---: |',
  ];
  function metric(label, value, base, target, alert) {
    lines.push('| ' + [label, show(value), show(base), delta(value, base), show(target), show(alert)].join(' | ') + ' |');
    if (target != null && value > target) {
      warnings.push((value >= alert ? 'Investigate' : 'Over target') + ' — ' + label + ' ' + value + ' (target ' + target + ')');
    }
  }
  const baseline = key => median(prior.map(row => row[key]));
  metric('End to end', current.total, baseline('total'), include ? 240 : null, include ? 300 : null);
  metric('Initial wait', current.queue, baseline('queue'));
  metric('Build and unit tests', current.build, baseline('build'), 20, 30);
  metric('Slowest browser test step', current.longest, baseline('longest'), 110, 130);
  metric('Aggregate gate', current.gate, baseline('gate'));
  metric('Estimated runner minutes', current.minutes, baseline('minutes'), 32, 36);

  if (include) {
    const window = [current, ...prior].slice(0, 10);
    const totals = window.map(row => row.total);
    const full = totals.length === 10 && totals.every(Number.isFinite);
    metric('Rolling 10 PR median', full ? median(totals) : null, null, 225, 240);
    if (totals.length >= 5 && totals.slice(0, 5).every(Number.isFinite)) {
      const count = totals.slice(0, 5).filter(t => t > 240).length;
      lines.push('', 'Over 240s in the last five PR runs: ' + count + '/5.');
      if (count >= 3) warnings.push('Review trend — at least 3 of the last 5 PRs exceeded 240s.');
    } else lines.push('', 'Collecting the first five comparable runs.');
    if (!full) lines.push('', 'Rolling median needs ten complete samples.');
  } else {
    lines.push('', 'Outside the PR trend. Failed, cancelled and repeated attempts may show partial work.');
  }

  lines.push('', '### Browser jobs', '',
    '| Job | Layout | Wait after build | Setup | Test | Prior same-layout test median | Change | Finish |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |');
  const byTime = [...current.browsers].sort((a, b) => b.test - a.test);
  for (const b of byTime) {
    const history = prior.flatMap(row => row.browsers.filter(job => job.name === b.name && job.layout === b.layout).map(job => job.test));
    const base = median(history);
    lines.push('| ' + [b.name, b.layout, b.wait, b.setup, b.test, base, delta(b.test, base), b.finish].map(show).join(' | ') + ' |');
    if (include && b.test > 110 && history.slice(0, 4).filter(t => t > 110).length >= 2)
      warnings.push('Review balance ' + b.name + ' — over 110s in three recent same-layout PRs.');
    if (include && history.filter(Number.isFinite).length >= 5 &&
        b.test >= base + 10 && b.test >= base * 1.2)
      warnings.push('Check regression in ' + b.name + ' — ' + b.test + 's vs ' + base + 's median.');
  }
  if (current.browsers.length !== 12 || current.browsers.some(b => b.test == null) ||
      [current.total, current.build, current.gate, current.minutes].includes(null))
    warnings.push('Incomplete timings or changed job layout. Inspect the source checks before comparing.');
  lines.push('', 'Same-job baselines compare the layout marker in job metadata; whole-run trends retain all eligible PRs. Finish includes cleanup and status reporting. Jobs overlap. Runner minutes round each job up separately.');
  if (warnings.length) lines.push('', '### Attention', '', ...warnings.map(w => '- ' + w), '',
    'Timing alerts are diagnostic signals, not proof of a PR-caused regression. Review existing metadata and changed inputs first; no rerun or ablation solely for a budget miss. See docs/ci-performance.md.');
  return { markdown: lines.join('\n') + '\n', warnings };
}

function api(path) {
  const repo = process.env.GITHUB_REPOSITORY || '{owner}/{repo}';
  const data = execFileSync('gh', ['api', 'repos/' + repo + '/actions/' + path], {
    encoding: 'utf8', timeout: 10000, maxBuffer: 8 * 1024 * 1024,
  });
  return JSON.parse(data);
}

function jobsFor(run) {
  const result = api('runs/' + run.id + '/attempts/' + run.run_attempt + '/jobs?per_page=100');
  if (result.total_count > result.jobs.length) throw new Error('Incomplete job list');
  return measure(run, result.jobs);
}

function main(id, attempt) {
  if (!/^\d+$/.test(id) || (attempt != null && !/^\d+$/.test(attempt)))
    throw new Error('Usage: node scripts/ci-performance.js RUN_ID [ATTEMPT]');
  // Use the same end timestamp as the run list. GitHub's attempt endpoint
  // can differ by a second. Only use it to replay an older attempt.
  const latest = api('runs/' + id);
  const run = attempt && Number(attempt) !== latest.run_attempt
    ? api('runs/' + id + '/attempts/' + attempt) : latest;
  if (run.path !== workflow || run.status !== 'completed') throw new Error('Expected a completed Pages smoke run');
  const current = jobsFor(run);
  const prior = [];
  let partial = false;
  try {
    const query = new URLSearchParams({
      event: 'pull_request', status: 'success', per_page: '100', created: '<' + run.created_at,
    });
    const history = api('workflows/' + run.workflow_id + '/runs?' + query);
    for (const old of earlierPRs(run, history.workflow_runs)) prior.push(jobsFor(old));
  } catch {
    partial = true;
  }
  const result = report(run, current, partial ? [] : prior);
  if (partial) {
    result.warnings.push('History unavailable. Current metrics only.');
    result.markdown += '\nHistory unavailable. Current metrics only.\n';
  }
  console.log(result.markdown);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, result.markdown);
    for (const warning of result.warnings) console.log('::warning title=CI performance::' + warning);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(...process.argv.slice(2));
