# Repfolio engineering agreement

## Non-destructive updates in production

Repfolio is in live use. The [catalog v8 baseline and restore contract](../README.md) apply to every release. The one-time pre-v8 exception is closed.

- **Upgrade in place.** Preserve existing IndexedDB data and backup fields, including unknown extension fields, stable IDs and links, historical snapshots, media bytes and references, and saved custom orders. Never silently clear, reseed, overwrite, discard fields, or require a reset/re-import to continue. If a migration is necessary, make it backward-readable for supported input, atomic and idempotent: validating or retrying a failed, interrupted or unsupported upgrade must leave the previous usable data intact.
- **Prove compatibility before release.** Run synthetic installed-version upgrade and historical backup restore tests. Check export → restore into an empty library → export for equivalent user data and unchanged media. ZIP timestamps may differ. Require passing automated checks and independent review of the change and its evidence.
- **Know the storage boundary.** Browser/OS eviction and explicitly cleared site data can remove a PWA's on-device storage independently of the app. A restorable complete backup kept outside the browser protects against that loss; a successful app upgrade or offline cache is not a substitute.

## Product scope

Repfolio is a personal training journal. Keep live catalog entries, plans and recorded workouts distinct. Resolve relationships by stable ID. Renaming a machine or editing a plan must leave historical snapshots intact, even when two entries share a name.

## Project-wide UI scope: personal use

**Design for iPhone 18 Pro Max in portrait (440 × 956 CSS px at 3×).** Prioritize everyday tasks and common states. Keep layouts fluid so smaller screens and rotation still work. Rare scenarios do not need their own design.

- **雾银 hierarchy.** Use dark text on light surfaces, blue for actions and selection, and silver to group controls or highlight a summary. Start with `--silver`, `--silver-rim` and `--secondary-ink` on `.page` and `dialog` in [style.css](../app/style.css). Keep list rows and set tables compact with light dividers. Preserve local accents such as the calendar tracks and cardio teal.
- **Reuse by role.** Change shared styles when the same adjustment belongs in every use. Keep page-specific accents local. The four main create buttons share `.primary-create` (38 px disc inside a 44 px target). Reuse [catalog rows and thumbnails](../app/catalog-row.js) for equipment choices. Keep attribute menus compact with their counts and selection marks.
- **Buttons and messages.** Center the label on a standalone action button. Align list options with neighboring rows. Omit the final period in short prompts and status messages such as `已保存到本机`. Use normal punctuation in explanations and warnings.
- **Preserve context.** Let long names wrap or truncate before they crowd values, units or controls. Align changing numbers. Reserve space for photos at their natural proportions. Keep active inputs and unaffected images mounted when updating nearby controls.
- **Check actual renders.** Compare before and after in WebKit at the portrait target with the same content, scroll position and state. Follow shared elements into details, sheets and pickers. For example, check the [瞬间 timeline](../app/moments.js) in 历程 and in 健身房, where the timeline is read-only. Sample relevant states such as empty, filtered, selected, expanded and editing.

Visual changes must preserve hit areas, gestures, navigation, drafts, calculations and storage behavior.

**Motion is consistent across the entire project.** Use the same animations and transitions regardless of the system Reduce Motion setting. Do not add CSS `prefers-reduced-motion` queries, JavaScript preference checks or alternate motion modes for that setting. Keep interactions usable during animations and never make saving or timer progression depend on animation completion.

Follow the shared focus styles. Do not add focus rings to buttons, button-styled links or programmatically focused headings. Preserve native semantics, keyboard activation, modal focus and dismissal, input focus and caret. Dedicated accessibility adaptations and acceptance criteria remain outside the personal-use scope.

## Mobile keyboard and shared layout

### Layout ownership

- **Bottom navigation is settled.** Preserve the six tabs (训练, 计划, 动作, 健身房, HIIT and 历程), their glass, selection motion, targets and safe-area spacing. On very narrow screens, recover lateral whitespace for six touch targets before reducing their width; platform safe insets take precedence when 44px targets physically cannot fit. Check for indirect changes from shared selectors, colors or nearby shadows. Scrolling content ends above the [running workout shortcut](../app/workouts.css), so its glass effect uses inset highlights. A backdrop blur there would sample empty space.
- **Scrolling.** The dock occupies the last grid row. Normally `#content` scrolls behind it, with padding and scroll padding so the last action clears the bar. The mini timer, open workout, gym sorting and software keyboard have separate bounds in [style.css](../app/style.css). Keep per-tab scroll restoration. Native dialogs own their scrolling and block the page behind them.
- **Keyboard.** Only [the shell](../app/main.js) computes offsets from the Visual Viewport. Focus alone does not hide the dock. At normal scale, a focused editable field and a substantial viewport reduction hide it. Only an overlay needs offsets. Never double-adjust a native resize, add per-form offsets or intercept pinch zoom.
- **Dismissal.** Clear temporary geometry on blur, sheet close or height recovery, including when focus remains. The 96 px threshold is a heuristic. If focus and a large stale reduction both persist, the browser cannot reliably distinguish that sample from an open keyboard.

### Viewport acceptance

| Path or condition | Check |
| --- | --- |
| Gym → Add → Name ↔ City → keyboard dismiss, then Cancel or Save | The sheet stays usable. Dismissal leaves no gray gap and the dock returns to its original position. |
| Action Library → Search and New Action | Keyboard response does not inherit another screen's geometry. Returning to the list preserves scroll unless the operation already resets it. |
| Equipment detail → edit a use → dismiss keyboard → cancel → close | The inline editor stays in the sheet. The dock remains blocked until the sheet closes and the list keeps its scroll position. |
| Keyboard Done with focus retained, stale resize or page restore | Height recovery clears offsets even with focus. Blur, close and page restoration recalculate independently of viewport events. |
| Rotation, pinch, different keyboard heights | Layout remeasures. Toolbar changes do not reserve keyboard space. Zoom and pan remain native. |

