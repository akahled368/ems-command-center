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
Node: 36 tests (rules, audit trail, CRUD and delete rules, persistence across reopen, restore/undo, import safety, GPA and finance maths, basis separation, private modules, Arabic digits and search, i18n coverage, asset references, no network or markup injection, Guard compatibility and duplicate-rule parity). Guard: 59 unchanged. Browser (`tests/e2e/run.js`, 110 checks): iPhone 13 profile, full create/edit/delete flows in every module, reload and new-tab persistence, backup download, reset, restore, undo, import, every route, console errors, overflow, 44px targets, RTL/LTR, offline. Not tested: a physical iPhone, Safari engine, installed PWA behavior.

## Known limitations
Data is per browser; clearing site data erases it (export backups). No sync between devices. Mock data only on request. Dates use the device clock. Specialist modules are task lists plus truthful "planned" lists.

## Roadmap
Remaining Phase 2: reviews, goals/metrics, risks, Guard audit report in-app · Phase 3 specialist workspaces · Phase 4 game engine and Game Theory Lab (hypothetical mango scenario, never real prices) · Phase 5 Notion read-only sync after approval.


## Modular platform foundation — Stage 1 (2026-12-16)

The first implementation seam is introduced without changing the persisted data format or replacing the current store:

- `web/js/platform/repository.js` defines a narrow repository port and validates that the selected adapter implements the existing application operations.
- `web/js/platform/application.js` is the composition root: it selects the current store adapter and exposes the repository to the UI.
- `web/js/ui/kit.js` now obtains its store interface from the composition root rather than constructing the concrete store itself.
- `web/index.html` loads platform contracts before UI modules.
- `web/sw.js` caches the new platform files and bumps the shell cache version.

The repository port intentionally preserves the existing API used by current screens. It is an anti-corruption boundary for this first slice, not yet a domain-level redesign. The composition root now selects browser storage (with the existing in-memory fallback), creates the concrete `core/store.js` adapter, and exposes only the repository, a storage-health flag, and preference accessors. UI modules no longer access `localStorage` or instantiate the concrete store. Storage key, schema version, backup and import/restore formats are unchanged. Tests in `tests/platform.test.js` cover composition, save/find, backup/restore, integrity, contract validation, adapter encapsulation, and the presentation persistence boundary.

Next: progressively move UI call sites to explicit application use cases, then split domain policies from persistence operations only where tests demonstrate safe boundaries. Do not replace localStorage or introduce remote sync until a measured need and migration plan exist.


## Tasks & Execution bounded context — Stage 3 (2026-12-16)

The first application-level bounded context is extracted behind the repository port:

- `web/js/application/tasks.js` exposes the Tasks use cases: list, find, save, and setFocus. It depends on the repository contract, not on browser storage, DOM APIs, or the concrete store implementation.
- `web/js/ui/kit.js` creates the service from the composition root's repository and exposes it to presentation modules as `K.tasks`.
- Main task list/detail/form interactions and specialist task summaries use the Tasks service for task-specific reads and writes.
- Existing task validation, focus limits, audit behavior, and persistence remain in the current model/store adapter. This stage moves the application boundary; it does not duplicate or rewrite domain rules.
- The new module is loaded by the application shell and included in the offline service-worker cache.
- `tests/tasks_application.test.js` covers contract validation, use-case delegation, integration with the existing in-memory store adapter, and the UI boundary.

No task schema, storage key, backup/import format, or store implementation was changed. This is the first bounded-context extraction, not a claim that every cross-domain read has been eliminated. No real data, migration, cloud integration, merge to main, or deployment is part of this stage.


## Projects & Portfolio bounded context — Stage 4 (2026-12-16)

The second application-level bounded context is extracted behind explicit repository and Tasks ports:

- `web/js/platform/repository.js` exposes `listProjects()` as a project collection query without making the application service inspect raw repository state.
- `web/js/application/projects.js` exposes list, find, save, remove, and tasksFor use cases. It depends on the repository port and the Tasks application service, not on DOM APIs or browser storage.
- The composition/UI kit creates the Projects service as `K.projects`.
- Generic project list, form, detail, relationship lookup, and delete flows route through Projects; specialist project summaries and linked-task panels use Projects queries.
- Existing store validation, audit behavior, relationship protections, and task unlink behavior remain authoritative.
- The new module is loaded by the app shell and included in the offline service-worker cache.
- `tests/projects_application.test.js` covers contract validation, delegation, store integration, relationship behavior, and presentation boundaries. Repository query coverage is added to `tests/platform.test.js`.

No project schema, storage key, backup/import format, or persistence implementation was changed. This stage extracts an application boundary; it does not yet move project domain policies out of the legacy store. No real data, migration, cloud integration, merge to main, or deployment is part of this stage.


## Decisions & Governance bounded context — Stage 5 (2026-12-16)

The third application-level bounded context introduces explicit decision operations without replacing the existing store or audit log:

