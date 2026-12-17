# EMS Command Center: Scalable Architecture Assessment

**Status:** design proposal only; no application, schema, or user data changes are included.
**Baseline:** `feature/command-center-phase-2` (`4bab354`). Persistence-fix PR #1 is separate and is not included here.
**Decision gate:** owner review and approval are required before implementation, migration, or a storage-engine change.

## Executive summary

The current app is a well-separated, dependency-free PWA for a small, single-owner dataset: pure domain rules and calculations, a schema-driven record form/list layer, a central store, and DOM-based views. It already has useful foundations—stable record IDs, typed fields, explicit references, audit events, data-integrity checks, localized labels, offline assets, and tests.

Its limiting assumption is that the entire database fits in a few JavaScript arrays and one synchronous JSON value. A write clones and serializes the whole state; reads, searches, calculations, and list rendering scan arrays; the UI has no pagination. That is a reasonable starting point, not a credible design for 100,000 records or a million-record future.

**Proposed direction:** keep the local-first, Arabic/English, dependency-free product model, but evolve behind an asynchronous repository boundary. Use IndexedDB as the future authoritative store, with typed entity stores and explicit indexes. Represent unlimited organizational depth as data (stable-ID tree nodes), keep domain entities typed and normalized, and connect them through explicit references/relationship edges rather than copying records into each module. Query and render bounded pages; keep search indexes and aggregates derived/rebuildable. Import legacy backups through versioned, staged migrations. Preserve private-data boundaries as explicit metadata and filtering policy, while being clear that local UI flags are not authentication or access control.

**Evidence status:** this assessment is based on source inspection. No synthetic performance benchmark was run; all scale judgments and thresholds below are estimates or proposed targets, not measured results.

## 1. Current architecture map

| Layer | Current responsibility | Evidence |
|---|---|---|
| Static PWA shell | Arabic/RTL initial document, mobile viewport, restrictive same-origin CSP, ordered script loading | `web/index.html:2-30` |
| Domain model | Task rules, ID creation, focus rules, cockpit selectors, Arabic text normalization and search | `web/js/core/model.js:25-30,78-137` |
| Collection schema | Fixed collection registry, field types/options, validation, references and HUM privacy flags | `web/js/core/schema.js:30-111,123-157` |
| Persistence/store | One `localStorage` state key plus one previous snapshot; load, writes, integrity, audit, import, restore, undo and exports | `web/js/core/store.js:6-10,24-100,102-302` |
| Pure calculations | ACA, BUS, FIN, HUM and OS calculations over arrays | `web/js/core/calc.js:11-160` |
| Shared UI helpers | Storage selection/fallback, mutable store facade, DOM construction, bilingual strings, download helper | `web/js/ui/kit.js:1-16,28-87` |
| Generic record UI | Schema-driven forms, links, lists and detail pages | `web/js/ui/records.js:30-145` |
| Module views | Specialist dashboards, project/course cross-links and module-specific calculations | `web/js/ui/modules.js:17-259` |
| App shell/router | Search document construction, route handling, full render replacement, import/restore screens and cross-tab reload | `web/js/ui/app.js:25-76,215-248,286-365` |
| Offline shell | Pre-caches a fixed file list under a versioned cache name | `web/sw.js:3-7` |

The source is loaded as ordered classic scripts rather than packages or dynamically discovered modules. Business logic is mostly separated from the DOM, but the UI modules reach directly into `store.state`; the store is therefore both persistence mechanism and in-memory query API.

## 2. Current data model and bottlenecks

### Data shape and extensibility