[Chromium and WebKit](../tests/viewport-flow.js) simulate viewport changes. Rotation and zoom are compatibility checks. Verify actual keyboard behavior on iPhone in both Safari and the Home Screen app before marking a device issue resolved. On the affected path, try tapping away and using Done, then Cancel and Save in separate runs.

## Data safeguards

- Keep the app local-first and offline-capable. Discuss any new account, sync, analytics or upload behavior with the owner first. Saving backups to Files or iCloud Drive is user initiated.
- Use synthetic data for fixtures, tests and shared examples. Keep private records, backups, media, screenshots and links out of Git, PRs, CI, test artifacts, logs, builds and previews.
- For an owner-requested visual review, keep real data in an isolated local copy and leave originals untouched. The only permitted upload is the final report to the owner's private Google Drive with explicit authorization. Verify owner-only access.
- Keep the production origin stable. Test offline operation, upgrades and recovery separately. Rolling back the application does not roll back data.

## Export is a product contract
Every saved data feature has an export plan in its spec and PR, not a follow-up ticket. All saved entities and attachments must have a documented representation. If an export is intentionally filtered, record the selection and completeness in its manifest, and do not present it as a complete export.

- Follow the [portable ZIP contract](action-library.md#portable-zip-contract). Keep the README, manifest, schema, data files and relative media paths stable. Preserve entered values, units and stored media bytes through export and restore.
- Document fields, IDs and relationships, units, time zones, null/missing semantics, enums, and original-vs-derived image behavior. Prefer stable identifiers over display names. No absolute local paths, external links required to resolve local media, or dependence on an installed app to understand the export.
- In GitHub Actions, validate a generated synthetic package independently against its schema and manifest. Check that linked IDs and assets exist, counts agree, original values and media remain usable, Unicode names work, and missing/corrupt media cannot silently produce a “complete” package. Add representative larger fixtures as the schema grows. CSV can be a companion view, not the canonical representation.
- **Historical restoration is an automated release gate.** After total loss, a user of an empty library must be able to restore an intact complete My Backup ZIP from any supported historical release in one confirmation, then edit and reopen with every entity, stable ID, relationship, note and original image preserved. Backup and data format versions and their migrations determine compatibility; app builds do not. Preserve immutable synthetic fixtures produced by released exporters, and keep them in the Chromium and WebKit UI tests. A parser-only round trip cannot substitute for an actual UI restore. Do not merge or publish when this gate fails. Import is empty-library-only; no merge, overwrite, partial restore, or automatic wipe. Damaged or unsupported newer packages must fail without writes. An export beyond supported limits must fail clearly; it is not a backup.

### Training analysis JSON contract

The [training analysis export](training-analysis-export.md) is a self-contained, media-free analytical dataset, not a restorable backup.

- **Default to complete training information.** Include new or changed persisted training-relevant entities and fields by default, including relevant notes, plans, catalog metadata and historical values. Document the reason for any intentional omission. Exclude media contents and references, presentation-only state, credentials and unrelated private data; do not export unknown extension fields implicitly.
- **Evolve the data and its semantics together.** Every PR changing persisted training data must review the export projection and update it, the embedded dictionary, documentation and relevant existing synthetic tests as needed in the same PR. Explain field meanings, relationships, IDs, units, time and ordering, null/missing/zero semantics, enums, and current versus historical or derived values. The exported file must be understandable without repository access or guessing.
- **Preserve the versioned contract.** Additive, backward-compatible fields may use the existing schema version; increment that version for breaking changes (including removals, renames, or incompatible changes to meaning, units, types or structure). Preserve stable IDs and original historical snapshots and units independently of the current catalog.
- **Keep the export lightweight and independent.** Produce one UTF-8 JSON containing its semantic dictionary; read only committed structured data, never media, and do not upload it. Keep the full ZIP backup and historical restoration contract independent and unchanged.

## CI performance and test design

Follow the [CI performance and test policy](ci-performance.md) for every PR. Use its calibrated budgets and attribution rules. Choose the least expensive test layer that proves the risk, record relevant timing evidence, and fix reproducible regressions attributable to the change before merging. A timing alert alone is not a reason for an ablation test, rerun or unrelated optimization. Performance warnings never waive the production safety contract or authorize skipping a test.

## Work and review
1. Agree on one slice of the spec, its boundaries, and observable acceptance checks.
2. Work on a branch and open a PR. Include what changed, how it was tested, and what could not be verified. Use synthetic fixtures.
3. Run GitHub Actions on every PR. Check the actual diff for correctness, privacy, unexpected scope, regressions, and usability. Automated lint/test checks are not a substitute for reading the diff. Give data migrations, permissions, and production workflow changes a separate risk and recovery pass.
4. Do not merge with failing checks, unexplained skips, or known blocking defects. Refer product decisions and necessary device checks to Junjie. After independent review, proceed with merge or publication only as authorized for each action. Existing authorization needs no reconfirmation.
5. To publish, manually run the release workflow with `publish` enabled on the merged PR commit at the tip of `main`. PR jobs cannot deploy. Test the release again and deploy that exact artifact, with deployment secrets confined to the publish step. Use no paid or third-party AI review service without separate approval.

Use WebKit for routine visual review. Require a physical iPhone check only when a change affects device-specific behavior, such as keyboard dismissal, installed launch, offline reopening, storage or the Files picker. Check only the affected paths before release. Documentation alone needs no device check.