- `web/js/application/decisions.js` exposes list, find, save, remove, project-scoped lookup, and guarded status transitions.
- Decision status transitions are constrained to Proposed → Approved / On Hold / Rejected, with On Hold allowed to return to Proposed or move to Approved / Rejected. Approved and Rejected are terminal in this workflow; edits to other decision fields remain possible.
- Decisions can optionally reference a project through `projectId`. Existing stored records without the field remain readable and are treated as unlinked; a subsequent save normalizes the optional reference to an empty value. No schema-version migration is introduced.
- The existing generic decision form, list, detail and delete operations route through the Decisions service. The detail view exposes explicit transition actions.
- Project deletion continues through the existing store's optional-reference cleanup and audit event path, so linked decisions are unlinked rather than silently deleted.
- The existing status vocabulary, storage key, schema version, backup/import envelope and persistence adapter remain unchanged.

This is an application-level workflow boundary, not multi-user approvals, identity-backed signatures, or an immutable compliance ledger. The audit trail remains local to the existing browser store. Automated browser/iPhone E2E and physical-device Safari verification are separate outstanding checks.


## Knowledge & Research bounded context — Stage 6 (2026-12-16)

The existing `notes` collection is now accessed through `web/js/application/knowledge.js`; no new persisted collection or schema version was introduced.

- `K.knowledge` provides list, find, save, remove, filter by kind/tag/project/course, text search, and source-quality checks.
- The Knowledge and INT specialist views, generic note CRUD, project/course linked-note sections, and global-search note indexing use the Knowledge service rather than reading `store.state.notes` directly.
- The service only exposes the existing public `notes` collection. Existing HUM private collections remain excluded from global search by the existing privacy filter.
- Existing note fields, IDs, timestamps, storage key, schema version, backup/import envelope, and audit behavior are unchanged.
- The service is a local knowledge-record boundary; it does not fetch or verify external sources and does not synchronize with Notion.


## Mailbox & Handoffs bounded context — Stage 7 (2026-12-16)

Mailbox is a local-first, privacy-protected message and handoff register. It is one record per message in the new optional `mailbox` collection; it is not connected to Gmail, Outlook, Notion or agent APIs.

- `web/js/application/mailbox.js` provides list, find, save, remove, thread grouping, duplicate-ID conflict detection and guarded status transitions.
- Duplicate external IDs are detected within the same channel. Records remain separate; the system never auto-merges or renumbers them.
- Privacy defaults to `Personal`; the entire mailbox collection is excluded from global search by schema privacy classification.
- The EMS OS workspace provides a first-class mailbox section with duplicate conflict count and explicit mailbox/add-message links. Message detail exposes workflow actions.
- Existing stores and backups load without mailbox records as an empty collection. Existing schema version and storage key remain unchanged because the addition is optional and additive; full backup export includes the new collection going forward.
- The local audit log records creation, edits, removal and status changes through the existing store.
- No external mail ingestion, live agent report import, or cloud synchronization is implemented.


## Persistence failure safeguards — integrated from PR #1 (2026-12-16)

The isolated persistence-failure fix from [PR #1](https://github.com/akahled368/ems-command-center/pull/1) is being carried into the Phase 1–10 integration branch. The storage adapter now treats failed serialization or browser-storage writes as failed operations: it does not replace in-memory state or notify listeners, and it preserves the previous undo snapshot when import/restore writes fail. Undo and reset failures are surfaced instead of being silently treated as success. File-read and storage-unavailable errors have Arabic/English messages.

This change does not make browser localStorage transactional across multiple keys. If rollback itself fails, the operation reports failure and preserves the best available state; it is not an immutable or multi-device recovery system. The combined Phase 2 integration branch passed the exact-head CI run recorded below; the original PR #1 remains a separate superseded patch and is not merged.


## Current integrated state — 2026-12-17

The historical Phase 0/1 evidence and roadmap sections above are retained as dated design history, not as a description of the current implementation. The integrated application is now the Phase 2 local-first modular monolith on `feature/command-center-phase-2` (validated source head `904f08ee74c3b78a7cbef19dbb80848fdaec405f`).

- **Runtime:** dependency-free HTML/CSS/JS PWA; browser-local persistence; no cloud backend, Notion sync, cross-device sync, authentication, or encryption claim. `main` remains untouched.
- **Service worker:** shell cache identifier is `ems-shell-v15`.
- **Import Review:** `web/js/ui/archive-review.js` provides the synthetic-only in-app archive queue; `web/js/ui/package-review.js` provides the read-only package review route `#/review`. Package review validates a selected `ems-history-package` v1 package locally and does not import into the live store. Neither is permission to ingest historical owner data.
- **Persistence:** failed writes do not report success or silently replace saved state; failed undo/rollback paths resynchronize the best-known in-memory state and surface a localized failure notice. This is not transactional multi-key storage or a multi-device recovery system.
- **System identity:** HUM remains the single canonical human-development/private domain; detailed health tracking is not implemented. No HUMAN/HEALTH split is introduced by this architecture.
- **Validation at source head:** GitHub Actions run [50012828844](https://github.com/akahled368/ems-command-center/actions/runs/50012828844) passed 127 Node tests, 59 Handoff Guard checks, 45 historical-ingestion tests, 16 Archive Store foundation tests and 152/152 browser E2E checks across iPhone 13 and desktop Chromium profiles. The E2E profiles are emulation, not physical iPhone Safari or installed-PWA tests.
- **Still unverified:** physical-device Safari/PWA behavior; the exact original historical v2 package CLI dry-run; protected Vercel Preview deployment. No package import, Production deploy or `main` merge has occurred.

The benchmark observation for this same source head is recorded in `docs/PERFORMANCE_BASELINE.md`.
