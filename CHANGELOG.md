# Changelog

## Unreleased - fix/persistence-failure-handling
- Fix: a failed localStorage write was reported as success (memory updated, listeners notified). Now every write path (task/record save, delete, focus, habit, quiz, import, restore, undo, remove demo) returns `storage-write`, leaves memory and stored data unchanged, and shows a clear message.
- Import/restore refuse if the undo copy cannot be written; a failed main write puts the previous undo copy back; undo validates the copy and is retryable.
- 14 new regression tests (`tests/persistence.test.js`) with storage that throws (quota exceeded); 50 Node tests total.

## Unreleased - feature/command-center-phase-2
- Generic record layer: create/edit/delete with validation, required links, cascade rules, audit trail.
- ACA, BUS, FIN, HUM, Knowledge/INT workspaces; OS conflict checks; quiz; GPA scenario calculator.
- Full backup, restore with preview, undo, link-integrity check; backup schema 2 (schema 1 still loads).
- 36 Node tests, 110-check browser test at iPhone size.

## Unreleased - feature/command-center-phase-1
- Phase 1 PWA: cockpit, system directory, tasks/projects/decisions, search, import/export, Arabic/English, RTL.
- Domain rules (status transitions, evidence, focus limits), on-device store with audit trail.
- Node tests (18) and architecture documentation.
- Based on feature/import-handoff-guard-v0.1.1 (Handoff Guard v0.1.1 imported unchanged; 59 tests).
