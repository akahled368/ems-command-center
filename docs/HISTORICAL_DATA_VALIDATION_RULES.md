# Historical Data Validation Rules

These are rules for the isolated v1 dry-run package, not the live Command Center schema. The validator never writes or imports records.

## Package and file rules

| Rule | Severity/outcome |
|---|---|
| `manifest.json` must be a UTF-8 JSON object with `format: ems-history-package`, `version: 1`, package ID, timestamp, record/source manifest paths, exact classification catalog and artifact declarations | Package-fatal if missing/unreadable/unsupported |
| All declared paths must be relative, remain inside the package root after resolution, contain no `..`, and resolve to regular non-symlink files | Package-fatal for manifest/records/sources; artifact issue for a declared artifact |
| `records.jsonl` must contain one JSON object per non-empty line | Invalid line is rejected and reported by line number; subsequent lines continue |
| `sources.json` must contain a `sources` array with unique non-empty `source_id` values | Invalid source rows are reported; record provenance referencing them is invalid |
| Artifact SHA-256 must match when declared | Mismatch is a blocking artifact finding; never rewrite or repair the file |
| Source-manifest artifact IDs must resolve to declared artifacts owned by that source | Broken and cross-source references are errors |
| `.json` must parse as JSON; `.csv` must parse as consistent CSV with a non-empty unique header; `.md`, `.markdown`, `.txt` must decode as UTF-8 | Parse failure is reported; file bytes remain untouched |
| Unknown extensions/formats are inventoried as opaque/unsupported; no extractor is guessed | Warning/review required; not silently dropped |
| Unlisted files and symlinks under the package root are reported | Review required; never read/follow a symlink |

## Record field rules

Required: `record_id`, `record_type`, `title`, `system_code`, `subsystem`, `topic`, `category`, `temporal_status`, `decision_status`, `source_date`, `source_refs`, `confidence`, `verification_status`, `privacy_class`, `duplicate_status`, and `relationships`. Empty/null values are permitted only where the field's semantics allow; missing required classification/provenance is not silently defaulted.

- IDs are non-empty strings, bounded to 128 characters for package record IDs, and contain no control/whitespace characters. Duplicate IDs with identical content are duplicate candidates; same ID with differing payload/date/status is a conflict. Neither is merged.
- `record_type` is a recognized declared kind or the record is unclassified for human mapping. Unknown types are preserved in diagnostics as a finding; they are not coerced into an app record.
- `temporal_status`: `historical`, `current`, or `unknown`.
- `decision_status`: `approved`, `superseded`, `proposed`, `draft`, `unverified`, `conflicting`, `not-applicable`, or `unknown`.
- `confidence`: `high`, `medium`, `low`, or `unknown`.
- `verification_status`: `verified`, `owner-reported`, `assumption`, `proposal`, `draft`, `unverified`, `conflicting`, or `unknown`.
- `privacy_class`: `public`, `personal`, `restricted`, `hum-private`, or `unknown`. `unknown` is not treated as public and requires restricted review before any future import/export.
- `duplicate_status`: `unchecked`, `candidate`, `reviewed-not-duplicate`, or `confirmed-duplicate`. A source assertion of `confirmed-duplicate` does not authorize deletion.
- `source_date` must be a valid ISO calendar date or explicit null/unknown. Dates on each source remain separate; disagreement is a conflict finding, not a rewrite.
- `source_refs` must contain at least one known source ID for an import-ready record. Missing or unknown references are missing-provenance findings.
- `system_code` is recognized only by exact membership in the manifest's historical classification catalog. No fuzzy alias to current app modules is allowed.
- Text/key fields that resemble credentials (password/token/API-key/private-key field names or known private-key/token patterns) produce a redacted sensitive-content finding. This is heuristic, not a complete PII/HUM classifier.
- Any record whose privacy class is not exactly `public` receives a redacted `privacy-review-required` finding and is counted as unclassified pending owner review. The report never includes the privacy label, title, content, source ID, or path.

## Relationship rules

- Relationships must be explicit objects with `target_record_id` and `relation_type`; optional evidence references must resolve to declared source IDs.
- A missing target is a blocking broken-reference finding. A relation with no evidence is retained as a proposed relation and requires owner review.
- Do not infer relationships from text, similarity, matching dates, hierarchy labels or file order.
- Self-links, duplicate edge declarations, unknown relation types and relationship cycles are reported for review; the tool never repairs them. Cycle detection uses strongly connected components, so only edges that lie on a real cycle are flagged (A->B, B->C, C->B flags B->C and C->B, not A->B).

## Duplicate and conflict rules

- Exact file duplicates: identical SHA-256 across declared artifacts.
- Exact record candidates: equal normalized record-type/title/content signature, regardless of record ID.
- Similar candidates: normalized titles with strong token overlap or high sequence similarity; only a human can classify the pair.
- Repeated record IDs with differing content, source date, temporal status or decision status are conflict candidates. Repeated source identifiers (same source type and original identifier) with the same title/date are duplicate candidates; differing title/date are conflicts.
- Source date (owner decision, 2026-12-16): a source that is identifiable (valid `source_type`, non-empty `original_identifier` and `original_title`) but has a null or absent `source_date` is NOT rejected. The null is preserved, never filled in; the source gets `source-date-unknown` (warning) and each record citing it gets the same warning. A source whose identity is missing or blank stays `missing-provenance` (error, record rejected); an unknown source reference stays `unknown-source-reference` (error); a malformed non-null date stays an error for the citing record.
- Repeated `record_id`: byte-for-byte identical records are a duplicate candidate (`duplicate-record-id` + `exact-record-candidate`); any difference is a conflict (`same-id-content-conflict`). Neither is rejected, merged or dropped, and a relationship pointing at a repeated ID is marked `ambiguous-relationship-target` and not resolved to the first row.
- Repeated `source_id` in the source manifest: no row is chosen. Every record, relationship evidence entry and artifact that references it is marked `ambiguous-source-reference` (records become `rejected` until the owner fixes the package).
- Duplicate/conflict results are flags, not destructive outcomes. Every incoming row remains represented in the report. No automatic merge, overwrite or deletion occurs.

## Report outcomes

The report uses record row numbers and issue codes, not titles/body/source IDs/paths. A row can have multiple flags. `accepted_for_review` means the row passes structural/provenance checks; it is not approval or application import. `rejected` means a blocking format/required-field/reference error. `duplicate_candidate`, `conflicting`, and `unclassified` remain separate review counts and may overlap with accepted-for-review rows. Package-fatal failure prevents any record report beyond safe aggregate diagnostics.

## Resource limits and safe failure

records file 64 MiB, one line 2 MiB, 20,000 record lines, 50,000 sources, 10,000 artifacts, 50,000 package files, 200 relationships per record (200,000 total), JSON depth 32 / 100,000 nodes per record, 250,000 title-similarity comparisons, 100,000 report issues (then `issues_truncated`). Exceeding a package-level limit stops the run with a coded fatal error (for example `too-many-records`); per-record limits reject only that record. Invalid UTF-8, deep or huge JSON, NUL bytes, invalid paths, `ValueError`, `RecursionError` and any unexpected exception end as a short coded message: no traceback, path or record content is printed. The tool has no write, apply or import path; every report states `dry_run_only: true` and `live_store_modified: false`.

## Sensitive-data limits

Explicit privacy labels and obvious credential patterns can be validated; arbitrary health, identity, financial or personal details cannot be reliably classified by a simple local heuristic. Unknown privacy is treated conservatively. Human review remains mandatory, especially for HUM. The CLI report must not include source content or detected secret values.