- The persisted state is `{schema, audit, tasks, ...collections}`. `COLLS` is derived from the fixed `schema.js` registry (`store.js:10-15`); each collection is an array.
- Non-task records share `id`, `type`, `label`, `source`, `createdAt`, and `updatedAt`, then receive fields from a fixed schema. Tasks use a separate constructor (`schema.js:123-141`, `model.js:36-58`).
- Hierarchy is not a first-class model. Systems are enumerated values on records; projects are a shared collection; selected entities have explicit fields such as `courseId`, `projectId`, `partyId`, and `dealId` (`schema.js:30-109`). There is no generic parent/child container or relation graph.
- Adding a new record kind requires a code entry in `schema.js`; specialized views and calculations may also require `modules.js` changes. New *branches* such as “Agriculture → Mango → Farms” should not require new code.
- There is no shared `Owner`/actor entity or `ownerId`; the current `system` field identifies the responsible EMS system, not a person or authorization boundary.
- IDs persist across exports/imports, but `model.js:25-30` truncates a UUID to eight characters (or uses `Math.random`) and does not enforce uniqueness at creation. A target design should use collision-resistant full IDs and a unique key constraint.

### Persistence, reads and mutation cost

- `kit.js:6-16` probes `localStorage`, then falls back to in-memory storage if unavailable. `store.js:6-8,106-140` loads and writes the entire state under one key; every successful mutation clones the state, serializes it, and replaces that key (`store.js:18,119-140`).
- This makes one-record mutation cost proportional to total stored bytes/records, not the changed record. JSON parsing at startup and serialization on the main thread are synchronous. Browser quota and persistence/eviction behavior vary; a single large value makes the entire database share that limit.
- `find()` and `exists()` scan a collection (`store.js:135-136`). Many module views independently filter arrays. `integrity()` traverses all collections and relationship fields (`store.js:24-37`).
- `state` exposes mutable arrays and objects (`store.js:146-154`); this is convenient but couples all callers to the storage representation and makes an asynchronous backend difficult to introduce safely.
- Whole-state replacement has last-writer-wins behavior across tabs. The `storage` listener reloads the snapshot (`app.js:360-363`), but two tabs can still read the same old value and overwrite each other’s intervening changes.
- The `PREV` key is another full snapshot (`store.js:7,119-121,266-276`). It doubles storage for an undoable import/restore and is not a transaction spanning the current and previous keys.

### Search, calculations and rendering

- Search is an in-memory substring search, not an index. `searchDocs()` rebuilds documents from all visible records; every input event invokes it and `model.search()` normalizes and scans all titles/text, sorts all matches, then renders at most 50 (`app.js:215-248`, `model.js:119-137`). The result cap does not cap scan or sort work. Search covers only selected text fields, not every schema field.
- HUM’s `private`/`hidden` schema flags exclude those records from global search and some views. The filter is application behavior, not a storage or authorization boundary.
- `courseSummaries()` scans assessments, sessions and questions for each course (`calc.js:31-49`); budget status scans transactions for each budget (`calc.js:115-123`); habit stats scan logs per habit (`calc.js:130-141`); duplicate-task checks compare every open-task pair (`calc.js:148-156`). These are acceptable at small volumes, but several are multiplicative or quadratic.
- Collection list routes copy/reverse and render every record (`records.js:139-145`). `recList()` creates a DOM row per provided record (`records.js:34-37`). Dashboard blocks often cap the visible preview at five, but the full-list route has no pagination (`records.js:39-45,139-145`).
- Every route render replaces the app root (`app.js:306-352`). This is simple and safe for a small DOM, but full-list views, global navigation, and expensive calculations all compete on the main thread. There is no lazy record loading or virtualized list.

### Import/export, migration and integrity

- Import uses `File.text()`, `JSON.parse()`, and full in-memory coercion before preview (`app.js:25-41`, `store.js:40-63`). Restore and merge plans are also held as complete objects (`store.js:75-100`). Exports use `JSON.stringify()` for the complete backup or Guard task array (`store.js:286-300`), then a `Blob` download (`kit.js:82-87`).
- Current format is `/2`; `/1` is accepted (`store.js:8-9`). Loading accepts current/old schema and fills missing collections, while import coercion maps records. There is no ordered, version-by-version migration registry/checkpoint (`store.js:106-117`).
- `integrity()` checks known references but not duplicate IDs, every domain validation rule, or a general graph of typed relationships (`store.js:24-37`). `planRestore()` relies on link integrity (`store.js:91-100`).
- Full backups include all collections, including HUM; Guard export explicitly excludes mock tasks and only exports tasks (`store.js:286-300`; `schema.js:93-103`). This is useful portability but means backup files themselves contain private records.

