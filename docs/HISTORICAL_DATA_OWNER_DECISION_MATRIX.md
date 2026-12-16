# Historical EMS Data — Owner Decision Matrix

**Package candidate:** `ems-history-handoff-2026-12-16-v2`  
**Review date:** 2026-12-16  
**Purpose:** separate mechanical corrections already supported by evidence from decisions that only the owner may approve.  
**Status:** working review matrix; no live import authorization.

## 1. Decisions already authorized and safe to implement

| ID | Item | Current disposition | Evidence / boundary |
|---|---|---|---|
| ODM-01 | Null source date | **Approved: warning, not rejection**, when source type, original identifier and title make the source traceable. | Do not fabricate dates. Missing or untraceable source identity remains a blocking provenance issue. |
| ODM-02 | Missing subsystem/topic | Fill only when the source supports a classification; otherwise use `unspecified`. | No inference from vague titles or adjacent records. |
| ODM-03 | Personal / HUM privacy | Keep privacy review mandatory; exclude HUM-private content from the general package. | Do not weaken privacy rules to raise accepted counts. |
| ODM-04 | Conflicting records | Preserve both records and flag the conflict. | No automatic merge, overwrite, deletion or winner selection. |
| ODM-05 | Unknown decision status | Keep `decision_status: unknown` when the source does not establish a decision. | Age, repetition or confident wording is not approval evidence. |
| ODM-06 | Fares Farm classification | Primary routing `EMS OS`; record BUS/NBL/INT only as supporting domains where the source supports them. | Canonical task registry identifies the farm readiness pilot as EMS OS-led. |
| ODM-07 | EMS FIN directory gap | Preserve FIN as an observed task option / approved limited task-system option, not as an eighth Directory system. | Current SYSTEMS Directory snapshot has 7 rows and omits FIN. No new system is created here. |

## 2. Owner decisions still required

| ID | Decision | Evidence currently available | Safe default until owner decides | Owner decision |
|---|---|---|---|---|
| ODM-08 | Confirm inventory completeness for the historical package | Current tranche contains 32 curated records; registry reference snapshot contains 48 observed rows. It is not a complete export of page bodies, Mailbox bodies, Library bytes or provider conversation histories. | **Pending**; do not call the package complete. | Pending |
| ODM-09 | Include private ChatGPT conversation / memory exports | No complete export supplied in this package. | Exclude until exact export and scope are supplied. | Pending |
| ODM-10 | Include Claude / Grok / Copilot histories | Only verified reports / artifacts can be included; private chat histories are not automatically accessible. | Include only supplied, attributable artifacts; label reports vs verified code. | Pending |
| ODM-11 | Resolve duplicate raisin-pilot tasks | Two distinct Notion task records are potential duplicates. | Preserve both; no merge/archive. | Pending |
| ODM-12 | Resolve duplicate Mailbox ID `MSG-20261122-001` | Inventory records 42 headings / 41 unique IDs; the same ID appears with different subjects. | Preserve both originals and the clarification; do not renumber or merge. | Pending |
| ODM-13 | Decide whether EMS FIN becomes a standalone Directory system | FIN appears in task options and a limited-scope decision, but not in the 7-row SYSTEMS Directory. | Keep as task classification only. | Pending |
| ODM-14 | Approve any current-app crosswalk for historical codes | No general equivalence between historical labels and current modules is established. | No crosswalk; retain original codes. | Pending |
| ODM-15 | Approve any real import | The current prototype is read-only and has no apply/import path. | No import; no live store writes. | Pending |
| ODM-16 | Approve a future staging-store / migration design | PR #2 is a design proposal only; the current readiness branch does not implement a staging store. | Prototype and review only. | Pending |

## 3. Record-level review policy

- `accepted_for_review` is a structural/provenance outcome only. It is not owner approval and not permission to import.
- Report these counts separately: accepted-for-review, rejected, warning, privacy-review, duplicate candidates, conflicts, unclassified records, unsupported artifacts, unresolved relationships.
- A record with `privacy_class` other than `public` remains subject to privacy review, even if structurally valid.
- Keep source text and original identifiers unchanged. Any normalized or mapped field must be additive and traceable.
- Do not place private record contents in this matrix or in redacted CI logs.

## 4. Explicit stop conditions

Stop before any live write if:
1. package identity, source custody or original checksum cannot be verified;
2. any source reference is missing, duplicated ambiguously or untraceable;
3. privacy classification is unresolved;
4. a conflict or relationship is silently resolved;
5. a historical code is mapped to a current app module without explicit owner approval;
6. the dry-run report is incomplete, non-redacted or does not state `dry_run_only: true` and `live_store_modified: false`.

**Current authorization:** continue isolated read-only validation and review artifacts only. No real import, production schema change, merge, deployment or modification of existing Command Center data is authorized by this matrix.
