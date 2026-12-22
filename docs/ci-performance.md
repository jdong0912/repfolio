# CI performance and test policy

Aim to finish a full PR run in **2 minutes 30 seconds**, including time spent waiting for runners. Keep the [production data safeguards](engineering-agreement.md#non-destructive-updates-in-production) and [historical restore contract](../README.md) intact on every change.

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

### Scheduling browser flows

Register each standalone `*-flow.js` entry point (exported name ending in `Flow`) in the [dispatcher](../tests/browser.js) and once in [flowsByGroup](../tests/browser-groups.js). Call shared helpers directly, but schedule entire flows through the dispatcher so another group cannot silently repeat them. Keep genuinely different devices and viewport variants. The two create-form widths, for example, are separate checks.

Groups describe scheduling, so look up a flow before running a targeted batch. The library group covers primary headings and the free-weight picker. The cable group includes gym equipment filters. Each successful flow logs `FLOW <engine> <group> <name> <milliseconds> ms` without fixture contents. Use the timings to move independent flows across jobs. Do not add overlapping child durations to estimate end-to-end time.

## Budgets and review decisions

| Metric | Target | Investigate at |
| --- | ---: | ---: |
| Full PR elapsed time | ≤ 150 s | 180 s |
| Median of the latest 10 eligible PR runs | ≤ 135 s | 150 s |
| Browser test step, per job | ≤ 50 s | 60 s |
| Build and unit-test job | ≤ 20 s | 30 s |
| Estimated Linux runner minutes per source run | ≤ 30 | 35 |

**Correctness is mandatory.** A missing, skipped, cancelled or failing required check, or any missing or mismatched artifact digest, must block release. The intentional skipped deploy on a PR is expected. The [existing release procedure](engineering-agreement.md#work-and-review) still requires independent review and a manual publish from a merged PR on main.

**Timing is advisory in Actions and actionable in review.** A target miss emits a warning. Investigate any alert-level reading or three misses of 150 s in the last five eligible runs. Never use the target as a kill timeout. The PR author records the cause, affected jobs and next step before merge. Fix reproducible regressions attributable to the change before merging. For infrastructure delays, keep the measured time and link the evidence. Never rerun solely to erase a slow sample.

1. Check the source run summary for the slowest browser jobs. Follow **CI performance** and match the source run ID and attempt to see the completed report.
2. Compare test time to the same job's prior median. A step at least 10 seconds and 20% slower than its median triggers an early warning once five prior samples exist. Check initial queueing, wait after build, container setup and finish time separately. Compare like-for-like runner images and test layouts. Reproduce a suspected slowdown on the affected batch and its base revision.
3. Remove redundant setup and duplicate coverage first. Move pure combinations down to Node tests. Rebalance a job hitting 60 s in three of five runs across independent scenario boundaries. Review runner cost and queue contention before increasing fan-out. Explain any change to a budget in the PR with measured before/after evidence.
4. In the PR template record the new failure mode, test layer, affected jobs, observed impact and report link. For a timing-neutral change state why. Reviewers check the actual diff for coverage loss and unexplained regressions.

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

The current plan pairs two isolated processes per Chromium job and runs one per WebKit job. The 12 jobs cover eight groups per engine. Keep [the dispatcher](../tests/browser.js), [roster](../tests/browser-groups.js), [coverage tests](../tests/browser-groups.test.js), [workflow jobs and aggregate requirements](../.github/workflows/pages-release-smoke.yml) and [report](../scripts/ci-performance.js) aligned. Prove each group runs exactly once per engine. Preserve the single build, digest checks before testing and deployment, queue isolation and secret scope. When changing gate logic, verify an intentional failure on a branch with publishing disabled. Update the pinned Playwright layers and lockfile together.

## Browser runtime on GitHub

The [runtime installer](../scripts/ci-browser-runtime.sh) targets GitHub-hosted Ubuntu 24.04 x64. Each ephemeral runner fetches two layers from Microsoft's official Playwright image in parallel and verifies each SHA-256 before extraction. Both engines use the image fonts. Chromium uses the headless shell with the runner's Chrome libraries. WebKit uses the image's WPE browser and extra shared libraries in its own private search path. The WebKit check probes the headless executables and dynamic libraries directly because the system library cache does not include job-local files. The installer needs no system package changes, shared cache or privileged writes. A failed download, bad digest or missing runtime fails the job. Local installation is unchanged.

When updating Playwright, resolve the official Noble tag to its Linux amd64 manifest, inspect the image history and check the selected archive paths. The current `mcr.microsoft.com/playwright:v1.62.1-noble` index is `sha256:dcc5531e97840b9b5e794f2814476b21571c5124a3fca2267d73041f56e7580e`, with [amd64 manifest](https://mcr.microsoft.com/v2/playwright/manifests/sha256:c091b21d9fae78c76e85cd4356431e9b018402f172a214fc7d7a5e9a7e29d8ac) layers 4 (dependencies), 5 (Chromium) and 7 (WebKit), counting from one. Recheck the layout on each upgrade. Update the package lock, version check, browser revisions and layer digests together. Run both engines on GitHub, including a non-publishing failure drill. If the layout or runner becomes incompatible, restore the pinned job container and remove the preparation step together.

## How reporting works

The source workflow shows successful browser step seconds in the `test` summary. After completion, a [separate read-only workflow](../.github/workflows/ci-performance.yml) runs the default branch's reporting script. It uses Actions metadata, never PR code, caches, logs or artifacts. It cannot approve, deploy or change the source run. A reporting outage leaves all release checks in place. Check the source run manually if a report is missing.

For local replay from a trusted checkout, use the GitHub CLI with repository read access. Replace the number with the source run ID. The optional second number selects the attempt.

```sh
node scripts/ci-performance.js 51140738778 1
```

- End-to-end time is GitHub's completed run update time minus creation time. It includes queueing and status delays. For reruns the initial timestamp is the attempt start. Only successful first-attempt PR runs since [the first #74 layout run](https://github.com/jdong0912/repfolio/actions/runs/51132488558) enter the PR trend. Push, manual, failed, cancelled and repeated attempts remain visible separately.
- Comparisons use up to ten prior eligible runs completed before the current run started, from the latest 100 successful PR runs. Rolling windows include the current eligible run. Five- and ten-run checks wait for full samples. A dash indicates unavailable data. Same-job baselines can have fewer samples after renames.
- Browser setup spans job start through the start of the coverage step. Test time is the step's wall time, including parallel children. Finish includes cleanup and GitHub reporting latency. Jobs overlap, so their durations cannot be summed to obtain elapsed time.
- Runner minutes are estimated by rounding each non-skipped job up to the next minute and summing for that attempt. The separate report job is outside that estimate. Check GitHub billing for actual usage.
