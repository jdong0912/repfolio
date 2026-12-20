# Repfolio

## Non-negotiable release requirement: a complete backup must be restorable

After total loss, a user with an actually empty library must be able to select an intact full My Backup ZIP from any supported historical release, confirm once, recover every saved entity, stable ID, relationship, note and image, and continue editing and reopening the app. Compatibility is determined by the documented backup and data format versions and their migrations. An app build mismatch alone must never block recovery.

Import initializes an empty library only. No merge, partial recovery, conflict comparison, automatic wipe or overwrite. Unsupported newer or damaged files must fail without writes. A successful full export must remain importable.

**Every developer must preserve this contract.** Historical backup restoration through the real import UI is an automated release gate in Chromium and WebKit. Keep immutable synthetic backups from released exporters and extend migration coverage as formats evolve. Never replace a historical fixture with output from the code under test.

The personal-use [project-wide UI scope](docs/engineering-agreement.md#project-wide-ui-scope-personal-use) applies to every screen.

Read the [engineering agreement](docs/engineering-agreement.md) and the [portable ZIP and migration contract](docs/action-library.md#portable-zip-contract) before changing storage, export, import or schemas.