## 3. Proposed domain and relationship model

Separate **where a record belongs** from **what the record is** and **how it relates to other records**.

### Organizational tree

Use stable-ID `Workspace` roots for major EMS systems and a generic `Container` (or `Node`) table for arbitrarily deep organizational branches:

```text
Workspace: BUS
  Container: Agriculture
    Container: Mango
      Container: Farms
        Container: Production
          Container: Harvest
```

Suggested container fields: `id`, `workspaceId`, `parentId`, `kind`, bilingual/display name, `sortKey`, timestamps, status/archive metadata. A domain record has a nullable `containerId`; the record remains in its typed entity store. Use an adjacency list (`parentId`) as canonical data, validate parent existence/workspace equality and prevent cycles. Traverse ancestors iteratively. Do not store a canonical path string; breadcrumbs/path projections can be derived and rebuilt. Add a closure table or materialized path only if measured hierarchy queries justify the write/storage cost.

This makes new branches data entry, not new schemas. A `kind` can label “department”, “category”, “farm”, “course topic”, etc. It should not create a new database type for each owner-defined branch.

### Typed entities and shared records

Keep stable, typed entities for records with distinct validation or calculations. Common envelope fields should be consistent:

| Entity | Purpose / examples |
|---|---|
| `Workspace`, `Container` | Root system and nested organizational structure |
| `Owner` / `Actor` | Future attribution and ownership metadata; not an account, authentication mechanism or permission grant |
| `Project`, `Task`, `Decision` | Shared OS records, referenced by modules rather than copied |
| `Course`, `Assessment`, `StudySession`, `Question`, `Material` | ACA-specific records |
| `Party`, `Deal`, `Activity`, `InventoryItem` | BUS-specific records |
| `Transaction`, `Budget` | FIN-specific records |
| `Habit`, `HabitLog`, `Goal`, `Skill` | HUM-specific, privacy-classified records |
| `KnowledgeItem` / `Source` | Knowledge and research content with typed source links |
| `FileAsset` | Metadata/reference only at first; current app does not store files |
| `AuditEvent` | Shared, append-oriented history with actor/time/target and change summary |

Common envelope: `id`, `type`, `workspaceId`, optional `containerId`, `title`/display label where applicable, `createdAt`, `updatedAt`, `revision`, `privacyClass`, `ownerRef` (future metadata only), and source/provenance. Do not make every domain field an unvalidated key/value bag.

Keep frequently queried, well-known links typed where that improves validation and queryability (for example `Assessment.courseId`, `Transaction.projectId`). Add a normalized `Relation` edge for extensible cross-module links:

```text
Relation(id, fromType, fromId, relationType, toType, toId, metadata?)
```

Examples: `supports`, `derived-from`, `uses-resource`, `related-to`, `responsible-for`. One entity is stored once; other modules query/reference its ID. Declare allowed relation types, cardinality, deletion policy and privacy propagation in a registry. Prevent duplicate edges and validate endpoints. Avoid duplicating project/task/customer/course data into dashboards or parent records; use query projections instead.

ACA illustration: a Course contains or links to Lectures/Materials; Topics/Concepts form a nested container tree or explicit concept graph; Assessments and Study Plans refer to the course/topic and shared Tasks. BUS illustration: a Mango container owns Farms; Harvest activities refer to a Farm, crop/season and shared Project/Party/Deal records. These are examples of data, not hard-coded new entity types for every level.

## 4. Repository, service and module boundaries

Introduce an asynchronous application-facing repository contract before changing the backend. IndexedDB operations are asynchronous; preserving a synchronous `store.state` API would force the future implementation back into full loads or introduce misleading sync behavior.

