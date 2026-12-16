# EMS Archive Store — Owner Decisions & Execution Scope

**Decision date:** 2026-12-16  
**Status:** owner-confirmed foundation scope; inventory deliberately deferred.

## 1. Confirmed owner decisions

| ID | Decision | Confirmed direction |
|---|---|---|
| ODS-01 | Source inventory | Defer the full inventory of Notion pages, subpages, Library files and historical sources. It is not a blocker for foundation work. |
| ODS-02 | ChatGPT conversations and memory | Design the archive to support all ChatGPT conversations and memory summaries, not only selected reports. |
| ODS-03 | HUM | Include HUM in the archive model. HUM must have explicit privacy classification, access boundaries and review controls; do not silently exclude it or expose it in general views. |
| ODS-04 | Other-agent historical reports | Do not spend this phase importing or cataloguing old Claude, Grok or Copilot reports. This phase establishes the system structure for future work. |
| ODS-05 | Mailbox | Mailbox is a first-class source and workflow area in the foundation, not an afterthought. |
| ODS-06 | Duplicate historical tasks | Defer decisions about old duplicate tasks; they are outside the foundation milestone. |
| ODS-07 | Duplicate Mailbox identifiers | Preserve source identity and support duplicate-ID conflict states in the model; do not resolve old cases during this phase. |
| ODS-08 | Historical import | No real historical data import or live-store write is authorized in this phase. |
| ODS-09 | Inventory completeness | No completeness claim until the deferred inventory phase is explicitly resumed. |

## 2. Foundation scope

Build an isolated, reviewable foundation comprising:
- canonical archive entities and relationships;
- source adapters/contracts for ChatGPT conversation exports, memory summaries and Mailbox;
- privacy and access metadata, including HUM;
- import/review states and conflict handling;
- a usable Import Review interface with synthetic fixtures only;
- tests and documentation demonstrating the model without touching production data.

## 3. Non-goals for this milestone

- No full Notion or Library inventory.
- No ingest of historical Claude/Grok/Copilot reports.
- No real conversation, memory or HUM content imported.
- No migration into the live Command Center store.
- No production schema change, merge into protected branches or deployment.

## 4. Safety invariants

- Preserve original source identifiers and content references; normalized fields are additive.
- Distinguish source, conversation, message, memory item, mailbox message, attachment, relationship and review decision.
- Privacy classification is explicit and enforced at query/render/export boundaries.
- accepted_for_review is not owner approval and never authorizes import.
- Duplicates and conflicts remain visible; no silent merge or winner selection.
- Every dry-run report states dry_run_only: true and live_store_modified: false.
- Synthetic test fixtures must be visibly marked and must never be exported as real archive data.

## 5. Completion evidence

The foundation milestone is complete only when the model, source contracts, review UI, privacy controls, synthetic tests, CI checks and implementation notes are present and verified. Inventory and real-data import remain separate future milestones.
