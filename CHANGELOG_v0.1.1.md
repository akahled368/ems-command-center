# EMS Handoff Guard v0.1.1 — Change Log

Date: 2026-11-23

## Fixed

- Thread queue no longer suppresses a message merely because it is formatted as `Re:` or contains a reference.
- Every message not unambiguously answered by a later message remains visible in the queue for its recipient.
- A response/report can close the referenced assignment while remaining an open review item for its own recipient.
- References to duplicated IDs still do not close either ambiguous target; the new inbound message remains visible to its recipient.

## Regression coverage

- Added tests for a reply awaiting recipient review.
- Added tests for a new report containing a contextual reference.
- Added tests for a new report referencing a duplicated ID.
- Updated existing thread expectations to match recipient-review workflow.

## Verification

- `python -m unittest test_ems_tools test_ems_audit`
- 59 tests passed.
- Clean-room extraction and test run: pending packaging verification in this release process.

## Limits unchanged

- Offline, file-based operation only; no live Notion API/feed.
- Manual task/mailbox exports remain susceptible to copy errors.
- Physical iPhone and Notion restore remain untested.