Illustrative contract (not an implementation commitment):

```text
open() -> Promise<capabilities>
get(type, id) -> Promise<Record|null>
query(type, {workspaceId, containerId, filters, order, cursor, limit}) -> Promise<Page>
related(type, id, relationType, {cursor, limit}) -> Promise<Page>
put(type, record, {expectedRevision?}) -> Promise<Record>
remove(type, id, policy) -> Promise<Result>
transact(operations) -> Promise<Result>
subscribe(changeSet => ...)
exportSnapshot(options) / stageImport(source) / activateImport(stageId)
```

Design layers:

1. **Domain:** pure constructors, validation, calculations, relation rules and migration functions; no DOM or storage API.
2. **Repositories:** interfaces plus a temporary localStorage adapter and a future IndexedDB adapter. The localStorage adapter may remain as a compatibility/import adapter; it should not define the domain model.
3. **Application services:** focused services (`tasks`, `projects`, `aca`, `bus`, `fin`, `hum`, `knowledge`, `search`, `backup`) coordinate repositories, audit and multi-record transactions.
4. **Module registry:** declarative metadata for navigation, field schemas, indexes, privacy class, migrations, relation types and service/view entry points. Simple new categories/containers remain data. Specialized calculations remain module code.
5. **UI:** asks services for bounded pages/projections and consumes changes; no direct access to database arrays.

Preserve pure calculations, text-node DOM construction and localization. Keep modules independently testable and separately maintainable; do not build a runtime plugin/eval system. A static registry and ordinary local JS modules fit the current no-dependency CSP and PWA approach.

## 5. Storage strategy

| Concern | Current localStorage snapshot | Proposed IndexedDB |
|---|---|---|
| API / responsiveness | Synchronous; parsing, cloning and writes block the main thread | Asynchronous requests and cursors; suitable for bounded queries |
| Data model | One JSON document, arrays by collection | Object stores by entity type; key paths and compound indexes |
| Atomicity | A single key replacement is atomic, but the full multi-key operation (data + undo) is not | Transactions can atomically update a bounded set of stores/records |
| Query | In-memory scans after loading everything | Indexed queries and cursor/keyset paging without loading all entities |
| Capacity/durability | Browser quota varies; full snapshot can hit a per-origin limit quickly | Usually better suited to structured local datasets, but quota, eviction and private-browsing behavior remain browser-managed |
| Complexity | Minimal and dependency-free | More lifecycle, async, version-change, transaction and recovery complexity |
| Suitability | Small present-day dataset, compatibility and export staging | Recommended target for growth beyond a measured small-data envelope |

IndexedDB is a better fit for the stated hierarchy and volume goals, not a guarantee of unlimited or permanent storage. Continue to request persistent storage where supported, explain that it is not a backup, keep exports user-controlled, and test Safari/iOS behavior. Avoid external databases/backend sync until separately approved.

Use object stores keyed by full stable ID. Initial indexes should answer demonstrated query shapes: `(workspaceId, containerId, sortKey, id)`, `(workspaceId, updatedAt, id)`, common typed foreign keys, and relation `(fromType, fromId, relationType)` / `(toType, toId, relationType)`. Index only fields actually queried; every extra index increases storage and write work. Keep text indexes derived and rebuildable.

## 6. Search and large-list strategy

