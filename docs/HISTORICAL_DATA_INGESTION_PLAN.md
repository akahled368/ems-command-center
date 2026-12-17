# Historical EMS Data Ingestion Plan

**Status:** isolated readiness work only. This plan and prototype do not import historical material, change the application schema, or write to the live Command Center store.

## Mission boundary

The final historical inventory has not been supplied. Until the owner delivers and approves it, the tool accepts only synthetic test fixtures. It does not infer EMS system mappings, promote old proposals to decisions, merge duplicates, modify app storage, or send content to a network service.

The phase-2 application remains the baseline. Its supported import is a full app backup or Handoff Guard `tasks.json` through `web/js/core/store.js`; it is not a general historical-document ingestion pipeline. `web/js/features/` does not exist. Historical intake therefore lives under `tools/historical_ingest/` and is independent of `web/js/core/store.js`, `schema.js`, and `localStorage`.

## Workflow

1. **Receive a package, read-only.** Copy the owner-supplied inventory into a new local package directory. Preserve the source package unchanged. Do not point the validator at the app's localStorage or pass a package to the app's import UI.
2. **Inventory sources.** Preserve original source IDs, titles, dates, source kinds, URIs/references, and exact file bytes. A Notion export, mailbox message, GitHub document, or Library file is provenance—not proof that the content is current or approved.
3. **Map classifications explicitly.** Use the package's exact historical system/subsystem codes. A code is recognized only if it appears in the package's declared catalog. Any mapping to a current app module requires a separately reviewed owner mapping; there are no built-in aliases for AGRI, TECH, Academy, Export, Global, Real Estate, or other historical labels.
4. **Validate and classify.** Check envelope fields, identifiers, dates, enumerations, provenance, source references, explicit relationships, artifact paths/formats/checksums, privacy markings, and duplicate/conflict candidates. Preserve unknown fields and source files. Report defects; do not repair, infer, discard, merge, or delete.
5. **Review dry-run report.** The validator reports accepted-for-review, rejected, duplicate-candidate, conflicting, unclassified, unsupported-artifact, and relationship counts. Row-level diagnostics identify input line numbers and issue codes only; they do not print titles, body text, source IDs, paths, or detected secret values. JSON and text reports include a SHA-256 digest of the canonical redacted report.
6. **Owner review and approval.** The owner reviews mappings, restricted records, conflicts, duplicates, provenance, and proposed relationships. Approval must name the exact package/version and report digest. The digest is unsigned, covers only the redacted report, and is not package-content attestation, identity proof, or approval. Dry-run status is not approval.
7. **Future import design gate.** No real import is implemented here. A later, separately approved importer must stage data, preserve originals, preview exact changes, enforce privacy policy, commit atomically or be fully reversible, and record an audit trail. It must not reuse the app's current import path without a reviewed mapping and migration plan.

## Proposed interchange package v1

Use a directory package, not an archive, for this prototype. Paths are relative to the package root; network fetches and archive extraction are out of scope.

```text
ems-history-package/
  manifest.json
  records.jsonl
  sources.json
  artifacts/
    <package-local-artifact-name>.md
    <package-local-artifact-name>.csv
    <package-local-artifact-name>.json
    ...
```

`manifest.json` declares `format: "ems-history-package"`, integer `version: 1`, a package identifier and creation timestamp, paths for `records.jsonl` and `sources.json`, an exact `classification_catalog`, and an `artifacts` array. Each artifact entry has an artifact ID, safe relative path, source ID, media type, and expected SHA-256 digest. The catalog is data supplied by the package; it does not assert equivalence with the app's current module list.

Each UTF-8 line in `records.jsonl` is one JSON object. Preserve the incoming object, including unrecognized keys. Required review fields:

