# EMS Command Center

Arabic-first, mobile-first, dependency-free PWA for the Economic Mindset System (EMS). Private repository.

**Status: Phase 1 (manual mode M0).** Notion stays the canonical record. This app has no Notion connection, no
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
- **Import Review:** isolated synthetic-only archive queue, record review decisions, privacy-gated previews, mailbox duplicate-ID conflicts and an in-memory audit trail. Privacy controls are client-side only; this prototype does not import or export archive data.
- **Data safety:** local storage only, full backup, restore with preview, merge-import with preview, one-step undo of the last import/restore, link-integrity check, Handoff Guard `tasks.json` import/export.
- Arabic/English, RTL/LTR, offline app shell. Demo data is labelled "mock", used for figures only when no real data exists, and removable.

## What does not work yet
Health tracking, the Game Series and Game Theory Lab, Notion sync, push notifications, background jobs, multi-device sync, file storage (only references to files). See `docs/ARCHITECTURE.md`.

## Package review (check only)
More -> "Review a data package": choose `manifest.json`, `sources.json` and the records file of an `ems-history-package` v1. The check runs on the device and saves nothing. See `docs/HISTORICAL_DATA_VALIDATION_RULES.md`.

## Known limits (verified against the code)
- Full backups include private HUM records (habits, goals, skills). HUM is excluded only from Home, global search and the Guard task export, so keep backup files private. This is not encryption or access control.
- ACA assessment averages are plain averages; assessment weights are not applied.
- The GPA scenario calculator does not model the university's grade-replacement policy.
- If the browser refuses to save (storage full or blocked), the action is refused with a message and nothing changes in memory or storage; undo refuses a damaged undo copy.
- Not tested on a physical iPhone/Safari or as an installed PWA.

## Run
No install step. `cd web && python3 -m http.server 8000`, open http://localhost:8000.
Single-file review copy: `python3 tools/build_preview.py out.html`.
Config: none required; see `.env.example` (reserved for Phase 5, empty by design).

## Test
```
node --test tests/*.test.js                      # app logic, archive review, calculations, data safety and bounded-context services (91)
python3 -m unittest test_ems_tools test_ems_audit  # Handoff Guard, unchanged (59)
```
Browser regression for iPhone and desktop sizes (needs Playwright): `(cd web && python3 -m http.server 8765) & node tests/e2e/run.js out/`.

## Layout
`web/` the app · `tests/` Node tests · `tools/` icon and preview scripts · `docs/` architecture ·
`ems_tools.py`, `ems_audit.py`, `test_*.py`, `README_OPERATING_MANUAL.md` the imported Handoff Guard v0.1.1 (untouched).

Changes: `CHANGELOG.md`. Owner approval is required before any push, merge, or deployment.