- Normalize Arabic/English search text consistently at write/index time and query time. Preserve original display text; index normalized tokens separately. Extend current Arabic normalization with explicit tests for diacritics, alef variants, ta marbuta, ya/alef maqsura and mixed Arabic/Latin/numerals.
- Start with indexed prefix/filter queries plus an in-memory bounded result set. At larger sizes, maintain a local inverted token index in IndexedDB (token → entity type/ID/field/position). This is derived data, rebuildable from source records, and must honor privacy classification. IndexedDB has no built-in full-text search.
- Debounce keystrokes, cancel stale queries, search only fields permitted by the module’s search policy, and return a bounded ranked page. A Web Worker is a later option for CPU-heavy ranking/tokenization; it is not needed for small data.
- Use keyset/cursor pagination ordered by `(sortKey, id)` or `(createdAt, id)`, not unbounded arrays or unstable offsets. Fetch an initial page of roughly 30–50 rows, then load more on explicit “load more”/scroll. Preserve deterministic ordering in Arabic and English.
- Prefer pagination and lazy collection queries before virtualization. Virtualize only measured large visible lists; keep keyboard navigation, focus, screen-reader semantics, RTL reading order and touch targets intact.
- Keep calculation functions pure, but feed them scoped query results. For recurring aggregates (monthly FIN totals, budget spend), use indexed queries or rebuildable aggregate projections only after profiling. Avoid eagerly recomputing whole-dataset dashboards on every keypress or route render.
- Keep backup generation/import bounded. Legacy JSON remains accepted, but future large exports should use a versioned manifest plus per-collection chunks, with feature-detected streaming and a Blob fallback under a tested size ceiling. Stage import records in batches, validate relationships across the staged dataset, show counts/errors, then activate atomically. Never silently truncate or “best effort” partially import.

## 7. Scale assessment (estimates, not measurements)

No benchmark results are available from this assessment. Current code has no performance thresholds in its tests; the existing Node and browser suites test behavior, not large-dataset latency. Dataset byte size depends heavily on notes, audit history and text lengths, so record counts alone do not predict quota.

| Dataset | Current phase-2 projection | Design posture |
|---:|---|---|
| 1,000 records | Likely within the intended small-data use, but each mutation still clones/stringifies the full snapshot and search/list operations still scan/render. No measured latency or byte size. | Keep current UX; add deterministic benchmark and query/page interfaces before growth creates an emergency migration. |
| 10,000 records | Increasing risk of synchronous write/startup pauses, repeated full-text scans and expensive domain calculations; browser/device variance will matter. No measured threshold. | IndexedDB repository, keyset paging, bounded first paint, debounced search; verify real mobile browser targets. |
| 100,000 records | Single-snapshot localStorage and unbounded full-list rendering are not a credible target. Quadratic duplicate-task comparisons are especially unsuitable if applied to this many tasks. | IndexedDB as source of truth, scoped queries, text index, lazy modules, worker for measured CPU hotspots; chunked backup/import and explicit storage headroom. |
| 1,000,000 records | Theoretical only. Do not claim support on a phone: quotas, available memory, index size, startup, backup time and browser eviction must be tested. Current architecture is unsuitable. | No full-dataset in-memory materialization; partition/archival policy, bounded queries and streaming/staged backup. Set a support envelope only after device-specific feasibility and owner privacy decisions. |

These are structural projections from code paths, not observed benchmarks. They should be replaced by measurements from the benchmark plan below before choosing migration triggers or promising a scale level.

## 8. Migration, integrity and compatibility

1. **Freeze the baseline contract:** retain readers for schema `/1` and `/2` backups. Do not change the existing schema or stored values as part of this proposal.
2. **Version separately:** distinguish database engine version, record-format version and application version. Keep an ordered migration registry (`vN -> vN+1`) of deterministic, testable transformations; do not silently relabel old JSON as current.
3. **Preflight:** verify format, declared counts, unique IDs, field/type validity, relation endpoints, parent cycles, privacy metadata and required references before activation. Unknown fields/formats should be preserved where feasible or surfaced—not silently discarded.
4. **Back up and stage:** preserve the original localStorage bytes/backup; copy legacy records to a staging IndexedDB generation in bounded batches. Map existing collection names to typed stores, retain IDs/timestamps/labels/sources and convert existing `*Id` fields to validated references. Map existing system values to Workspace IDs only through an explicit reviewed mapping table.
5. **Verify:** compare per-type counts, IDs, relationship counts, audit counts and deterministic summaries/checksums. Exercise create/edit/delete/search/export against a fixture migrated from real-shaped synthetic data; never use private production data in public test fixtures.
6. **Activate atomically:** after complete validation, switch a small active-generation pointer in a short transaction. Keep the legacy snapshot and previous generation until the owner confirms a successful reopen/export. On abort/quota failure, leave the old active generation authoritative and report recovery steps.
7. **Compatibility window:** while old service-worker clients may remain open, use IndexedDB `versionchange`/blocked handling, close stale connections, and request refresh rather than mixing incompatible app/schema versions. Keep legacy backup import available after migration.

