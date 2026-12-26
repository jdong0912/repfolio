# CI performance and test policy

Aim to finish a full PR run in **4 minutes**, including time spent waiting for runners. Keep the [production data safeguards](engineering-agreement.md#non-destructive-updates-in-production) and [historical restore contract](../README.md) intact on every change.

## Before adding a test

Name the regression the test would catch. Search for an existing assertion and choose the least expensive layer that actually exercises the risk.

| Risk | Where to prove it |
| --- | --- |
| Calculations, units, sorting, filters, validation, relationships or migration logic | Table-driven Node tests in `tests/*.test.js`. Include boundary cases here. |
| ZIP structure, manifest, schemas, media integrity or damaged input | Synthetic Node integration tests with independent validation. Keep released fixtures immutable. |
| IndexedDB commits, multi-tab behavior, storage errors, service workers or persistence | Browser tests with isolated synthetic profiles, exercising real browser APIs. |
| Interaction, focus, layout, gestures, keyboard or rendering | Focused UI flows in both engines. Follow the [device checks](engineering-agreement.md#viewport-acceptance) for changes that need a real iPhone. |
| Offline cold starts, installed upgrades and historical recovery | Keep the complete Chromium and WebKit gates. Exercise the real UI and disconnected origin, preserve failures and verify reopened data and media. |

For example, test training volume arithmetic across dozens of cases in Node. Use a representative browser flow for entry, display and persistence. A test of a parser cannot replace restoring a historical ZIP into a genuinely empty library through the UI.

- Use generated synthetic setup for unrelated prerequisites. Never shortcut the behavior under test. Never use live profiles, training records, photos or exports.
- Wait for observable state, including completed writes, navigation and rendered geometry. Explain any real-time delay needed for trusted input, animation or scroll settling in the test. Avoid arbitrary sleeps, automatic retries and larger timeouts to disguise flakes.
- Each flow must run in isolation. Allocate fresh profiles and origins, clean up resources and keep offline or fault injection local to the test. Preserve diagnostic failures from every child process.
- Do not speed up CI by dropping cases, skipping one engine, loosening assertions, hiding failures or substituting cached test results. Every release must test the exact candidate it deploys.

## Budgets and review decisions

| Metric | Target | Investigate at |
| --- | ---: | ---: |
| Full PR elapsed time | ≤ 240 s | 300 s |
| Median of the latest 10 eligible PR runs | ≤ 225 s | 240 s |
| Browser test step, per job | ≤ 110 s | 130 s |
| Build and unit-test job | ≤ 20 s | 30 s |
| Estimated Linux runner minutes per source run | ≤ 32 | 36 |

Calibrated after #166: the preceding eligible PRs had a 215 s median (177–226 s); [the v3 layout's first green PR](https://github.com/jdong0912/repfolio/actions/runs/51912878476) took 216 s, with a 97 s longest browser step (previous median 143.5 s) and 29 estimated runner minutes. The [subsequent main verification](https://github.com/jdong0912/repfolio/actions/runs/51913332705) took 177 s. The new values provide normal runner variation headroom rather than promising a faster run. Continue measuring natural PRs; no extra runs solely to collect timing samples.

**Correctness is mandatory.** A missing, skipped, cancelled or failing required check, or any missing or mismatched artifact digest, must block release. The intentional skipped deploy on a PR is expected. The [existing release procedure](engineering-agreement.md#work-and-review) still requires independent review and a manual publish from a merged PR on main.

**Timing is diagnostic, not a correctness gate.** An isolated target miss is normal variation unless there is evidence to the contrary. An alert-level reading, three misses of 240 s in the last five eligible runs, or a material same-layout job regression warrants a brief review of the existing run metadata and the actual change. These are signals to triage, not a presumption that the PR caused a slowdown. If runtime, tests, build inputs and workflow are unchanged, note that fact; if the logs show queue/setup/cleanup delays or an existing slow baseline, record that evidence. Neither case requires reruns, full baseline comparisons or ablation experiments. If the changed code or test has a credible causal link to a material slowdown, use the cheapest targeted reproduction needed to establish it and fix any attributable reproducible regression before merging. Otherwise record the observed signal (cause unknown if appropriate) and continue; sustained baseline drift belongs in a separate CI improvement task. Never use the target as a kill timeout or rerun solely to erase a slow sample.

1. Check the source run summary for the slowest browser jobs. Follow **CI performance** and match the source run ID and attempt to see the completed report.
2. Compare test time to the same job's prior median. A step at least 10 seconds and 20% slower than its median triggers an early warning once five prior samples exist. Check initial queueing, wait after build, container setup and finish time separately. Compare like-for-like runner images and test layouts. Only run a targeted base/candidate comparison if the metadata and changed inputs support a plausible change-induced regression that needs confirmation.
3. Remove redundant setup and duplicate coverage first. Move pure combinations down to Node tests. Consider rebalancing a job exceeding 110 s in three of five same-layout runs across independent scenario boundaries, in a dedicated CI task rather than unrelated PRs. Review runner cost and queue contention before increasing fan-out. Explain any change to a budget in the PR with measured before/after evidence.
4. In the PR template record the new failure mode, test layer, affected jobs, observed impact and report link. For a timing-neutral change state why. Reviewers check the actual diff for coverage loss and attributable regressions. A timing-neutral PR needs no dedicated timing experiment.

## Local reproduction and changes to the roster

Use Node 22+, npm, Python 3 and a disposable browser environment. The synthetic fixtures read generated icons, so build before running unit tests.

```sh
npm ci --ignore-scripts
npm run build
npm test
./node_modules/.bin/playwright install --with-deps chromium webkit
npm run test:browser
ENGINE=webkit npm run test:browser
```

To investigate `webkit_inventory`, run `ENGINE=webkit REPFOLIO_BROWSER_BATCH=inventory npm run test:browser`. For `chromium_gyms`, use `ENGINE=chromium REPFOLIO_BROWSER_BATCH=gyms npm run test:browser`. A targeted run is for diagnosis only.

The current plan pairs two isolated processes per Chromium job and runs one per WebKit job. The 12 named jobs cover each browser scenario per engine. Local runs and old shard shortcuts retain their original group order; CI lanes can redistribute whole independent scenarios (not individual assertions). Each scenario uses its existing synthetic setup and the same build artifact. The dispatcher emits a `SCENARIO` JSON log line with engine, name, elapsed milliseconds and pass/fail after each scenario, including on failure. Timings are diagnostics, not proof of passing coverage; the existing process exit codes and digest gate remain authoritative. Rebalance after comparing scenario timings on the same runner and include evidence in the PR; no new runner jobs or increased concurrency within WebKit. Keep [the dispatcher](../tests/browser.js), [roster](../tests/browser-groups.js), [coverage tests](../tests/browser-groups.test.js), [workflow jobs and aggregate requirements](../.github/workflows/pages-release-smoke.yml) and [report](../scripts/ci-performance.js) aligned. Prove each scenario runs exactly once per engine, and that each named workflow job has the expected number of nonempty lanes. Preserve the single build, digest checks before testing and deployment, queue isolation and secret scope. When changing gate logic, verify an intentional failure on a branch with publishing disabled. Update the pinned Playwright image and lockfile together.

## How reporting works

The source workflow shows successful browser step seconds in the `test` summary. After completion, a [separate read-only workflow](../.github/workflows/ci-performance.yml) runs the default branch's reporting script. It uses Actions metadata, never PR code, caches, logs or artifacts. It cannot approve, deploy or change the source run. A reporting outage leaves all release checks in place. Check the source run manually if a report is missing.

Per-scenario timings are available in the source browser job logs; the separate metadata-only report continues to track whole-job and step timings.

For local replay from a trusted checkout, use the GitHub CLI with repository read access. Replace the number with the source run ID. The optional second number selects the attempt.

```sh
node scripts/ci-performance.js 51140738778 1
```

- End-to-end time is GitHub's completed run update time minus creation time. It includes queueing and status delays. For reruns the initial timestamp is the attempt start. Only successful first-attempt PR runs since [the first #74 layout run](https://github.com/jdong0912/repfolio/actions/runs/51132488558) enter the PR trend. Push, manual, failed, cancelled and repeated attempts remain visible separately.
- Comparisons use up to ten prior eligible runs completed before the current run started, from the latest 100 successful PR runs. Rolling windows include the current eligible run. Five- and ten-run checks wait for full samples. A dash indicates unavailable data. Same-job baselines include only matching job names and the same layout marker (the dependency-install step name in job metadata). Update that marker when reassigning scenarios. All eligible runs remain in whole-run trends, even across layouts.
- Browser setup spans job start through the start of the coverage step. Test time is the step's wall time, including parallel children. Finish includes cleanup and GitHub reporting latency. Jobs overlap, so their durations cannot be summed to obtain elapsed time.
- Runner minutes are estimated by rounding each non-skipped job up to the next minute and summing for that attempt. The separate report job is outside that estimate. Check GitHub billing for actual usage.
