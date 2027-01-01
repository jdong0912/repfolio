# Repfolio

> [!IMPORTANT]
> **Personal use only.** Repfolio is a personal project and is not publicly maintained or supported.

**Repfolio is in production with real personal training data.** Every change must preserve live installations. Read the [non-destructive update policy](docs/engineering-agreement.md#non-destructive-updates-in-production) before changing or releasing the app.

## Non-negotiable release requirement: a complete backup must be restorable

After total loss, a user with an actually empty library must be able to select an intact full My Backup ZIP from any supported historical release, confirm once, recover every saved entity, stable ID, relationship, note and image, and continue editing and reopening the app. Compatibility is determined by the documented backup and data format versions and their migrations. An app build mismatch alone must never block recovery.

**Supported baseline: catalog v8.** The owner authorized a one-time clean break from v1–v7 during greenfield development. Do not import pre-v8 ZIPs, silently convert or erase older installations. The incompatible-local-state screen offers an explicit, twice-confirmed reset only for recognized old schemas. A clean install can restore a v8 backup or load the new v8 seed; simply seeing the built-in Generic Cable Station does not count as local user data. This exception is not permission to drop backup compatibility again.

Import initializes an empty library only. No merge, partial recovery, conflict comparison, automatic wipe or overwrite. Unsupported newer or damaged files must fail without writes. A successful full export must remain importable.

**Every developer must preserve this contract.** Historical backup restoration through the real import UI is an automated release gate in Chromium and WebKit. Keep immutable synthetic backups from released exporters and extend migration coverage as formats evolve. Never replace a historical fixture with output from the code under test.

Read the [engineering agreement](docs/engineering-agreement.md) and the [portable ZIP and migration contract](docs/action-library.md#portable-zip-contract) before changing storage, export, import or schemas.

## Checking for an app update

Open **训练 → 设置 → 检查更新** while online. The app checks the published build and waits for the browser to finish installing it. Once it says the update is ready, finish any edits, close all Repfolio windows, then reopen the app. Checking never reloads a window, forces activation, or clears app caches or local data. The first release containing this button still arrives through the normal update lifecycle.

## Development and review

For UI work, follow the [雾银 design and review guidance](docs/engineering-agreement.md#project-wide-ui-scope-personal-use). The primary target is **iPhone 18 Pro Max in portrait**. See [strength training](docs/workout-logging.md), [cardio](docs/cardio-logging.md), [HIIT Timer](docs/hiit-timer.md), [the action library](docs/action-library.md#library-entry-points) and [gyms](docs/gyms.md) for behavior to preserve.

Read the [engineering agreement](docs/engineering-agreement.md) and [CI performance and test policy](docs/ci-performance.md) before changing Repfolio. Full PR checks target **4 minutes**, with timing alerts treated as diagnostic signals, not proof of a PR regression. Use the [PR checklist](.github/pull_request_template.md) and review the [CI performance reports](https://github.com/jdong0912/repfolio/actions/workflows/ci-performance.yml) alongside the correctness checks.

The optional [private equipment inbox](docs/private-equipment-inbox.md) receives one reviewed machine at a time. It does not sync or upload your library, and does not replace full backups.