Integrity checks should be reusable services, not UI-only loops: unique primary keys; valid parent links/cycle prevention; required and optional typed links; relation type/cardinality; workspace boundary; valid field values; audit target existence or explicit tombstone; and privacy/export policy. Run targeted checks on writes and a full scan on staged imports/migrations. Surface repair plans and preserve originals before any automated repair.

## 9. Backup, recovery and privacy

- Treat a backup as a recovery artifact, not proof of durable storage. Include format/app version, creation time, entity counts and integrity summary. Consider a built-in Web Crypto digest for corruption detection; a digest is not encryption or authenticity.
- Preserve the current full-backup reader and Guard compatibility. Any new bundle/chunk format must be versioned and tested for round-trip, unknown fields, old-version import and interruption.
- Import into a staging generation; preview additions/replacements/invalid links; require confirmation for destructive restore; switch active generation only after validation. Keep the previous generation until post-restore verification. A failed stage must not modify active records.
- Offer explicit privacy-aware export choices only after owner review. Current full backup includes HUM data; warn clearly. A “shareable” export can omit private classes, but must label omissions and never silently change the existing full-backup contract.
- HUM privacy today is a view/search/export convention, not a confidentiality control. All records share the same origin storage and full backup. There is no authentication or authorization. If ownership/roles are ever introduced, add `ownerRef`/scope/classification metadata and policy checks in services/repositories, not only UI filters. Metadata alone is not enforcement.
- Do not add authentication or permissions in this roadmap. Do not claim encryption-at-rest; browser storage is accessible to the same origin/profile. Avoid custom encryption that creates a false promise. A future encrypted export can be evaluated separately with explicit key management and recovery UX.
- Audit events should remain append-oriented and bounded by an explicit retention/archival policy. Avoid embedding whole record snapshots in every event; capture changed fields/revision references. Deletion/tombstone retention must balance recovery and the right to remove sensitive HUM data.

## 10. Risks, trade-offs and rejected alternatives

| Choice | Trade-off / risk |
|---|---|
| IndexedDB | Adds async lifecycle and migration complexity; browser quotas and eviction still exist. Accepted as the best local-first structured store once measurements justify it. |
| Generic `Container` tree | Flexible organization can become ambiguous. Require names, type hints, workspace boundaries, stable ordering and validated parent links. Keep typed domain entities separate. |
| Generic `Relation` edges | Extensible links can weaken validation and query clarity. Keep important high-volume links typed; register edge types, cardinality and delete policy. |
| Derived search/aggregate indexes | Improves reads but adds rebuild, migration and consistency work. Make them disposable and verify them against source records. |
| Retain localStorage adapter | Helps compatibility and tests, but must not perpetuate whole-state reads as the UI contract. Use for old format import/small fixture tests, not as the future repository API. |
| Keep PWA and no dependency | Preserves current privacy, offline and deployment simplicity; requires more care than adopting a database framework. The data volume alone does not justify a server. |
| Rejected: arbitrary nested JSON document | Repeats full parse/write costs, complicates concurrent edits and references, and makes indexed lookup difficult. |
| Rejected: universal EAV/custom-field blob for all domain data | Appears flexible but weakens validation, indexing, calculations and migration. Use typed entities plus data-driven containers/registered extensions. |
| Rejected: one hard-coded collection per user branch | Makes every farm/category/topic a code/schema change, which conflicts with the objective. |
| Rejected: immediate backend/cloud sync | Adds cost, secrets, network/security boundaries and conflict resolution contrary to current privacy/local-first constraints. Requires separate owner approval. |

