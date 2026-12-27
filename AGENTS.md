# Repository instructions

Before any task, read the [README](README.md) and [engineering agreement](docs/engineering-agreement.md). Repfolio holds real production data: compliance with the [non-destructive update policy](docs/engineering-agreement.md#non-destructive-updates-in-production) is a hard release gate for every change.

Before planning changes, read the [CI performance and test policy](docs/ci-performance.md). Use its measured CI budgets and attribution rules. Choose the cheapest layer that proves the risk and preserve every correctness and release gate. Record the source run and relevant timing evidence; a budget warning alone does not justify reruns, ablation tests or unrelated changes.

For HIIT illustration work, start with the [Chinese authoring guide](design/hiit/README.md). Use the shared painters for both characters and keep design tools and studies outside the app and offline cache.
