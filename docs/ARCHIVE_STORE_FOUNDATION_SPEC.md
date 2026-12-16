# EMS Archive Store Foundation — Architecture & UI Contract

**Date:** 2026-12-16  
**Status:** implementation contract for an isolated prototype  
**Target branch:** feature/archive-store-import-review

## 1. Product intent

Establish the durable archive foundation for EMS, not a one-time historical data import. The system must eventually hold the knowledge and work trail across EMS domains and connected agents, while keeping source provenance, relationships, privacy, review state and mailbox workflows explicit.

This milestone uses synthetic fixtures only. Full source inventory is deferred. Do not ingest actual ChatGPT, memory, HUM, Notion, Library, Claude, Grok or Copilot content in this phase.

## 2. First-class source families

The model must be extensible and include these source families:
- chatgpt_conversation: conversation container, metadata and ordered messages;
- chatgpt_memory: memory summary/item with provenance and revision history;
- mailbox_thread and mailbox_message: inbound/outbound messages, status, participants, references and attachments;
- notion_page, notion_database_record, library_file: future adapter contracts only; no inventory now;
- external_agent_artifact: future generic contract, but do not ingest historical Claude/Grok/Copilot reports during this milestone.

A source family is a connector/data contract, not a claim that a live connector is currently enabled.

## 3. Core entities

### ArchiveRecord
- id (stable internal UUID/string)
- record_type (concept, decision, task, project, research, document, conversation, memory, message, attachment, other)
- title, content_ref (avoid duplicating large/private content in indexes)
- system_codes[] (EMS ALL, OS, ACA, BUS, FIN, HUM; preserve original codes)
- domain_tags[]
- temporal_status (historical/current/unknown)
- decision_status (approved/proposed/draft/superseded/conflicting/unknown)
- confidence, verification_status
- privacy_class (public/personal/restricted/hum-private/unknown)
- created_at, updated_at, source_date (nullable; unknown date is not fabricated)
- source_refs[], relationship_refs[]
- duplicate_status, review_status

### Source
- source_id, source_type, provider, original_identifier, original_title
- source_date nullable, captured_at, checksum, version
- custody_status, availability_status, source_uri (opaque reference, not assumed downloadable)
- privacy_class, access_policy

### Conversation and Memory
Conversation has ordered message references, provider conversation ID, timestamps when available, title, export version and source reference. Messages have stable local IDs, original message IDs when available, role/speaker, timestamp, content reference, attachments and parent/reply links.
Memory items have stable IDs, text/content reference, origin/provenance, captured/updated dates, scope, privacy class, status and revision history. Never treat a memory summary as the full conversation transcript.

### Mailbox
Thread and message are separate entities. Message fields include stable local ID, original ID, sender, recipients, subject, sent/received time, direction, status, body reference, attachment refs, related record refs, reply/reference IDs and source reference. Duplicate original IDs are permitted as a conflict state; never overwrite or renumber automatically.

### Relationship
- relationship_id, from_record_id, to_record_id, relationship_type
- evidence_source_refs[], confidence, review_status
Relationships must be traceable and may remain unresolved.

### ReviewDecision
- review_id, record_id, decision (accept-for-review/reject/needs-privacy-review/duplicate/conflict/unclassified)
- reason_codes[], reviewer, reviewed_at, evidence_refs[]
- supersedes_review_id optional; append history rather than destructive edits.

## 4. Privacy and HUM requirements

HUM is included in the archive model. Privacy class and access policy are mandatory metadata for every record. HUM records default to hum-private or restricted unless explicitly classified otherwise by an authorized review. The UI must:
- show privacy status clearly;
- require explicit review before preview/export;
- hide restricted/HUM-private content from general/global search results and exports by default;
- avoid exposing content in logs, notifications, test snapshots or redacted reports;
- use synthetic HUM fixtures only in this prototype.

Do not claim these controls are production-grade security until enforced server-side and tested in the actual deployment environment.

## 5. Import Review UI

Required views:
1. Overview: totals by source family, review state, privacy state and conflict state.
2. Queue: filter by source family, EMS domain, review status, privacy class and issue code.
3. Record detail: provenance, metadata, relationship graph/list, privacy warnings and immutable source reference.
4. Decision panel: accept-for-review, reject, needs-privacy-review, mark duplicate, mark conflict, leave unresolved.
5. Mailbox view: threads/messages, direction/status, references and duplicate-ID warnings.
6. Audit trail: append-only review events with before/after metadata; never expose private body text in generic logs.

All actions in the prototype operate on isolated mock data in memory or a dedicated local fixture store. Clearly label the environment as DEMO / SYNTHETIC.

## 6. Source adapter contract

Each adapter should expose:
- source_type, provider, capabilities;
- validate(input) -> structural findings only;
- normalize(input) -> canonical draft records plus source provenance;
- preview(input) -> redacted preview;
- no apply, production-write or destructive method in this milestone.

Adapters are contracts/stubs for ChatGPT conversations, ChatGPT memory and Mailbox. Notion/Library and external agents may be represented as future adapter types without performing inventory or retrieval.

## 7. Required states

Record review: pending, accepted_for_review, rejected, needs_privacy_review, duplicate_candidate, conflicting, unclassified.

Source availability: available, metadata_only, not_connected, deferred_inventory, unverified.

Mailbox message: unread, in_progress, replied, sent, archived, blocked.

## 8. Acceptance criteria

- Schema/types and validation rules cover all entities above.
- ChatGPT conversation, memory and Mailbox adapters have synthetic contract fixtures.
- HUM privacy defaults and visibility/export guard tests pass.
- Import Review UI supports overview, queue, detail, decisions, Mailbox and audit trail on synthetic data.
- Arabic and English labels follow existing app conventions.
- Responsive behavior works at iPhone viewport and desktop viewport.
- No live data is read or written; no production schema or store is changed.
- Automated tests and CI pass; report exact results and remaining limitations.
- No merge or deployment is part of this milestone.