## 11. Phased roadmap (approval required at every schema/storage gate)

1. **Baseline and measure:** retain phase-2 behavior; add a deterministic synthetic benchmark harness and record device/browser baselines. Agree on support envelope and acceptable backup size with the owner.
2. **Repository boundary:** define async contracts and remove direct UI dependence on `store.state` incrementally, while the existing storage remains authoritative. No stored-format change in this phase.
3. **Hierarchy and relationship schema proposal:** finalize Workspace/Container/Relation semantics, deletion rules, ownership/privacy metadata and export policy. Review sample BUS and ACA trees with the owner before migration design is locked.
4. **IndexedDB prototype:** implement behind the repository interface in a non-production branch with generated fixtures only. Verify multi-tab/versionchange, quota failure, offline PWA update, iOS Safari and recovery behavior. Do not silently migrate owner data.
5. **Migration/backup rehearsal:** implement versioned staged migrations and bidirectional backup compatibility only after schema approval. Rehearse on synthetic and owner-approved copies; verify counts and recoverability.
6. **Controlled local rollout:** only after explicit approval, offer an opt-in migration with a downloadable backup, progress, rollback and old-store retention. No deployment/publication is implied by this proposal.
7. **Scale-specific optimization:** add text indexing, workers, virtualization or archival only when benchmark evidence shows the simpler indexed/paginated design misses targets.

## 12. Synthetic benchmark plan and proposed acceptance criteria

### Dataset and method

- Generate deterministic, seeded fixtures at 1k, 10k, 100k and (desktop/theoretical) 1M records. Use a documented mix of all major entity types, realistic relationship density, short labels plus varied Arabic/English note lengths, HUM records and long audit history. Record actual generated UTF-8 bytes and per-type counts in each run; do not assume one average record size.
- Keep data synthetic; no private owner data, secrets, or network access. Run both a Node harness for pure domain/store operations and browser runs for actual UI/storage behavior.
- Warm up, then collect at least 30 timed repetitions per operation; report p50/p95, failures and device/browser/version. Separate cold open from warm query and localStorage baseline from IndexedDB prototype.
- Measure: cold startup/parse, one-record save p50/p95, first-page query/render, full-text search per keystroke, representative calculations, integrity scan, import validation/staging/activation, backup creation/restore time and bytes, peak JS heap where reliably supported, long tasks and DOM node count. Note APIs/metrics unavailable on a target browser instead of inventing a value.
- Test target iPhone Safari/iOS plus a desktop Chromium baseline, offline, low-storage/quota failure, interrupted import, two tabs, Arabic RTL and English LTR. Ensure no synchronous task over 50 ms for routine input/navigation after indexing/paging; treat this as a proposed UX target.

### Proposed gates (targets, not measured results)

| Size | Proposed acceptance target |
|---:|---|
| 1k | On target iPhone, cold usable shell ≤300 ms; search p95 ≤100 ms; single-record save p95 ≤100 ms. |
| 10k | First 50-row page p95 ≤200 ms; search p95 ≤250 ms; single-record save p95 ≤200 ms; no routine main-thread task >50 ms. |
| 100k | First page p95 ≤300 ms; indexed search p95 ≤500 ms; single-record save p95 ≤250 ms; no full-dataset materialization for list/search/ordinary writes. |
| 1M | Desktop feasibility only until device evidence says otherwise: first page p95 ≤500 ms, indexed search p95 ≤1 s, single-record save p95 ≤500 ms; export/import must be staged/chunked and must not require a second full in-memory copy. No mobile support claim at this size without explicit device testing. |

For every size, correctness gates are stricter than latency: zero lost/duplicated IDs after round-trip; no dangling required links or cycles; deterministic migration counts; failed writes/imports leave the active dataset unchanged; HUM does not leak into disallowed search/export views; Arabic/RTL and English/LTR flows remain usable. Revisit numeric targets after the first real device baseline—these are owner-review proposals, not existing product guarantees.
