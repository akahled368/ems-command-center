# EMS Modular Platform Blueprint v1.0

**Status:** Owner direction translated into an implementation blueprint; implementation not yet approved beyond this isolated foundation branch.  
**Date:** 2026-12-16  
**Baseline:** `feature/archive-store-import-review` at `0fa02253272c4f16cd073fa8dc45b65d8c0023a4`

## 1. Architecture decision

Build EMS as a **local-first modular monolith with explicit module contracts and replaceable adapters**.

Do not start with microservices, a cloud backend, a mandatory framework, or a universal plugin runtime. A modular monolith gives one deployable application and one coherent data lifecycle while keeping domain modules separable. If a module later needs independent scaling, security, or release cadence, its boundary can be extracted behind the same contract.

This is an evolutionary architecture: preserve working behavior, add seams, measure, then replace internals one slice at a time.

## 2. Design goals

1. Daily-use reliability on iPhone Safari/PWA and desktop.
2. Growth in records, modules, relationships, and workflows without rewriting the whole app.
3. Local-first operation and graceful offline behavior.
4. Data portability, versioned migrations, recoverable writes, and auditable changes.
5. Privacy by default, especially HUM and any future restricted domains.
6. No provider lock-in: Notion, files, local browser storage, or a future backend are adapters, not the domain model.
7. Testable modules with clear ownership and dependencies.
8. Backward compatibility until a migration is deliberately reviewed and tested.

## 3. Layer model

Dependency direction is inward only:

1. **Presentation** — screens, navigation, forms, accessible mobile UI. May call application use cases; must not write storage directly.
2. **Application** — use cases, orchestration, validation workflow, authorization decisions, transaction boundaries. Depends on domain contracts and ports.
3. **Domain** — typed entities, value objects, invariants, domain policies. No DOM, browser storage, network, Notion SDK, or UI imports.
4. **Ports / contracts** — repository, clock, ID generation, event publishing, search, backup, and external-source interfaces.
5. **Adapters / infrastructure** — current localStorage implementation, future IndexedDB adapter, import/export adapters, Notion read-only adapter only after authorization, and optional remote adapters later.
6. **Composition root** — the one place that wires adapters to ports and starts the application.

No layer may reach around the layer below it. UI components must not access localStorage. Domain code must remain environment-independent.

## 4. Module map

Treat these as logical bounded contexts first. Do not create a separate deployment or package for every item now.

- **Platform Core:** IDs, clock, errors, permissions/policy interfaces, event contracts, migrations, diagnostics.
- **Workspace & Navigation:** system directory, workspace/container navigation, module registry metadata.
- **Tasks & Execution:** tasks, priorities, status, next action, blockers, execution logs.
- **Projects & Portfolio:** projects, milestones, project-task links.
- **Decisions & Governance:** owner decisions, approvals, provenance, decision history.
- **Knowledge & Research:** evidence, sources, notes, research records, citations.
- **Archive & Import Review:** source packages, normalization, duplicate/conflict detection, redacted previews, staged import plans.
- **Mailbox & Handoffs:** messages, thread references, duplicate-ID conflicts, assignments and acknowledgements.
- **Search & Indexing:** cross-module search through authorized query ports; restricted records excluded by policy.
- **Audit & Recovery:** append-only audit events, backups, restore plans, integrity checks.
- **Specialist Workspaces:** ACA, BUS, FIN, HUM, INT, NBL and future approved domains. Each owns its domain rules and screens, not the global store internals.

System names and historical concepts are metadata/configuration until their domain requirements justify a typed module. Do not automatically promote every historical label (Agriculture, Export, Technology, Real Estate, etc.) to a top-level module.

## 5. Module contract

Every module must declare:

- stable module ID and version;
- owned entity types and invariants;
- application use cases it exposes;
- ports it requires;
- events it may publish and consume;
- privacy classification and visibility policy;
- migrations and compatibility policy;
- tests and health/diagnostic checks.

A module must not import another module's internal implementation. Cross-module work goes through exported application contracts or explicit relation IDs. Events are internal typed domain/application events, not an unrestricted runtime plugin or arbitrary code execution system.

## 6. Data and persistence evolution

- Keep the existing persisted format readable during the first architecture steps.
- Introduce an asynchronous repository-facing API before changing the storage engine.
- Keep the current storage adapter behind that API; do not switch to IndexedDB just because it is available.
- Benchmark realistic synthetic datasets and iPhone Safari latency before deciding on IndexedDB, pagination thresholds, indexes, or remote storage.
- Version every persisted schema and provide deterministic, tested migrations.
- Back up before migrations; validate migrated data; keep rollback/recovery instructions.
- Never silently overwrite corrupt or unreadable data.
- Keep imports staged: parse -> normalize -> validate -> classify -> preview -> owner approval -> apply -> audit.
- Preserve source provenance and conflicts. Never auto-merge ambiguous records.

