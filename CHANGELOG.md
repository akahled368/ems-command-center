# Changelog

## Unreleased - CI workflow hardening
- Extended the existing tests workflow with a checksum-verified OSV dependency audit (skipped with an explicit notice when no dependency manifests exist), a redacted Gitleaks history scan, and Node built-in coverage reporting.
- Pinned updated Node 24-compatible GitHub Actions revisions; existing tests, benchmark, compilation, and whitespace checks remain in the same workflow.
- Added full Git-history and working-tree secret scans, a retained Node coverage artifact, and synthetic browser E2E runs at iPhone and desktop viewports.
- Added a checksum-verified Actionlint gate and documented the contributor, PR acceptance, release, and physical-device validation workflow.
- Local mailbox records now group visibly by thread and expose status changes only through validated workflow actions; synthetic browser acceptance covers create, edit, duplicate detection, transition, and delete.

## Unreleased - feature/historical-ingestion-readiness (review fixes)
- CLI dry-run reports now include a deterministic SHA-256 digest of the redacted report; it is unsigned and does not attest package contents or approval.
- Duplicate `source_id` now makes all affected references ambiguous (no first-wins); duplicate `record_id` is a duplicate candidate (identical) or conflict (different), never auto-merged.
- Cycle detection flags only real cycle edges (strongly connected components, iterative).
- Safe handling of corrupt input: deep JSON, NUL, invalid paths, ValueError/RecursionError, surrogates; coded errors only.
- Explicit size/count/resource limits; no write or apply path added.
- 25 new regression tests in `tests/test_historical_ingest.py`.

## Unreleased - feature/command-center-phase-2
- Generic record layer: create/edit/delete with validation, required links, cascade rules, audit trail.
- ACA, BUS, FIN, HUM, Knowledge/INT workspaces; OS conflict checks; quiz; GPA scenario calculator.
- Full backup, restore with preview, undo, link-integrity check; backup schema 2 (schema 1 still loads).
- 36 Node tests, 110-check browser test at iPhone size.

## Unreleased - feature/command-center-phase-1
- Phase 1 PWA: cockpit, system directory, tasks/projects/decisions, search, import/export, Arabic/English, RTL.
- Domain rules (status transitions, evidence, focus limits), on-device store with audit trail.
- Node tests (18) and architecture documentation.
- Based on feature/import-handoff-guard-v0.1.1 (Handoff Guard v0.1.1 imported unchanged; 59 tests).
