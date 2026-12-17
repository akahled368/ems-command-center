# Historical Data Import Safety

## Current guarantee

The readiness tool is a **read-only dry-run validator**. It has no import/apply command, does not load `web/js/core/store.js`, does not access browser storage, does not contact external services, and prints a redacted report to stdout. It does not modify the package or the app. Reports include a SHA-256 digest of the canonical redacted report; this is unsigned, does not hash the package contents, and is not an identity proof or import authorization.

## Threat and failure boundaries

- Treat package names, source text, Markdown, JSON, CSV cells, URIs, identifiers and relationships as untrusted data.
- Resolve only manifest-declared package-relative paths. Reject absolute paths, traversal, symlinks and paths escaping the package root. Never follow URLs or execute content.
- Parse formats as data. Never render imported Markdown as HTML, evaluate scripts, dynamically import files, or pass source text to a shell.
- Continue after per-line/file parse failures and report row numbers/codes. A malformed manifest is package-fatal. Never silently skip unsupported files or malformed records.
- Hash artifacts while reading; do not rewrite, normalize, move or delete source bytes. Preserve unknown JSON properties and original source manifests.
- Keep report output redacted: no content, titles, source IDs, file paths or secret values. Sensitive findings report only row/artifact position and issue code.
- Credential-pattern checks are heuristic. They do not certify absence of secrets or sensitive personal information. Review the package privately before sharing a report.
- No historical package is included in source control. The committed fixture is explicitly synthetic and contains no real EMS record.

## Privacy

All processing is local. No API keys, cloud services, paid services, upload, telemetry, sync or external API calls are used. HUM, `restricted`, `personal`, and unknown-classification material must not be copied to general search, dashboards, logs, screenshots or public exports. The dry-run does not export record content. Restriction labels are not access control; the package and report still require handling in a private environment.

The existing app's `private` schema flags filter some UI/search/export paths, while full backups contain HUM records. This prototype does not broaden or alter those app behaviors. Any future crosswalk/import must have an explicit owner-reviewed privacy policy and export allowlist before implementation.

## No-write and reversibility controls

1. Prototype API accepts a package directory and returns an in-memory report; CLI prints only. There is no destination database, apply flag, import transaction or app-store adapter.
2. Run against a copied package directory when operating on owner-delivered inventory. Keep the original read-only and retain its independent checksum.
3. Synthetic tests snapshot fixture bytes before and after validation and assert they are unchanged.
4. Future importer work must be a separate authorized change. It must use a staging store isolated from live app data, produce an exact preview, preserve a backup, require explicit owner confirmation and support rollback. No such importer is delivered here.

## Operational checklist for the future package

- Verify owner, package ID/version, completeness, custody and original checksum.
- Confirm no secrets/credentials are included; do not rely solely on automated scanning.
- Resolve all `restricted`, `hum-private`, and `unknown` classifications.
- Review every unknown system code and proposed crosswalk; do not infer module equivalence.
- Review every duplicate/conflict candidate and every relationship with missing evidence.
- Save the redacted dry-run report in the approved private location only.
- Stop if the package is incomplete, report is not understood, source data changed, or owner approval is absent.
