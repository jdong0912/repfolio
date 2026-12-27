# Immutable historical backup fixtures

`production-6365c80.zip.b64` is the exact ZIP byte stream encoded as base64 only to keep the binary fixture easy to transport through Git. It is synthetic and contains no user data. SHA-256 of decoded ZIP: `ffce3cac0d6805c9aff44d04d25c7196e55caa49507fae3ab88736c80369a660`.

Generated on the isolated development computer using the **actual released** `app/archive.js::pack` from main commit `6365c80be2fe8f8ef9fcb9583c0a61149308d1cb`. All source blob hashes of the checkout were matched to the GitHub tree. That code's own `tests/fixture.js::fixture(4)` created fictional equipment, actions, gym/link records and a generated PNG. Before old-pack export we set a whitespace-sensitive multiline action note and gym note, added a synthetic free action, and included the optional build metadata with the released commit ID. We imported those synthetic bytes into the actual previous-release build at a fresh localhost origin in Chromium, clicked 添加与管理 → 备份与恢复 → 生成完整备份 → 保存备份文件, and froze the downloaded ZIP bytes. The accompanying expected JSON was independently recorded from the synthetic source data and image SHA-256 before the current importer ran. It includes the ZIP hash.

Do not regenerate this fixture with the current exporter or update its expected values to match importer output. Add another immutable fixture for future released formats. The app rejects pre-v8 ZIPs before writing. [frozenCatalog](../frozen-catalog.js) adapts synthetic data for other test scenarios only. It never migrates an installation or replaces the [released restore fixtures](#catalog-v8-clean-baseline).


## Released V3 fixtures (bce4fe6)

The `production-bce4fe6-backup.zip.b64` and `production-bce4fe6-seed.zip.b64` files are synthetic, immutable exports from the published V3 exporter at `bce4fe6900fcc3260e06636039505e30d452eed8`. The shared expected JSON records the original saved catalog. The starter uses the old container layout and seed marker with synthetic data. It includes an ordinary machine named Cable Station, an explicit default, active and archived uses with notes, a gym link and a shared generated icon (equipment, legacy thumbnail and gym cover). [Cable tests](../cable.test.js) verify rejection of both original ZIPs.

Decoded SHA-256: backup `7b0ebb3ad9e37c205a0af69a6d6c5d177565de11aa4de67daae6cf28de1aa3f9`; starter `29edbbdebc227189439c01e2cb2f14d59ffa13ccaeeac580e25d9a4e83247a88`.


## Installed-device and private-context release tests

Playwright 1.62.1 pins Linux WebKit r2336. New WebKit user journeys must use `testDevice(browser, options)`, which gives each simulated device an isolated, temporary **on-disk** profile and a browser of its own. Multiple tabs on the same device share that profile. An untouched `about:blank` startup tab is not an app tab; it keeps WPE running when a test closes its final application tab. Tests explicitly close the entire browser to verify process restarts. Chromium continues to use its normal isolated context.

The workout gate imports a synthetic library, records exercises, repetitions, weights and per-set units, and reopens offline. While the HTTP origin is still physically unavailable (verified from Node, not through the service worker), it verifies that an IndexedDB SQLite file really exists, closes the entire browser and relaunches the **same** profile. It compares the full workout/catalog snapshot, revision, media keys, MIME types and every image byte with the pre-shutdown export. The original historical date edits, offline saves, stale-tab conflict and backup/restore checks then run unchanged.

Why not use a private context for data durability? During the failed r2227 release check, the UI failed closed on its second offline workout-date edit. A local reproduction observed a native IndexedDB transport loss on the original document, followed by an aborted open in the fresh recovery realm, before a write transaction began. Controlled replacement of the disposable WebKit storage process reproduced this signature: on an **ephemeral** profile the fresh open requested `oldVersion=0` (no database), which the app correctly refused; on disk the same recovery found the original revision, record and media. The release logs do not establish the underlying reason the original browser service disconnected, nor a production iPhone data-loss incident. Do not retry arbitrary aborts, create an empty replacement, or replay writes to make this test green.

The original private-context cold-service-worker check and its separate validated disk peer-close test are retained as independent coverage, including original ZIP bytes, stale revisions and no cache warmup after peer disconnect. Their separation originated with the old r2227 [disk CacheStorage defect](https://github.com/microsoft/playwright/pull/41701); the new installed-device path checks disk CacheStorage and IndexedDB together. Real quota errors, stale writers and ambiguous commit acknowledgements must still fail visibly. No checks are skipped or retried.

To reproduce locally: `npm ci && npm run build && npx playwright install --with-deps chromium webkit`, then `npm test`, `npm run test:browser` (Chromium) and `ENGINE=webkit npm run test:browser`. For the narrower durable-workout check, use `ENGINE=webkit REPFOLIO_WEBKIT_SHARD=workout npm run test:browser`. Never run these fixtures against a personal browser profile or live data.

## Catalog v8 clean baseline

The owner authorized a one-time pre-v8 compatibility break. Keep the pre-v8 bytes for rejection tests. The checked-in catalog-v8-first backup and its expected JSON were captured from the first v8 candidate with synthetic catalog, gym, Cable metadata, action photo, app test image and three detached training entries. Both browsers must restore these exact frozen bytes via the user-facing restore path and preserve all entities and media. Do not regenerate the file to fix a failing test.


### V8 Cable names promoted to built-ins

`catalog-v8-cable-overlap.zip.b64` is a fictional, immutable archive from the unchanged v8 writer at `faf0515bddd94f53996ba75236543106455d40f1`. It uses app-generated PNG bytes, two fictional stations, two invented workouts and three synthetic custom definitions: a matching ID/name/muscle (normalized), the same name under another ID, and a different definition already owning a planned ID. Browser tests restore the original ZIP and separately reopen its original synthetic data installed at revision 41 in IndexedDB. They compare unchanged definitions, notes, workout snapshots and media bytes. Decoded ZIP SHA-256: `f7f2a7a393cc1782b8be40cc28eb205ccf9952f208a914950374758e3ddd467d`. Do not regenerate this using the post-promotion writer.

v8-32e3e58-plan-extensions.zip.b64: immutable synthetic output of the released #98 exporter (32e3e58), with numeric cycles, arbitrary per-idea current extensions and an occupied preference namespace; original ZIP SHA-256 943a6d9dcc6ff568854f3eb451a164810426f4c98a327cdfc938d256e3202c5a. Do not regenerate with the writer under test.

### HIIT v1 customized directory

`v8-4b54546-hiit-v1.zip.b64` is a synthetic immutable backup from the exact released #175 exporter (4b545462d572ff0158be6bbdec60ef84a8c96bc1). Its exporter, schema, model and ZIP writer blob hashes matched the release tree. It represents a renamed rower with an original app-generated 192px test PNG, a different-ID custom name ＢＯＸ ＪＵＭＰ and an existing different-name owner of a newly reserved ID. An original Wall Ball row also shares the synthetic HIIT photo for the subsequent name update. Other former presets were deleted, and the catalog contains unknown extension fields. The expected JSON preserves the original source metadata and media hash. Decoded ZIP SHA-256: `54ddae987dd415fb1ba0346d9c9f93bc9c130e4e02ac44c8ed5f520f45016289`. Do not regenerate with the current writer.
