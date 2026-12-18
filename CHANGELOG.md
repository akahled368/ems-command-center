# Changelog

## Unreleased - Home rebuild and systems directory (2026-12-18)
- Home rebuilt (mobile-first, RTL/LTR): header with date and mode, quick actions (new task, all tasks, new project), a single "Next step" card, four metric tiles that open the filtered task list, then two columns on wide screens (focus, blockers, deadlines, next actions | projects, active tasks, registered systems, decisions).
- Systems directory re-read from the Notion "EMS SYSTEMS - Directory" on 2026-12-18: 7 registered systems (ALL, OS, ACA Active; BUS, HUM, INT, NBL Preparing), unchanged. The systems page now separates them from other modules (FIN, KNOWLEDGE: support modules; GAMES: planned, status page only). No system was added. Statuses `Planned` and `Module` are app labels, not Notion values (Notion has Active, Preparing, Paused, Under Review).
- Service worker cache `ems-shell-v16`. Tests: systems unit test and 6 E2E checks (158 per viewport).

## Unreleased - reconstructed history package and PR #29 (2026-12-18)
- Added `history-packages/reconstructed-github-pr-history-2026-12-17/`: an independent, clearly labelled RECONSTRUCTED package (not the missing `ems-history-package-v2-2026-12-16.zip`) built only from the GitHub API list of this repository's 18 pull requests. Dry-run CLI: 18 seen / 18 parsed, 18 accepted_for_review, 0 rejected, 0 conflicting, 15 relationships resolved, 1 artifact checksum verified; 3 expected `unlisted-package-file` warnings (README, REVIEW_LOG, SHA256SUMS). Report: `history-packages/reports/`. Never imported.
- Guard tests (`ReconstructedPackageTests`) check the checksums and the dry-run contract (`records_seen`, `records_parsed`, `counts.*`, `dry_run_only`, `live_store_modified`).
- Merged PR #29 (dashboard visual refresh, CSS only, includes reduced-motion rules).

## Unreleased - final consolidation (2026-12-17)
- Persistence: a save built on data that could not be read at start-up is now refused (the store re-reads first), so temporarily unreadable saved data is never overwritten. A failed undo whose rollback also fails now re-syncs memory with storage and notifies the screen.
- UI: failed actions show a red "Not saved" alert (role=alert, scrolled into view) with a localized message; unknown error codes fall back to a generic message instead of showing a raw code. Decision and mailbox workflow errors no longer show raw codes.
- Dashboard: with data, today's focus, blockers, deadlines and next actions now come before the system cards; metric cards are compact on phones.
- Service worker cache bumped to ems-shell-v15.
- Tests: `tests/persistence-recovery.test.js` (5 tests) and a storage-failure block in the browser E2E (152 checks per viewport).

## Unreleased - CI workflow hardening
- Extended the existing tests workflow with a checksum-verified OSV dependency audit (skipped with an explicit notice when no dependency manifests exist), a redacted Gitleaks history scan, and Node built-in coverage reporting.
- Pinned updated Node 24-compatible GitHub Actions revisions; existing tests, benchmark, compilation, and whitespace checks remain in the same workflow.
- Added full Git-history and working-tree secret scans, a retained Node coverage artifact, and synthetic browser E2E runs at iPhone and desktop viewports.
- Added a checksum-verified Actionlint gate and documented the contributor, PR acceptance, release, and physical-device validation workflow.
- Local mailbox records now group visibly by thread and expose status changes only through validated workflow actions; synthetic browser acceptance covers create, edit, duplicate detection, transition, and delete.

## Unreleased - feature/historical-ingestion-readiness (review fixes)
- CLI dry-run reports now include a deterministic SHA-256 digest of the redacted report; it is unsigned and does not attest package contents or approval.
- Owner decision: an identifiable source with no date is a warning (`source-date-unknown`), not a rejection; unidentifiable sources still reject. 5 new tests (42 historical tests).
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