```json
{
  "record_id": "source-stable-id",
  "record_type": "document",
  "title": "Original title",
  "system_code": "exact historical code or null",
  "subsystem": [],
  "topic": [],
  "category": [],
  "temporal_status": "historical|current|unknown",
  "decision_status": "approved|superseded|proposed|draft|unverified|conflicting|not-applicable|unknown",
  "source_date": "YYYY-MM-DD or null",
  "source_refs": ["source-id"],
  "confidence": "high|medium|low|unknown",
  "verification_status": "verified|owner-reported|assumption|proposal|draft|unverified|conflicting|unknown",
  "privacy_class": "public|personal|restricted|hum-private|unknown",
  "duplicate_status": "unchecked|candidate|reviewed-not-duplicate|confirmed-duplicate",
  "relationships": [],
  "content": "verbatim or extracted content; do not paraphrase during intake"
}
```

`sources.json` contains `sources`, each with `source_id`, `source_type`, `original_identifier`, `original_title`, `source_date`, optional reference URI, and artifact IDs/paths. Preserve source-specific fields in an `extensions` object or additional unrecognized keys. A relationship is an explicit object with `target_record_id`, `relation_type`, and optional evidence source references. The validator reports missing evidence/endpoints; it never creates an edge from text similarity.

JSONL supports large record streams without requiring a single records array. JSON/CSV/Markdown artifacts are retained and checked for parseability where practical. Unknown/binary formats remain untouched in the package and are reported as unsupported; no content is silently discarded. This is an interchange proposal, not a change to the Command Center's `/2` backup format.

## Historical classification principles

- Keep temporal state (`historical`, `current`, `unknown`) separate from epistemic/decision state (`approved`, `superseded`, `proposed`, `draft`, etc.).
- A record with `decision_status: proposed` remains a proposal regardless of age or text similarity. No age-based promotion exists.
- Preserve `verified`, `owner-reported`, `assumption`, `proposal`, `draft`, `unverified`, and `conflicting` as distinct values. Missing evidence is unknown, not verified.
- Conflicting dates/statuses produce review findings. They do not overwrite each other; source-specific dates remain attached to their source records.
- `system_code`, `subsystem`, topic and category are labels with provenance. Do not map them to current app module IDs without an explicit mapping row marked owner-approved.

## Readiness prototype scope

`tools/historical_ingest/dry_run.py` reads a package directory, parses the manifest, JSONL records, source manifest and declared artifacts, validates without app imports, identifies exact/similar candidates, and emits a redacted report to stdout. It has no apply/import command and performs no writes. It uses Python's standard library only.

The prototype is deliberately conservative: directory packages only; UTF-8 JSONL, JSON, CSV, Markdown and text are parsed/checked; other declared files are retained as opaque references and flagged. Similarity is candidate generation, not a truth decision. Secret-pattern checks are heuristic and cannot establish that content is safe.

Run the isolated prototype with:

```sh
python3 tools/historical_ingest/dry_run.py tests/fixtures/historical_package_synthetic
python3 tools/historical_ingest/dry_run.py tests/fixtures/historical_package_synthetic --json
python3 -m unittest discover -s tests -p 'test_historical_ingest.py' -v
```

The committed package and tests are synthetic. Current checks cover package parsing and path safety, provenance, explicit relationships, artifact checksums/formats, duplicate/conflict candidates, redacted privacy findings, malformed input, and no-write behavior. The validator does not yet extract content from opaque formats, perform comprehensive PII detection, or sign owner approvals. Its report digest is unsigned and is not a guarantee of package integrity or approval; identity-bound signing remains future design/implementation work.

## Approval gates before any real import

- Final inventory completeness is confirmed by the owner.
- The package mapping template has no unresolved system/status/privacy mappings for records proposed for import.
- Restricted/HUM content has an explicit local handling and export decision.
- Duplicate and conflict candidates are individually reviewed; no automatic merge/delete.
- Source provenance and all relationships needed for a record are verified.
- The owner approves the exact dry-run report and separately approves an importer/migration design.
- Import implementation is isolated from live data, rehearsed on synthetic/copy data, and validated for rollback before touching the app.
