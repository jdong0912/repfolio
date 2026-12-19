# Repfolio engineering agreement

## Product scope, not a finished spec
Repfolio is a personal strength-training workspace. It should be able to manage an exercise library, gyms and the equipment available at each gym, images, and workout history. These are related concepts, not interchangeable names in a workout-note field. 训记 is a reference for what already works, not a fixed feature list.

Functionality, UX, entity boundaries, and priorities stay open for discussion. Lean toward stable identifiers and explicit relationships; do not make names the identity or assume there is one global version of a machine. Decide the schema in the relevant spec rather than implementing entities preemptively.

## Data safeguards
- Start local-first and offline-capable. Do not introduce accounts, sync, analytics, or image uploads without discussing the change. Never use real training records or gym photos in fixtures, screenshots, logs, or public builds.
- Preserve the original entered values and units. Plan for images as local assets with metadata and explicit references, not inline base64 in every record. Decide size limits, handling of original files, and image-bearing backup format before shipping media capture.
- Keep backups versioned and portable. Lossless backup/restore must preserve IDs, relationships, and included media; readable CSV is an analysis export, not the only backup. On iPhone, Save to Files/iCloud Drive is user initiated. Test backup/restore and schema migration with synthetic prior-version data before using real data.
- Keep the production origin stable. Test offline, upgrades, and recovery separately. Application rollback is not data rollback.

## Work and review
1. Agree on one slice of the spec, its boundaries, and observable acceptance checks.
2. Work on a branch and open a PR. Include what changed, how it was tested, and what could not be verified. Use synthetic fixtures.
3. Run GitHub Actions on every PR. Check the actual diff for correctness, privacy, unexpected scope, regressions, and usability. Automated lint/test checks are not a substitute for reading the diff. Give data migrations, permissions, and production workflow changes a separate risk and recovery pass.
4. Do not merge with failing checks, unexplained skips, or known blocking defects. Product decisions and targeted device checks go to Junjie; routine PR mechanics and test failures should not.
5. Release intentionally from a merged PR on main, never from a PR job. Test the release again and deploy that exact artifact, with deployment secrets confined to the publish step. Use no paid or third-party AI review service without separate approval.

The current automated baseline covers workflow lint, install metadata and icons, and opening the smoke shell again offline in a mobile-sized Chromium browser. As features ship, add unit tests for domain rules, migration and backup round-trip tests, and browser tests for real workflows. Installed iPhone behavior (including offline cold launch and Files) still gets focused device coverage when it changes.
