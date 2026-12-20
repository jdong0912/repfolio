# Repfolio engineering agreement

## Product scope, not a finished spec
Repfolio is a personal strength-training workspace. It should be able to manage an exercise library, gyms and the equipment available at each gym, images, and workout history. These are related concepts, not interchangeable names in a workout-note field. 训记 is a reference for what already works, not a fixed feature list.

Functionality, UX, entity boundaries, and priorities stay open for discussion. Lean toward stable identifiers and explicit relationships; do not make names the identity or assume there is one global version of a machine. Decide the schema in the relevant spec rather than implementing entities preemptively.

## Project-wide UI scope: personal use
This is a personal-use app. Dedicated accessibility features, adaptations, and acceptance criteria are out of scope across the project. Buttons, button-styled links, and programmatically focused page or dialog headings must not show a focus ring, regardless of input method. Preserve ordinary native behavior such as keyboard activation, modal focus and dismissal, standard semantics, and text-input focus and caret. Do not remove existing native or semantic behavior solely because it can also support accessibility.

## Data safeguards
- Start local-first and offline-capable. Do not introduce accounts, sync, analytics, or image uploads without discussing the change. Never use real training records or gym photos in fixtures, screenshots, logs, or public builds.
- Preserve the original entered values and units. Plan for images as local assets with metadata and explicit references, not inline base64 in every record. Decide size limits, handling of original files, and image-bearing backup format before shipping media capture.
- Keep exports versioned and portable. On iPhone, Save to Files/iCloud Drive is user initiated. Test schema migration and export integrity with synthetic prior-version data. Import and in-app restore are shipped; test full round trips and supported historical backups on every release.
- Keep the production origin stable. Test offline, upgrades, and recovery separately. Application rollback is not data rollback.

## Export is a product contract
Every saved data feature has an export plan in its spec and PR, not a follow-up ticket. All saved entities and attachments must have a documented representation. If an export is intentionally filtered, record the selection and completeness in its manifest, and do not present it as a complete export.

- Default shape: one self-describing package, with a top-level README (what the export contains and how to use it), machine-readable manifest (format version, export time, files, entity counts, completeness, and schema references), and versioned schemas. Keep names and relative paths stable and meaningful across repeated exports. Put records in entity-specific files such as `data/exercises.json` and `data/gyms.json`; use separately stored image files under `media/`, referenced by IDs and relative paths. The final schema and container are decided in the export spec; select streaming or chunking if the dataset requires it. Do not use base64 JSON as the default image format.
- Document fields, IDs and relationships, units, time zones, null/missing semantics, enums, and original-vs-derived image behavior. Prefer stable identifiers over display names. No absolute local paths, external links required to resolve local media, or dependence on an installed app to understand the export.
- In GitHub Actions, validate a generated synthetic package independently against its schema and manifest. Check that linked IDs and assets exist, counts agree, original values and media remain usable, Unicode names work, and missing/corrupt media cannot silently produce a “complete” package. Add representative larger fixtures as the schema grows. CSV can be a companion view, not the canonical representation.
- **Historical restoration is an automated release gate.** After total loss, a user of an empty library must be able to restore an intact complete My Backup ZIP from any supported historical release in one confirmation, then edit and reopen with every entity, stable ID, relationship, note and original image preserved. Backup and data format versions and their migrations determine compatibility; app builds do not. Preserve immutable synthetic fixtures produced by released exporters, and keep them in the Chromium and WebKit UI tests. A parser-only round trip cannot substitute for an actual UI restore. Do not merge or publish when this gate fails. Import is empty-library-only; no merge, overwrite, partial restore, or automatic wipe. Damaged or unsupported newer packages must fail without writes. An export beyond supported limits must fail clearly; it is not a backup.

## Work and review
1. Agree on one slice of the spec, its boundaries, and observable acceptance checks.
2. Work on a branch and open a PR. Include what changed, how it was tested, and what could not be verified. Use synthetic fixtures.
3. Run GitHub Actions on every PR. Check the actual diff for correctness, privacy, unexpected scope, regressions, and usability. Automated lint/test checks are not a substitute for reading the diff. Give data migrations, permissions, and production workflow changes a separate risk and recovery pass.
4. Do not merge with failing checks, unexplained skips, or known blocking defects. Product decisions and targeted device checks go to Junjie; routine PR mechanics and test failures should not.
5. Release intentionally from a merged PR on main, never from a PR job. Test the release again and deploy that exact artifact, with deployment secrets confined to the publish step. Use no paid or third-party AI review service without separate approval.

The automated baseline covers workflow lint, domain rules, migrations, backup integrity, historical restoration, and mobile browser workflows in Chromium and WebKit, including offline reopening. Installed iPhone behavior (including offline cold launch and Files) still gets focused device coverage when it changes.
