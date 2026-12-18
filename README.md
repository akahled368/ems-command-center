# EMS Command Center

Arabic-first, mobile-first, dependency-free PWA for the Economic Mindset System (EMS). Private repository.

**Status: Local-first integration candidate; not release-approved.** Notion stays the canonical record. This app has no Notion connection, no
backend, no secrets. Data lives only in the browser on the device and moves in and out through files.

## What works now (Phase 2)
- **Home:** main priority + up to two supporting (chosen by you, never by the app), blockers, deadlines incl. exams, next actions, projects with next step, decisions, system status.
- **Create / edit / delete** for tasks, projects, decisions and every module record. Deleting is confirmed, blocked when other records depend on the item, and traced in the change history.
- **ACA:** courses, exams and grades, GPA from your entries, GPA scenario calculator, study sessions, study priorities (with reasons), question bank and quiz that records what you miss, lecture/file references.
- **BUS:** suppliers/customers, deals with stages, cost/revenue/margin (actual, forecast and assumption never added together), negotiation log, inventory.
- **FIN:** transactions (every one must say Actual, Forecast or Assumption), budgets vs actual spending, cash flow from actual only, project-level figures.
- **HUM:** habits with daily check, goals, skills (self-rated until you attach evidence). Private: hidden from Home and global search.
- **Knowledge / INT:** notes, ideas, lessons, research and sources (source and date flagged when missing), linked to projects and courses, searchable.
- **OS:** priority-conflict checks (P1 overload, overdue, missing next action, duplicate tasks using the Handoff Guard rule).
- **Import Review:** the in-app archive review route (`#/review`) is read-only and uses synthetic fixtures; the separate package-review screen checks an `ems-history-package` v1 package locally and saves nothing. Neither path imports records into the live store. Privacy controls are client-side only.
- **Data safety:** local storage only, full backup, restore with preview, merge-import with preview, one-step undo of the last import/restore, link-integrity check, Handoff Guard `tasks.json` import/export.
- Arabic/English, RTL/LTR, offline app shell. Demo data is labelled "mock", used for figures only when no real data exists, and removable.

## What does not work yet
Health tracking, the Game Series and Game Theory Lab, Notion sync, push notifications, background jobs, multi-device sync, file storage (only references to files). See `docs/ARCHITECTURE.md`.

## Package review (check only)
More -> "Review a data package": choose `manifest.json`, `sources.json` and the records file of an `ems-history-package` v1. The check runs on the device and saves nothing. See `docs/HISTORICAL_DATA_VALIDATION_RULES.md`.

## Known limits (verified against the code)
- Full backups include private HUM records (habits, goals, skills). HUM is excluded only from Home, global search and the Guard task export, so keep backup files private. This is not encryption or access control.
- ACA assessment averages are plain averages; assessment weights are not applied.
- The GPA scenario calculator supports grade replacement when you enter each repeated course's credits, old grade points and expected new grade points; it does not infer the university's policy or repeated attempts from course records.
- If the browser refuses to save (storage full or blocked), the action is refused with a message and nothing changes in memory or storage; undo refuses a damaged undo copy.
- Not tested on a physical iPhone/Safari or as an installed PWA.

## Run
No install step. `cd web && python3 -m http.server 8000`, open http://localhost:8000.
Single-file review copy: `python3 tools/build_preview.py out.html`.
Config: none required; see `.env.example` (reserved for Phase 5, empty by design).

## Test
```
node --experimental-test-coverage --test tests/*.test.js
python3 -m unittest test_ems_tools test_ems_audit tests.test_historical_ingest tests.test_archive_store_model tests.test_archive_store_adapters
```
The Node test runner prints line, branch and function coverage. CI also runs the synthetic
platform benchmark, redacted Gitleaks secret scan, and OSV dependency audit when supported
dependency manifests or lockfiles are present. Python tests use the standard library only;
no Python coverage tool or threshold is configured.

