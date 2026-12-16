# Architecture (Phase 0 findings and Phase 1 design)

## Evidence
- `main` (1a3bbdc) holds only a README. Remote has one branch.
- `feature/import-handoff-guard-v0.1.1` (e8ff1cc): Guard v0.1.1, byte-identical to the original archive, 59 tests pass. Local only until pushed.
- Public `ems-economic-intelligence` (553a33c): demo-data inflation/trade viewer; `index.html` was corrupted (rendered text, no tags), script file misnamed `.app.js`, no tests. Not merged here; reuse only its dark palette idea. No private data goes there.
- Notion (read only): TASKS, PROJECTS, SYSTEMS, DECISIONS, KNOWLEDGE, DAILY LOGS databases exist. Systems registered: ALL, OS, ACA, BUS, HUM, INT, NBL. No FIN, HEALTH, HUMAN split, KNOWLEDGE or GAMES entries.
- Conflicts to resolve by the owner: Main Workspace page lists OS/ACA as Preparing while the directory says Active; FIN was deliberately not made a system (2026-11-09) but the work order asks for it; HEALTH and HUMAN are one system (HUM) in Notion; two possibly duplicate raisin-pilot tasks.

## Stack decision
Plain HTML/CSS/JS, no framework or dependency (installs are unavailable and unnecessary at this size). Logic in `web/js/core` has no DOM access, so Node tests run it directly. Views build DOM with text nodes only; CSP `default-src 'self'` and no network calls.

## Phase 2 additions
`core/schema.js` declares every record type (fields, labels, links, rules) once; the store, forms, lists, search and import all read it, so a new record type is one entry. `core/calc.js` holds all calculations as pure functions. Rules: required links must exist; a record other records require cannot be deleted; optional links are cleared and logged; money figures carry a basis (Actual/Forecast/Assumption) and are summed per basis; demo records never mix into real totals. Habits, goals and skills are private: excluded from Home, global search and the Guard export (they are in backups).

## Modules
`core/model.js` rules, cockpit, focus, search · `core/store.js` persistence, audit, import plan · `core/i18n.js` strings ·
`data/systems.js` directory and mock generator · `ui/app.js` routing and views · `sw.js` offline shell.

## Conceptual data model vs Notion
| Entity | Phase 1 | Notion today |
|---|---|---|
| System | static directory | SYSTEMS database |
| Task | yes (id, system, status, priority, due, next action, blocker, evidence, label, source, timestamps) | TASKS database |
| Project | yes (basic) | PROJECTS database |
| Decision | yes (basic, import only) | DECISIONS database |
| Audit/Event | task changes with before/after | none |
| Goal, Metric, Risk, Review, Evidence, Research, Knowledge, Simulation, Learning Record | not built | partly in KNOWLEDGE, DAILY LOGS; rest absent |

Labels: verified, owner-reported, assumption, proposal, draft, mock, unverified, needs-review. Guard imports are marked needs-review. No new Notion schema is proposed.

## Notion integration path (not implemented)
Official Notion API with an internal integration limited to the listed databases; read-only first. Needs a hosted backend (a token cannot live in a PWA). Notion limits requests to about 3 per second on average, so sync must batch and back off on HTTP 429. Conflicts: Notion wins; the app shows differences and never overwrites silently. Privacy: Health data never leaves the device. Until approved, the manual import path is the integration.

## Automation level
M0 only. iPhone PWAs cannot be assumed to run background sync or notifications; none are claimed.

## Testing
Node: 40 tests (rules, audit trail, CRUD and delete rules, persistence across reopen and storage failures, restore/undo, import safety, GPA and finance maths, basis separation, private modules, Arabic digits and search, i18n coverage, asset references, no network or markup injection, Guard compatibility and duplicate-rule parity). Guard: 59 unchanged. Browser (`tests/e2e/run.js`, 110 checks): iPhone 13 profile, full create/edit/delete flows in every module, reload and new-tab persistence, backup download, reset, restore, undo, import, every route, console errors, overflow, 44px targets, RTL/LTR, offline. Not tested: a physical iPhone, Safari engine, installed PWA behavior.

## Known limitations
Data is per browser; clearing site data erases it (export backups). No sync between devices. Mock data only on request. Dates use the device clock. Specialist modules are task lists plus truthful "planned" lists.

## Roadmap
Remaining Phase 2: reviews, goals/metrics, risks, Guard audit report in-app · Phase 3 specialist workspaces · Phase 4 game engine and Game Theory Lab (hypothetical mango scenario, never real prices) · Phase 5 Notion read-only sync after approval.
