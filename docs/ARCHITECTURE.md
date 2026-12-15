# Architecture (Phase 0 findings and Phase 1 design)

## Evidence
- `main` (1a3bbdc) holds only a README. Remote has one branch.
- `feature/import-handoff-guard-v0.1.1` (e8ff1cc): Guard v0.1.1, byte-identical to the original archive, 59 tests pass. Local only until pushed.
- Public `ems-economic-intelligence` (553a33c): demo-data inflation/trade viewer; `index.html` was corrupted (rendered text, no tags), script file misnamed `.app.js`, no tests. Not merged here; reuse only its dark palette idea. No private data goes there.
- Notion (read only): TASKS, PROJECTS, SYSTEMS, DECISIONS, KNOWLEDGE, DAILY LOGS databases exist. Systems registered: ALL, OS, ACA, BUS, HUM, INT, NBL. No FIN, HEALTH, HUMAN split, KNOWLEDGE or GAMES entries.
- Conflicts to resolve by the owner: Main Workspace page lists OS/ACA as Preparing while the directory says Active; FIN was deliberately not made a system (2026-11-09) but the work order asks for it; HEALTH and HUMAN are one system (HUM) in Notion; two possibly duplicate raisin-pilot tasks.

## Stack decision
Plain HTML/CSS/JS, no framework or dependency (installs are unavailable and unnecessary at this size). Logic in `web/js/core` has no DOM access, so Node tests run it directly. Views build DOM with text nodes only; CSP `default-src 'self'` and no network calls.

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
Node: 18 tests (rules, audit trail, import safety, backup round trip, Arabic search, i18n coverage, asset references, no network or markup injection, Guard reads exported tasks.json and agrees on counts). Guard: 59 unchanged. Browser: Playwright iPhone 13 profile over every route, console errors, horizontal overflow, 44px touch targets, RTL/LTR switch. Not tested: a physical iPhone, Safari engine, installed PWA behavior.

## Known limitations
Data is per browser; clearing site data erases it (export backups). No sync between devices. Mock data only on request. Dates use the device clock. Specialist modules are task lists plus truthful "planned" lists.

## Roadmap
Phase 2 decisions/blocker/review models and Guard rules shown in-app · Phase 3 specialist workspaces · Phase 4 game engine and Game Theory Lab (hypothetical mango scenario, never real prices) · Phase 5 Notion read-only sync after approval.
