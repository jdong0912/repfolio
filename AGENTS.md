# Repository instructions

Before any task, read the [README](README.md) and [engineering agreement](docs/engineering-agreement.md). Repfolio holds real production data: compliance with the [non-destructive update policy](docs/engineering-agreement.md#non-destructive-updates-in-production) is a hard release gate for every change.

Before planning changes, read the [CI performance and test policy](docs/ci-performance.md). Aim for full PR feedback within 150 seconds. Choose the cheapest layer that proves the risk, measure affected jobs and include timing evidence in the PR. Preserve every correctness and release gate. Investigate repeated slowdowns before merging.
