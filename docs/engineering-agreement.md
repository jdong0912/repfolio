# Repfolio engineering agreement

## Non-destructive updates in production

Repfolio is in live use. Compatibility with supported installations and complete backups (catalog v8 onward) is a release requirement, not a convenience. The pre-v8 development exception below is closed.

- **Upgrade in place.** Preserve existing IndexedDB data and backup fields, including unknown extension fields, stable IDs and links, historical snapshots, media bytes and references, and saved custom orders. Never silently clear, reseed, overwrite, discard fields, or require a reset/re-import to continue. If a migration is necessary, make it backward-readable for supported input, atomic and idempotent: validating or retrying a failed, interrupted or unsupported upgrade must leave the previous usable data intact.
- **Prove compatibility before release.** Run synthetic installed-version upgrade and historical backup restore tests. Check export → restore into an empty library → export for equivalent user data and unchanged media (not identical ZIP timestamps). Require passing automated checks and independent review of the change and its evidence. Real training records, backups, photos or identifying exports must never enter the repository, test artifacts or logs.
- **Know the storage boundary.** Browser/OS eviction and explicitly cleared site data can remove a PWA's on-device storage independently of the app. A restorable complete backup kept outside the browser protects against that loss; a successful app upgrade or offline cache is not a substitute.

## Product scope, not a finished spec
Repfolio is a personal strength-training workspace. It should be able to manage an exercise library, gyms and the equipment available at each gym, images, and workout history. These are related concepts, not interchangeable names in a workout-note field. 训记 is a reference for what already works, not a fixed feature list.

Functionality, UX, entity boundaries, and priorities stay open for discussion. Lean toward stable identifiers and explicit relationships; do not make names the identity or assume there is one global version of a machine. Decide the schema in the relevant spec rather than implementing entities preemptively.

## Project-wide UI scope: personal use
This is a personal-use app. Dedicated accessibility features, adaptations, and acceptance criteria are out of scope across the project. Buttons, button-styled links, and programmatically focused page or dialog headings must not show a focus ring, regardless of input method. Preserve ordinary native behavior such as keyboard activation, modal focus and dismissal, standard semantics, and text-input focus and caret. Do not remove existing native or semantic behavior solely because it can also support accessibility.

## Mobile keyboard and shared layout

The app shell, dock, and bottom sheets use the CSS viewport and existing safe-area padding when no keyboard is active. Visual Viewport offsets are temporary, limited to a substantially smaller viewport while an editable text field owns focus at normal scale. After focus leaves or a sheet closes, even an old viewport sample must not leave a gray strip below the sheet or float the dock. Do not disable pinch zoom or add per-form keyboard offsets.

### Layout ownership

- **App shell and dock:** CSS owns the normal viewport and safe-area padding. The dock is a grid row, not a viewport-fixed overlay; only the content track scrolls. Each view keeps its own scroll position.
- **Keyboard geometry:** the shell alone reads Visual Viewport on resize/scroll and reconciles it with document focus, layout resize, sheet close, visibility, and page restoration. It coalesces these signals for the next frame. A substantially obscured, unzoomed viewport while an editable text control owns focus is treated as a keyboard session; small residual differences are left to CSS. The 96 CSS-pixel floor is a conservative heuristic, not a keyboard API or platform detection. If the browser resizes the CSS viewport already, use native layout without a second offset.
- **Sheets and forms:** native modal dialogs keep their own scroll area and block underlying interaction. New/edit forms and nested note sheets do not set viewport geometry or force document scrolling. If editing ends or a sheet closes, the shell drops all temporary overrides even when Visual Viewport still reports its previous geometry. A mostly restored reading also clears the temporary geometry if the keyboard closed but text focus remained. Pinch zoom is kept native.
- **Known limit:** if the OS simultaneously retains text focus and reports a large keyboard-sized reduction indefinitely, the browser measurements alone cannot distinguish a still-open keyboard from a bad reading. Scope this as a browser/device validation item, not evidence of the exact Safari defect from automated tests.