## 7. Privacy and security

- Default to least visibility. Unknown classification is restricted, not public.
- HUM and other restricted data must be excluded from global search, public dashboards, ordinary exports, and cross-module previews unless an explicit policy permits it.
- UI confirmation is not authentication. Do not claim that client-side hiding is a security boundary.
- No secrets or provider tokens in browser code, repository files, prompts, fixtures, or logs.
- No live Notion access, real archive imports, production writes, or multi-user permission model in this foundation milestone.
- Use synthetic fixtures for tests and demonstrations.

## 8. Growth strategy

**Stage 0 — Foundation (this branch):** architecture decision, module contracts, dependency rules, coding-agent task prompt. No runtime behavior changes.

**Stage 1 — Safe seams:** introduce a composition root and repository port around the existing store without changing the persisted format or UI behavior. Add contract tests and prove current tests remain green.

**Stage 2 — Reliability and measurement:** synthetic data benchmark, write-failure/recovery tests, integrity diagnostics, bounded query API, pagination only where measured.

**Stage 3 — Domain extraction:** move one bounded context at a time behind application use cases. Start with a low-risk area; do not rewrite all modules together.

**Stage 4 — Storage evolution:** prototype IndexedDB behind the same repository port only if benchmark evidence justifies it. Migration and rollback must be tested on synthetic copies first.

**Stage 5 — Integrations:** read-only external adapters first; explicit owner authorization for each source; conflict review; no background sync assumptions on iOS.

**Stage 6 — Scale-out:** extract services only when independent scaling, security, or release needs are demonstrated. Preserve contracts and data portability.

## 9. Definition of done for every code slice

- Scope and non-goals stated before editing.
- Existing behavior and persisted data compatibility preserved unless an approved migration says otherwise.
- Unit/contract tests added; relevant regression suite passes.
- No secrets, live personal data, or production writes.
- No unrelated formatting or mass refactor.
- PR includes changed-file summary, dependency impact, test evidence, risks, rollback, and a manual iPhone Safari test checklist.
- No merge to main or deployment without explicit owner approval.

## 10. Copilot execution prompt — Stage 1

You are the implementation agent for `akahled368/ems-command-center`. Work only on the issue that contains this prompt and create a dedicated branch from the specified base. Read this blueprint and the existing architecture, schema, model, store, UI, tests, and workflows before editing.

**Goal:** implement the smallest safe architectural seam for a future modular monolith: a composition root plus a repository port/contract around the current store.

**Required behavior:**
1. Preserve the current HTML/CSS/vanilla-JS stack and no-new-dependency rule unless a concrete blocker is demonstrated.
2. Preserve the exact existing persisted key, schema version, backup format, import behavior, audit behavior, and user-visible flows.
3. Introduce a narrow repository contract with documented methods matching actual current use cases; do not invent a broad generic CRUD framework.
4. Adapt the existing store behind that contract. Keep compatibility exports or a thin facade where needed so current callers continue to work.
5. Wire the application through one composition root. UI modules must not instantiate storage or call localStorage directly.
6. Keep domain/model logic free of DOM and persistence dependencies.
7. Add contract tests that run against the current adapter and memory adapter, plus regression tests proving persistence and import/restore behavior are unchanged.
8. Add a dependency-boundary check or test preventing domain/core modules from importing UI or concrete browser storage.
9. Update architecture docs with the real resulting dependency graph and any deviations.

**Non-goals:** IndexedDB migration, schema migration, cloud/backend, Notion API, real archive import, live user data, authentication, multi-user roles, runtime plugins, microservices, redesign, new business modules, production deployment.

**Safety:** synthetic data only. Do not touch `main`, unrelated PR branches, Vercel project settings, environment variables, secrets, or production. Do not merge or deploy. If current code structure makes the requested seam unsafe, stop and report evidence plus a smaller alternative instead of forcing a refactor.

**Workflow:** inspect -> write a short plan -> implement one coherent slice -> run all existing and new tests -> inspect diff -> open a PR targeting `feature/modular-platform-foundation`. Do not self-merge. Report exact branch, base/head SHAs, files changed, commands and raw test outcomes, compatibility proof, remaining gaps, and iPhone manual checks.