# Immutable historical backup fixtures

`production-6365c80.zip.b64` is the exact ZIP byte stream encoded as base64 only to keep the binary fixture easy to transport through Git. It is synthetic and contains no user data. SHA-256 of decoded ZIP: `ffce3cac0d6805c9aff44d04d25c7196e55caa49507fae3ab88736c80369a660`.

Generated on the isolated development computer using the **actual released** `app/archive.js::pack` from main commit `6365c80be2fe8f8ef9fcb9583c0a61149308d1cb`. All source blob hashes of the checkout were matched to the GitHub tree. That code's own `tests/fixture.js::fixture(4)` created fictional equipment, actions, gym/link records and a generated PNG. Before old-pack export we set a whitespace-sensitive multiline action note and gym note, added a synthetic free action, and included the optional build metadata with the released commit ID. We imported those synthetic bytes into the actual previous-release build at a fresh localhost origin in Chromium, clicked 添加与管理 → 备份与恢复 → 生成完整备份 → 保存备份文件, and froze the downloaded ZIP bytes. The accompanying expected JSON was independently recorded from the synthetic source data and image SHA-256 before the current importer ran. It includes the ZIP hash.

Do not regenerate this fixture with the current exporter or update its expected values to match importer output. Add another immutable fixture for future released formats. The V1 test constructs a **contract migration fixture** from the historical archive (adjusted catalog version, omitted note, recomputed hashes); it is not presented as an export of a shipped V1 application.


## Released V3 fixtures (bce4fe6)

The `production-bce4fe6-backup.zip.b64` and `production-bce4fe6-seed.zip.b64` files are synthetic, immutable exports from the unchanged published V3 exporter at `bce4fe6900fcc3260e06636039505e30d452eed8`. The shared expected JSON is the original saved catalog, before migration. The starter fixture uses the real old container/data layout and seed marker, but contains no private starter data. The fixture deliberately includes an ordinary machine named Cable Station, an explicit default, active and archived uses with notes, a gym link and a shared generated icon (equipment, legacy thumbnail and gym cover). Never refresh these fixtures using the V4 code under test. Browser restore through Files and installed V3 IndexedDB reopen/edit are separate gates.

Decoded SHA-256: backup `7b0ebb3ad9e37c205a0af69a6d6c5d177565de11aa4de67daae6cf28de1aa3f9`; starter `29edbbdebc227189439c01e2cb2f14d59ffa13ccaeeac580e25d9a4e83247a88`.