### Viewport acceptance

| Path or condition | Check |
| --- | --- |
| Gym → Add → Name ↔ City → keyboard dismiss, then Cancel or Save | Keyboard keeps the active sheet usable; no gray gap after dismiss and the dock returns to its original bottom position. |
| Action Library → Search and New Action | Keyboard response does not inherit another screen's geometry. Returning to the list preserves scroll unless the operation already resets it. |
| Action details → nested notes → edit, dismiss and close | The parent sheet stays put and keeps the dock blocked; closing it restores the same underlying list scroll position. |
| Focus remains after keyboard Done; late or missing viewport resize; page restore | A small recovered sample clears overrides with focus still in the field. Blur, close and page restoration recalculate independently of viewport events. |
| Landscape, rotation, pinch, different keyboard heights | Layout remeasures; toolbar-size discrepancies do not reserve keyboard space; deliberate zoom/pan is not intercepted. |

Desktop Chromium and WebKit run synthetic viewport samples through the actual UI entry points. These tests do not drive the iPhone software keyboard or its animation. On a physical iPhone, check the same matrix both from the Home Screen app and from a Safari tab, in portrait and after rotation. For Gym and notes, type a disposable value, try both tapping away and the keyboard's Done/dismiss action, then Cancel and Save in separate runs. Confirm the sheet and then the dock reach the screen bottom with the existing safe area. Mark the iPhone issue verified only after this device pass.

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
- **Supported baseline: catalog v8.** The owner authorized a one-time clean break from v1–v7 during greenfield development. Do not import pre-v8 ZIPs, silently convert or erase older installations. The incompatible-local-state screen offers an explicit, twice-confirmed reset only for recognized old schemas. A clean install can restore a v8 backup or load the new v8 seed; simply seeing the built-in Generic Cable Station does not count as local user data. This exception is not permission to drop backup compatibility again.
- **Historical restoration is an automated release gate.** After total loss, a user of an empty library must be able to restore an intact complete My Backup ZIP from any supported historical release in one confirmation, then edit and reopen with every entity, stable ID, relationship, note and original image preserved. Backup and data format versions and their migrations determine compatibility; app builds do not. Preserve immutable synthetic fixtures produced by released exporters, and keep them in the Chromium and WebKit UI tests. A parser-only round trip cannot substitute for an actual UI restore. Do not merge or publish when this gate fails. Import is empty-library-only; no merge, overwrite, partial restore, or automatic wipe. Damaged or unsupported newer packages must fail without writes. An export beyond supported limits must fail clearly; it is not a backup.

## CI performance and test design

Follow the [CI performance and test policy](ci-performance.md) for every PR. Use its calibrated budgets and attribution rules. Choose the least expensive test layer that proves the risk, record relevant timing evidence, and fix reproducible regressions attributable to the change before merging. A timing alert alone is not a reason for an ablation test, rerun or unrelated optimization. Performance warnings never waive the production safety contract or authorize skipping a test.

## Work and review
1. Agree on one slice of the spec, its boundaries, and observable acceptance checks.
2. Work on a branch and open a PR. Include what changed, how it was tested, and what could not be verified. Use synthetic fixtures.
3. Run GitHub Actions on every PR. Check the actual diff for correctness, privacy, unexpected scope, regressions, and usability. Automated lint/test checks are not a substitute for reading the diff. Give data migrations, permissions, and production workflow changes a separate risk and recovery pass.
4. Do not merge with failing checks, unexplained skips, or known blocking defects. Product decisions and targeted device checks go to Junjie; routine PR mechanics and test failures should not.
5. Release intentionally from a merged PR on main, never from a PR job. Test the release again and deploy that exact artifact, with deployment secrets confined to the publish step. Use no paid or third-party AI review service without separate approval.

The automated baseline covers workflow lint, domain rules, migrations, backup integrity, historical restoration, and mobile browser workflows in Chromium and WebKit, including offline reopening. Installed iPhone behavior (including offline cold launch and Files) still gets focused device coverage when it changes.
