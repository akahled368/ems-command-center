# EMS Command Center

Arabic-first, mobile-first, dependency-free PWA for the Economic Mindset System (EMS). Private repository.

**Status: Phase 1 (manual mode M0).** Notion stays the canonical record. This app has no Notion connection, no
backend, no secrets. Data lives only in the browser on the device and moves in and out through files.

## What works now
- Home cockpit: main priority + up to two supporting (chosen by the owner, never by the app), active tasks, blockers,
  next actions, deadlines, projects, decisions, system status.
- System directory: 11 modules with truthful state. Status is copied from the Notion registry (as of 2026-12-14);
  modules not registered there (FIN, HEALTH, HUMAN, KNOWLEDGE, GAMES) show "Not registered".
- Shared tasks/projects/decisions: validated status changes (in progress needs a next action, Done needs evidence),
  audit trail with before/after, one-owner-system per task.
- Search (Arabic spelling-tolerant), Arabic/English with RTL/LTR, offline app shell (service worker).
- Import: full backup or Handoff Guard `tasks.json`, with a preview; nothing is overwritten unless chosen.
- Export: full backup JSON and a Guard-compatible `tasks.json`.
- Demo data: labelled "mock", removable, never exported to the Guard.

## What does not work yet
Specialist workspaces beyond a task list (Phase 3), the Game Series and Game Theory Lab (Phase 4), Notion sync, push
notifications, background jobs. See `docs/ARCHITECTURE.md`.

## Run
No install step. `cd web && python3 -m http.server 8000`, open http://localhost:8000.
Single-file review copy: `python3 tools/build_preview.py out.html`.
Config: none required; see `.env.example` (reserved for Phase 5, empty by design).

## Test
```
node --test tests/*.test.js                      # app logic, i18n, assets, Guard compatibility (18)
python3 -m unittest test_ems_tools test_ems_audit  # Handoff Guard, unchanged (59)
```
Browser checks at iPhone size use Playwright (see `docs/ARCHITECTURE.md`, Testing).

## Layout
`web/` the app · `tests/` Node tests · `tools/` icon and preview scripts · `docs/` architecture ·
`ems_tools.py`, `ems_audit.py`, `test_*.py`, `README_OPERATING_MANUAL.md` the imported Handoff Guard v0.1.1 (untouched).

Changes: `CHANGELOG.md`. Owner approval is required before any push, merge, or deployment.