Browser E2E uses synthetic data at both iPhone 13 and desktop viewports (install Chromium once
with `npm ci && npx playwright install chromium`, then serve `web/` with
`python3 -m http.server 8765 --directory web`). Run
`EMS_E2E_VIEWPORT=iphone npm run test:e2e -- e2e-out/iphone` and
`EMS_E2E_VIEWPORT=desktop npm run test:e2e -- e2e-out/desktop`.

Physical iPhone/Safari checklist (not covered by Chromium automation): install the PWA from
Safari over HTTPS; verify Arabic RTL and English LTR, create/edit a synthetic task, export a
backup and confirm the private-HUM warning, reload and reopen the app, test offline launch
after a successful online visit and reconnect, then remove the synthetic site data. Do not use
real or private records for this check.

## Contributor and release workflow

Run the local quality gates from the repository root:

```
npm ci --ignore-scripts
node --experimental-test-coverage --test tests/*.test.js
python -m unittest test_ems_tools test_ems_audit tests.test_historical_ingest tests.test_archive_store_model tests.test_archive_store_adapters
node tools/benchmark_platform.js
python -m compileall -q ems_audit.py ems_tools.py tools tests
actionlint .github/workflows/tests.yml
git diff --check
```

For browser acceptance, install Chromium with `npx playwright install chromium`, serve `web/`
on port 8765, and run both E2E commands above. Use synthetic fixtures only. CI retains
`node-coverage-<run_id>` as a downloadable artifact for 7 days; Python coverage is not measured.
The same workflow retains mobile/desktop E2E screenshots for 7 days, including on failure.
Gitleaks reports working-tree and full fetched Git-history scans separately. OSV runs when a
supported dependency manifest exists; a missing manifest is an explicit skip, while scanner or
network failures fail the gate. The workflow pins each GitHub Action to a full commit SHA and
labels it with the corresponding release.

**Contributor checklist:** keep storage and backup compatibility; use synthetic-only test data;
add tests for behavior changes; report exact commands/results and known limitations; keep secrets
out of PR logs; do not claim physical-device or production validation from browser tests.

**PR acceptance checklist:** verify the target and dependency chain; inspect the full diff;
confirm Node, Python, E2E, benchmark, compilation, actionlint, whitespace and security gates;
check that storage/privacy constraints remain intact; request independent review before release.

**Release checklist:** confirm the exact merge base and commit range, dependency PR disposition,
green current-head CI and downloadable coverage, Gitleaks/OSV outcomes, rollback plan, and owner-run
iPhone/Safari/PWA checklist. No merge to `main`, deployment, or real-data import is authorized by
these checks alone.

Implementation owns code and reproducible evidence; an independent reviewer owns change review;
the repository owner retains approval for merging to `main`, deployment, permissions, and any
real-data operation. Verified changes may be pushed only to the authorized integration branch.

## Layout
`web/` the app · `tests/` Node tests · `tools/` icon and preview scripts · `docs/` architecture ·
`ems_tools.py`, `ems_audit.py`, `test_*.py`, `README_OPERATING_MANUAL.md` the imported Handoff Guard v0.1.1 (untouched).

## Current integration validation — 2026-12-17

- Validated branch: `feature/command-center-phase-2`; source head `904f08ee74c3b78a7cbef19dbb80848fdaec405f`.
- Service-worker shell cache: `ems-shell-v15`.
- Exact-head GitHub Actions run: [50012828844](https://github.com/akahled368/ems-command-center/actions/runs/50012828844) — 127/127 Node tests, 45 historical-ingestion tests, 16 Archive Store foundation tests, 59 Handoff Guard checks, synthetic benchmark integrity, iPhone 13/desktop Chromium E2E (152/152), Python compilation, actionlint, whitespace, Gitleaks and OSV steps all completed successfully.
- Browser E2E profiles are local Chromium emulation, not physical iPhone Safari or installed-PWA validation.
- The original historical package v2 and its corrected v2.1 revision are available in the ChatGPT Library; the exact validator CLI dry-run is still pending. No historical package was imported. Protected Vercel Preview remains unverified; no Preview deployment is claimed.

Changes: `CHANGELOG.md`.
