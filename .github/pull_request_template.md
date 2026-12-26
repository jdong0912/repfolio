## Scope
- What changed, and what did not?
- Spec / acceptance checks:

## Tests
- [ ] GitHub Actions checks passed
- [ ] Affected user path tested, or reason it could not be tested
- [ ] WebKit [portrait comparisons](https://github.com/jdong0912/repfolio/blob/main/docs/engineering-agreement.md#project-wide-ui-scope-personal-use) for visual changes and targeted iPhone checks for device-specific changes (or N/A)

## CI performance
- [Test policy and budgets](https://github.com/jdong0912/repfolio/blob/main/docs/ci-performance.md) · [Reports](https://github.com/jdong0912/repfolio/actions/workflows/ci-performance.yml)
- What regression is covered, at which test layer? If no test changed, explain why.
- Source run link, elapsed time, slowest browser step, estimated runner minutes and affected jobs compared with baseline (see current policy; no separate timing run required):
- [ ] Reviewed timing alerts, if any. Distinguished infrastructure/known baseline variation from evidence of a change-induced regression; resolved attributable reproducible regressions without weakening coverage.

## Data and export (if changed)
- [ ] Schema, file names, IDs/links, and media representation have been considered or updated
- [ ] Synthetic export validates independently, including any referenced files (or N/A)

## Review
- [ ] Diff checked for regressions, privacy, and scope
- [ ] Data migration, permissions, or release risks and recovery are documented (or N/A)

Notes / preview:
