#!/usr/bin/env python3
"""Validate a historical package without writing to it or to the Command Center."""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import re
import sys
import unicodedata
from collections import defaultdict
from datetime import date, datetime
from difflib import SequenceMatcher
from pathlib import Path, PurePosixPath
from typing import Any


PACKAGE_FORMAT = "ems-history-package"
PACKAGE_VERSION = 1
MAX_MANIFEST_BYTES = 1_048_576
MAX_SOURCE_MANIFEST_BYTES = 16 * 1_048_576
MAX_RECORD_LINE_BYTES = 2 * 1_048_576
MAX_ARTIFACT_PARSE_BYTES = 16 * 1_048_576
MAX_SIMILARITY_CANDIDATES = 500
# Resource limits. Exceeding one stops the dry run with a coded fatal error; nothing is truncated silently.
MAX_RECORDS_FILE_BYTES = 64 * 1_048_576
MAX_RECORD_LINES = 20_000
MAX_SOURCES = 50_000
MAX_ARTIFACTS = 10_000
MAX_PACKAGE_FILES = 50_000
MAX_RELATIONSHIPS_PER_RECORD = 200
MAX_RELATIONSHIPS_TOTAL = 200_000
MAX_SIMILARITY_COMPARISONS = 250_000
MAX_ISSUES = 100_000
MAX_JSON_DEPTH = 32
MAX_JSON_NODES = 100_000
SUPPORTED_EXTENSIONS = {".csv", ".json", ".markdown", ".md", ".txt"}
RECORD_TYPES = {
    "concept", "task", "project", "decision", "document", "strategy",
    "research", "academic_record", "business_plan", "message", "other",
}
TEMPORAL_STATUSES = {"historical", "current", "unknown"}
DECISION_STATUSES = {
    "approved", "superseded", "proposed", "draft", "unverified",
    "conflicting", "not-applicable", "unknown",
}
CONFIDENCE_LEVELS = {"high", "medium", "low", "unknown"}
VERIFICATION_STATUSES = {
    "verified", "owner-reported", "assumption", "proposal", "draft",
    "unverified", "conflicting", "unknown",
}
PRIVACY_CLASSES = {"public", "personal", "restricted", "hum-private", "unknown"}
DUPLICATE_STATUSES = {
    "unchecked", "candidate", "reviewed-not-duplicate", "confirmed-duplicate",
}
ID_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$")
SENSITIVE_KEY_PATTERN = re.compile(
    r"^(?:password|passwd|secret|client[_-]?secret|api[_-]?key|access[_-]?token|"
    r"refresh[_-]?token|private[_-]?key)$",
    re.IGNORECASE,
)
SENSITIVE_VALUE_PATTERNS = (
    re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"),
    re.compile(r"\bgh[pousr]_[A-Za-z0-9]{20,}\b"),
    re.compile(r"\bAKIA[A-Z0-9]{16}\b"),
)


class PackageError(Exception):
    """A package-level failure that prevents a useful record-level dry run."""

    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


def _issue(report: dict[str, Any], code: str, severity: str, **where: Any) -> None:
    if len(report["issues"]) >= MAX_ISSUES:
        report["issues_truncated"] = True
        return
    issue = {"code": code, "severity": severity}
    issue.update({key: value for key, value in where.items() if value is not None})
    report["issues"].append(issue)


def _safe_path(root: Path, relative: Any) -> Path:
    if not isinstance(relative, str) or not relative or "\\" in relative or "\0" in relative or len(relative) > 1024:
        raise PackageError("unsafe-package-path")
    path = PurePosixPath(relative)
    if path.is_absolute() or any(part in {"", ".", ".."} for part in path.parts):
        raise PackageError("unsafe-package-path")

    current = root
    for part in path.parts:
        current = current / part
        if current.is_symlink():
            raise PackageError("symlink-not-allowed")
    try:
        resolved = current.resolve(strict=True)
    except (OSError, ValueError, RuntimeError) as exc:
        raise PackageError("package-file-unavailable") from exc
    if not resolved.is_relative_to(root) or not resolved.is_file():
        raise PackageError("unsafe-package-path")
    return resolved


def _read_json(path: Path, limit: int, failure_code: str) -> Any:
    try:
        if path.stat().st_size > limit:
            raise PackageError("package-file-too-large")
        with path.open("r", encoding="utf-8") as handle:
            return json.load(handle)
    except PackageError:
        raise
    except (OSError, ValueError, RecursionError) as exc:  # includes UnicodeError, JSONDecodeError
        raise PackageError(failure_code) from exc


def _valid_date(value: Any) -> bool:
    if not isinstance(value, str):
        return False
    try:
        return date.fromisoformat(value).isoformat() == value
    except ValueError:
        return False


def _valid_timestamp(value: Any) -> bool:
    if not isinstance(value, str) or not value.strip():
        return False
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return parsed.tzinfo is not None
    except ValueError:
        return False


def _normalize(value: str) -> str:
    text = unicodedata.normalize("NFKC", value).casefold()
    text = re.sub(r"[ً-ٰٟـ]", "", text)
    text = re.sub(r"[آأإ]", "ا", text).replace("ة", "ه").replace("ى", "ي")
    return " ".join(text.split())


def _walk(value: Any):
    """Yield (key, item) pairs of a JSON value without recursion; bounded by depth and node count."""
    stack: list[tuple[Any, int]] = [(value, 0)]
    nodes = 0
    while stack:
        current, depth = stack.pop()
        nodes += 1
        if nodes > MAX_JSON_NODES or depth > MAX_JSON_DEPTH:
            raise ValueError("json-too-large-or-deep")
        if isinstance(current, dict):
            for key, item in current.items():
                yield key, item
                stack.append((item, depth + 1))
        elif isinstance(current, list):
            for item in current:
                yield None, item
                stack.append((item, depth + 1))


def _content_text(value: Any) -> str:
    if isinstance(value, str):
        return value
    parts = []
    try:
        for _key, item in _walk(value):
            if isinstance(item, str):
                parts.append(item)
    except ValueError:
        return "\0".join(parts)
    return " ".join(parts)


def _sensitive_fields(value: Any) -> bool:
    if isinstance(value, str):
        return any(pattern.search(value) for pattern in SENSITIVE_VALUE_PATTERNS)
    try:
        for key, item in _walk(value):
            if key is not None and SENSITIVE_KEY_PATTERN.fullmatch(str(key)):
                return True
            if isinstance(item, str) and any(pattern.search(item) for pattern in SENSITIVE_VALUE_PATTERNS):
                return True
    except ValueError:
        return True  # too large or deep to inspect: treat as needing review
    return False


def _record_signature(record: dict[str, Any]) -> str:
    title = _normalize(record.get("title", "")) if isinstance(record.get("title"), str) else ""
    content = _normalize(_content_text(record.get("content", record.get("body", record.get("text", "")))))
    payload = "\0".join((str(record.get("record_type", "")), title, content))
    return hashlib.sha256(payload.encode("utf-8", "surrogatepass")).hexdigest()


def _record_tokens(title: str) -> set[str]:
    return {token for token in re.findall(r"[\w]+", _normalize(title), flags=re.UNICODE) if len(token) > 1}


def _package_files(root: Path, declared: set[str], report: dict[str, Any]) -> None:
    try:
        for file_index, path in enumerate(root.rglob("*"), start=1):
            if file_index > MAX_PACKAGE_FILES:
                raise PackageError("too-many-package-files")
            relative = path.relative_to(root).as_posix()
            if path.is_symlink():
                _issue(report, "symlink-not-allowed", "error", package_file_index=file_index)
            elif path.is_file() and relative not in declared:
                _issue(report, "unlisted-package-file", "warning", package_file_index=file_index)
    except (OSError, ValueError) as exc:
        raise PackageError("package-listing-unavailable") from exc


def _validate_source_manifest(
    root: Path, relative: Any, report: dict[str, Any], declared_paths: set[str]
) -> tuple[list[dict[str, Any]], dict[str, int], set[str], set[str], set[str]]:
    source_path = _safe_path(root, relative)
    if isinstance(relative, str):
        declared_paths.add(relative)
    data = _read_json(source_path, MAX_SOURCE_MANIFEST_BYTES, "invalid-source-manifest")
    if not isinstance(data, dict) or not isinstance(data.get("sources"), list):
        raise PackageError("invalid-source-manifest")

    if len(data["sources"]) > MAX_SOURCES:
        raise PackageError("too-many-sources")
    sources: list[dict[str, Any]] = []
    source_rows: dict[str, int] = {}
    incomplete_ids: set[str] = set()
    ambiguous_ids: set[str] = set()
    undated_ids: set[str] = set()  # identifiable source, date not available: warning only
    seen: dict[str, int] = {}
    for row_number, source in enumerate(data["sources"], start=1):
        if not isinstance(source, dict):
            _issue(report, "invalid-source-row", "error", source_row=row_number)
            continue
        source_id = source.get("source_id")
        required = ("source_id", "source_type", "original_identifier", "original_title", "source_date")
        missing = [field for field in required if field not in source and field != "source_date"]
        if missing:
            _issue(report, "source-missing-fields", "error", source_row=row_number)
        if not isinstance(source_id, str) or not ID_PATTERN.fullmatch(source_id):
            _issue(report, "invalid-source-id", "error", source_row=row_number)
            continue
        if source_id in seen:
            _issue(report, "duplicate-source-id", "error", source_row=row_number)
            if source_id not in ambiguous_ids:
                _issue(report, "duplicate-source-id", "error", source_row=seen[source_id])
            ambiguous_ids.add(source_id)  # every reference to it needs review; no row is chosen
            continue
        seen[source_id] = row_number
        source_rows[source_id] = row_number
        sources.append({"row": row_number, "source": source})
        if not isinstance(source.get("source_type"), str) or not source["source_type"].strip():
            _issue(report, "invalid-source-type", "error", source_row=row_number)
        if not isinstance(source.get("original_identifier"), str) or not source["original_identifier"].strip():
            _issue(report, "missing-source-identifier", "warning", source_row=row_number)
        if not isinstance(source.get("original_title"), str) or not source["original_title"].strip():
            _issue(report, "missing-source-title", "warning", source_row=row_number)
        if source.get("source_date") is None:  # null or absent: kept as-is, never invented
            _issue(report, "source-date-unknown", "warning", source_row=row_number)
            undated_ids.add(source_id)
        elif not _valid_date(source.get("source_date")):
            _issue(report, "invalid-source-date", "warning", source_row=row_number)
        if missing or not isinstance(source.get("source_type"), str) or not source["source_type"].strip():
            incomplete_ids.add(source_id)
        if not isinstance(source.get("original_identifier"), str) or not source["original_identifier"].strip():
            incomplete_ids.add(source_id)
        if not isinstance(source.get("original_title"), str) or not source["original_title"].strip():
            incomplete_ids.add(source_id)
        if source.get("source_date") is not None and not _valid_date(source.get("source_date")):
            incomplete_ids.add(source_id)  # a malformed (non-null) date is a data error; a missing one is not
        if _sensitive_fields(source):
            _issue(report, "sensitive-content-review-required", "warning", source_row=row_number)
    undated_ids -= incomplete_ids  # an unidentifiable source stays a rejection, not just a warning
    return sources, source_rows, incomplete_ids, ambiguous_ids, undated_ids


def _check_artifact_content(path: Path, extension: str, report: dict[str, Any], index: int) -> None:
    if extension not in SUPPORTED_EXTENSIONS:
        _issue(report, "unsupported-artifact-format", "warning", artifact_index=index)
        return
    try:
        if path.stat().st_size > MAX_ARTIFACT_PARSE_BYTES:
            _issue(report, "artifact-over-parse-limit", "warning", artifact_index=index)
            return
        raw = path.read_bytes()
        text = raw.decode("utf-8-sig")
    except (OSError, ValueError):
        _issue(report, "artifact-read-or-encoding-error", "error", artifact_index=index)
        return
    if extension == ".json":
        try:
            parsed = json.loads(text)
        except (ValueError, RecursionError):
            _issue(report, "invalid-artifact-json", "error", artifact_index=index)
            return
        if _sensitive_fields(parsed):
            _issue(report, "sensitive-content-review-required", "warning", artifact_index=index)
    elif extension == ".csv":
        try:
            rows = csv.reader(io.StringIO(text, newline=""), strict=True)
            header = next(rows, None)
            if not header or any(not cell.strip() for cell in header) or len(set(header)) != len(header):
                _issue(report, "invalid-artifact-csv-header", "error", artifact_index=index)
                return
            if any(SENSITIVE_KEY_PATTERN.fullmatch(cell.strip()) for cell in header):
                _issue(report, "sensitive-content-review-required", "warning", artifact_index=index)
            for row in rows:
                if row and len(row) != len(header):
                    _issue(report, "invalid-artifact-csv-row", "error", artifact_index=index)
                    return
                if _sensitive_fields(row):
                    _issue(report, "sensitive-content-review-required", "warning", artifact_index=index)
        except csv.Error:
            _issue(report, "invalid-artifact-csv", "error", artifact_index=index)
    elif any(pattern.search(text) for pattern in SENSITIVE_VALUE_PATTERNS):
        _issue(report, "sensitive-content-review-required", "warning", artifact_index=index)


def _validate_artifacts(
    root: Path,
    artifacts: Any,
    source_rows: dict[str, int],
    report: dict[str, Any],
    declared_paths: set[str],
    ambiguous_source_ids: set[str] = frozenset(),
) -> list[dict[str, Any]]:
    if not isinstance(artifacts, list):
        raise PackageError("invalid-artifact-manifest")
    if len(artifacts) > MAX_ARTIFACTS:
        raise PackageError("too-many-artifacts")
    validated: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    seen_paths: set[str] = set()
    hashes: dict[str, int] = {}
    for index, artifact in enumerate(artifacts, start=1):
        if not isinstance(artifact, dict):
            _issue(report, "invalid-artifact-entry", "error", artifact_index=index)
            continue
        artifact_id, relative, source_id, expected = (
            artifact.get("artifact_id"), artifact.get("path"),
            artifact.get("source_id"), artifact.get("sha256"),
        )
        if not isinstance(artifact_id, str) or not ID_PATTERN.fullmatch(artifact_id) or artifact_id in seen_ids:
            _issue(report, "invalid-or-duplicate-artifact-id", "error", artifact_index=index)
            continue
        seen_ids.add(artifact_id)
        if not isinstance(relative, str) or relative in seen_paths or relative in declared_paths:
            _issue(report, "invalid-or-duplicate-artifact-path", "error", artifact_index=index)
            continue
        seen_paths.add(relative)
        if not isinstance(expected, str) or not re.fullmatch(r"[a-fA-F0-9]{64}", expected):
            _issue(report, "invalid-artifact-checksum", "error", artifact_index=index)
            continue
        if isinstance(source_id, str) and source_id in ambiguous_source_ids:
            _issue(report, "ambiguous-source-reference", "error", artifact_index=index)
        elif not isinstance(source_id, str) or source_id not in source_rows:
            _issue(report, "artifact-source-not-found", "error", artifact_index=index)
        try:
            path = _safe_path(root, relative)
        except PackageError as exc:
            _issue(report, exc.code, "error", artifact_index=index)
            continue
        declared_paths.add(relative)
        digest = hashlib.sha256()
        try:
            with path.open("rb") as handle:
                for chunk in iter(lambda: handle.read(128 * 1024), b""):
                    digest.update(chunk)
        except OSError:
            _issue(report, "artifact-read-error", "error", artifact_index=index)
            continue
        actual = digest.hexdigest()
        if actual != expected.lower():
            _issue(report, "artifact-checksum-mismatch", "error", artifact_index=index)
        if actual in hashes:
            _issue(report, "exact-duplicate-artifact", "warning", artifact_index=index)
            _issue(report, "exact-duplicate-artifact", "warning", artifact_index=hashes[actual])
            report["duplicate_candidates"].append({
                "left_artifact": hashes[actual],
                "right_artifact": index,
                "basis": "sha256",
            })
        else:
            hashes[actual] = index
        _check_artifact_content(path, path.suffix.lower(), report, index)
        validated.append({
            "row": index, "artifact": artifact, "sha256": actual,
            "supported": path.suffix.lower() in SUPPORTED_EXTENSIONS,
        })
    return validated


def _validate_source_artifact_references(
    sources: list[dict[str, Any]],
    artifacts: list[dict[str, Any]],
    report: dict[str, Any],
) -> None:
    artifact_sources = {
        entry["artifact"]["artifact_id"]: entry["artifact"].get("source_id")
        for entry in artifacts
    }
    for entry in sources:
        source = entry["source"]
        artifact_ids = source.get("artifact_ids")
        if artifact_ids is None:
            continue
        if not isinstance(artifact_ids, list):
            _issue(report, "invalid-source-artifact-references", "error", source_row=entry["row"])
            continue
        for artifact_id in artifact_ids:
            if not isinstance(artifact_id, str) or artifact_id not in artifact_sources:
                _issue(report, "broken-artifact-reference", "error", source_row=entry["row"])
            elif artifact_sources[artifact_id] != source.get("source_id"):
                _issue(report, "mismatched-artifact-source", "error", source_row=entry["row"])


def _mark_record(entry: dict[str, Any], code: str, report: dict[str, Any], severity: str = "warning") -> None:
    if code not in entry["issue_codes"]:
        entry["issue_codes"].append(code)
        _issue(report, code, severity, record_row=entry["row"])
    if code in {
        "invalid-jsonl-row", "missing-required-field", "invalid-record-id",
        "invalid-title", "missing-provenance",
        "unknown-source-reference", "broken-reference", "invalid-relationship",
        "ambiguous-source-reference",
    }:
        entry["blocking"] = True
    if code in {
        "unknown-system-code", "missing-classification", "unknown-classification",
        "unknown-record-type", "sensitive-content-review-required", "source-date-unknown",
        "privacy-review-required", "similarity-scan-limited",
        "ambiguous-relationship-target", "duplicate-record-id",
    }:
        entry["unclassified"] = True
    if code in {"similar-record-candidate", "exact-record-candidate"}:
        entry["duplicate"] = True
    if code in {
        "same-id-content-conflict", "date-or-status-conflict",
        "duplicate-source-identifier-conflict",
    }:
        entry["conflict"] = True
    if code in {
        "unknown-relation-type", "duplicate-relationship", "self-relationship",
        "relationship-cycle",
    }:
        entry["unclassified"] = True


def _validate_records(
    root: Path,
    relative: Any,
    system_codes: dict[str, Any],
    relation_types: set[str],
    source_rows: dict[str, int],
    incomplete_source_ids: set[str],
    conflicting_source_ids: set[str],
    ambiguous_source_ids: set[str],
    undated_source_ids: set[str],
    report: dict[str, Any],
    declared_paths: set[str],
) -> tuple[list[dict[str, Any]], dict[str, list[int]]]:
    path = _safe_path(root, relative)
    try:
        if path.stat().st_size > MAX_RECORDS_FILE_BYTES:
            raise PackageError("records-file-too-large")
    except OSError as exc:
        raise PackageError("records-file-unavailable") from exc
    comparisons = 0
    if isinstance(relative, str):
        declared_paths.add(relative)
    entries: list[dict[str, Any]] = []
    id_rows: dict[str, list[int]] = defaultdict(list)
    seen_signatures: dict[str, int] = {}
    token_rows: dict[str, list[int]] = defaultdict(list)
    pair_seen: set[tuple[int, int, str]] = set()

    def _canonical(record: dict[str, Any]) -> str:
        try:
            return json.dumps(record, sort_keys=True, ensure_ascii=True)
        except (ValueError, TypeError, RecursionError):
            return repr(id(record))

    def pair(
        left_index: int,
        right_index: int,
        basis: str,
        conflict: bool = False,
        duplicate: bool = True,
    ) -> None:
        left, right = entries[left_index], entries[right_index]
        pair_key = (min(left["row"], right["row"]), max(left["row"], right["row"]), basis)
        if pair_key in pair_seen:
            if conflict:
                _mark_record(left, "date-or-status-conflict", report, "warning")
                _mark_record(right, "date-or-status-conflict", report, "warning")
            return
        pair_seen.add(pair_key)
        if duplicate:
            left_code = "exact-record-candidate" if basis.startswith("exact") else "similar-record-candidate"
            _mark_record(left, left_code, report, "warning")
            _mark_record(right, left_code, report, "warning")
        if conflict:
            _mark_record(left, "date-or-status-conflict", report, "warning")
            _mark_record(right, "date-or-status-conflict", report, "warning")
        report["duplicate_candidates"].append({
            "left_record_row": left["row"],
            "right_record_row": right["row"],
            "basis": basis,
            "conflict": conflict,
        })

    try:
        with path.open("rb") as handle:
            line_number = 0
            while True:
                raw = handle.readline(MAX_RECORD_LINE_BYTES + 1)
                if not raw:
                    break
                line_number += 1
                if line_number > MAX_RECORD_LINES:
                    raise PackageError("too-many-records")
                report["records_seen"] += 1
                if len(raw) > MAX_RECORD_LINE_BYTES:
                    entry = {
                        "row": line_number, "record": {}, "issue_codes": [],
                        "blocking": True, "duplicate": False, "conflict": False,
                        "unclassified": False,
                    }
                    entries.append(entry)
                    _mark_record(entry, "record-line-over-limit", report, "error")
                    while raw and not raw.endswith(b"\n"):
                        raw = handle.readline(MAX_RECORD_LINE_BYTES + 1)
                    continue
                if not raw.strip():
                    continue
                try:
                    data = json.loads(raw.decode("utf-8"))
                    if isinstance(data, (dict, list)):
                        for _ignored in _walk(data):
                            pass  # bounded depth and size check
                except (ValueError, RecursionError):  # bad UTF-8, bad JSON, too deep, too large
                    entry = {
                        "row": line_number, "record": {}, "issue_codes": [],
                        "blocking": True, "duplicate": False, "conflict": False,
                        "unclassified": False,
                    }
                    entries.append(entry)
                    _mark_record(entry, "invalid-jsonl-row", report, "error")
                    continue
                if not isinstance(data, dict):
                    entry = {
                        "row": line_number, "record": {}, "issue_codes": [],
                        "blocking": True, "duplicate": False, "conflict": False,
                        "unclassified": False,
                    }
                    entries.append(entry)
                    _mark_record(entry, "invalid-jsonl-row", report, "error")
                    continue
                report["records_parsed"] += 1
                entry = {
                    "row": line_number, "record": data, "issue_codes": [],
                    "blocking": False, "duplicate": False, "conflict": False,
                    "unclassified": False,
                }
                entries.append(entry)
                required = (
                    "record_id", "record_type", "title", "system_code", "subsystem",
                    "topic", "category", "temporal_status", "decision_status", "source_date",
                    "source_refs", "confidence", "verification_status", "privacy_class",
                    "duplicate_status", "relationships",
                )
                missing = [field for field in required if field not in data]
                if missing:
                    _mark_record(entry, "missing-required-field", report, "error")
                identifier = data.get("record_id")
                if not isinstance(identifier, str) or not ID_PATTERN.fullmatch(identifier):
                    _mark_record(entry, "invalid-record-id", report, "error")
                else:
                    for previous_index in id_rows[identifier]:
                        previous = entries[previous_index]
                        if _canonical(previous["record"]) == _canonical(data):
                            # Same id, identical content: a duplicate candidate. Nothing is merged or dropped.
                            pair(previous_index, len(entries) - 1, "exact-id-content", False)
                        else:
                            # Same id, different content: a conflict for the owner to resolve.
                            _mark_record(previous, "same-id-content-conflict", report, "warning")
                            _mark_record(entry, "same-id-content-conflict", report, "warning")
                            pair(previous_index, len(entries) - 1, "same-id-different-content", True, False)
                    id_rows[identifier].append(len(entries) - 1)
                    if len(id_rows[identifier]) > 1:
                        _mark_record(entry, "duplicate-record-id", report, "warning")
                if not isinstance(data.get("title"), str) or not data["title"].strip():
                    _mark_record(entry, "invalid-title", report, "error")

                record_type = data.get("record_type")
                if not isinstance(record_type, str) or record_type not in RECORD_TYPES:
                    _mark_record(entry, "unknown-record-type", report, "warning")
                code = data.get("system_code")
                if code is None or code == "":
                    _mark_record(entry, "unknown-system-code", report, "warning")
                elif not isinstance(code, str) or code not in system_codes:
                    _mark_record(entry, "unknown-system-code", report, "warning")
                for field in ("subsystem", "topic", "category"):
                    if field not in data or not isinstance(data[field], list) or not data[field]:
                        _mark_record(entry, "missing-classification", report, "warning")
                enums = (
                    ("temporal_status", TEMPORAL_STATUSES),
                    ("decision_status", DECISION_STATUSES),
                    ("confidence", CONFIDENCE_LEVELS),
                    ("verification_status", VERIFICATION_STATUSES),
                    ("privacy_class", PRIVACY_CLASSES),
                    ("duplicate_status", DUPLICATE_STATUSES),
                )
                for field, allowed in enums:
                    value = data.get(field)
                    if not isinstance(value, str) or value not in allowed:
                        _mark_record(entry, "unknown-classification", report, "warning")
                if data.get("privacy_class") != "public":
                    _mark_record(entry, "privacy-review-required", report, "warning")
                if data.get("source_date") is not None and not _valid_date(data.get("source_date")):
                    _mark_record(entry, "invalid-source-date", report, "error")
                elif data.get("source_date") is None:
                    _mark_record(entry, "source-date-unknown", report, "warning")
                if not isinstance(data.get("source_refs"), list) or not data.get("source_refs"):
                    _mark_record(entry, "missing-provenance", report, "error")
                else:
                    for source_id in data["source_refs"]:
                        if isinstance(source_id, str) and source_id in ambiguous_source_ids:
                            _mark_record(entry, "ambiguous-source-reference", report, "error")
                        elif not isinstance(source_id, str) or source_id not in source_rows:
                            _mark_record(entry, "unknown-source-reference", report, "error")
                        elif source_id in incomplete_source_ids:
                            _mark_record(entry, "missing-provenance", report, "error")
                        elif source_id in undated_source_ids:
                            _mark_record(entry, "source-date-unknown", report, "warning")
                        if isinstance(source_id, str) and source_id in conflicting_source_ids:
                            _mark_record(entry, "duplicate-source-identifier-conflict", report, "warning")
                if not isinstance(data.get("relationships"), list):
                    _mark_record(entry, "invalid-relationship", report, "error")
                if _sensitive_fields(data):
                    _mark_record(entry, "sensitive-content-review-required", report, "warning")

                title = data.get("title") if isinstance(data.get("title"), str) else ""
                if title.strip():
                    signature = _record_signature(data)
                    if signature in seen_signatures:
                        previous_index = seen_signatures[signature]
                        left, right = entries[previous_index], entry
                        differs = any(
                            left["record"].get(field) != data.get(field)
                            for field in ("source_date", "temporal_status", "decision_status")
                        )
                        pair(previous_index, len(entries) - 1, "exact-content", differs)
                    else:
                        seen_signatures[signature] = len(entries) - 1

                    tokens = _record_tokens(title)
                    candidates: set[int] = set()
                    for token in tokens:
                        candidates.update(token_rows[token])
                    candidate_list = sorted(candidates)
                    if len(candidate_list) > MAX_SIMILARITY_CANDIDATES:
                        _mark_record(entry, "similarity-scan-limited", report, "warning")
                        candidate_list = candidate_list[:MAX_SIMILARITY_CANDIDATES]
                    normalized_title = _normalize(title)
                    for previous_index in candidate_list:
                        comparisons += 1
                        if comparisons > MAX_SIMILARITY_COMPARISONS:
                            _mark_record(entry, "similarity-scan-limited", report, "warning")
                            break
                        previous_title = _normalize(entries[previous_index]["record"].get("title", ""))
                        previous_tokens = _record_tokens(previous_title)
                        union = tokens | previous_tokens
                        overlap = len(tokens & previous_tokens) / len(union) if union else 0
                        matcher = SequenceMatcher(None, normalized_title, previous_title)
                        # quick bounds first: they never under-estimate, so results are unchanged but far cheaper
                        similarity = (
                            matcher.ratio()
                            if matcher.real_quick_ratio() >= 0.88 and matcher.quick_ratio() >= 0.88 else 0.0
                        )
                        if overlap >= 0.8 or similarity >= 0.88:
                            previous_record = entries[previous_index]["record"]
                            differs = any(
                                previous_record.get(field) != data.get(field)
                                for field in ("source_date", "temporal_status", "decision_status")
                            )
                            pair(previous_index, len(entries) - 1, "similar-title", differs)
                    for token in tokens:
                        token_rows[token].append(len(entries) - 1)
    except OSError as exc:
        raise PackageError("records-file-unavailable") from exc

    return entries, id_rows


def _validate_relationships(
    entries: list[dict[str, Any]],
    id_rows: dict[str, list[int]],
    source_rows: dict[str, int],
    relation_types: set[str],
    report: dict[str, Any],
    ambiguous_source_ids: set[str] = frozenset(),
) -> None:
    identifiers = set(id_rows)
    edge_rows: dict[tuple[str, str, str], dict[str, Any]] = {}
    edges: list[tuple[str, str, dict[str, Any]]] = []  # (from id, to id, owning record entry)
    total_relationships = 0
    for entry in entries:
        relationships = entry["record"].get("relationships")
        if not isinstance(relationships, list):
            continue
        if len(relationships) > MAX_RELATIONSHIPS_PER_RECORD:
            _mark_record(entry, "too-many-relationships", report, "error")
            entry["blocking"] = True
            continue
        total_relationships += len(relationships)
        if total_relationships > MAX_RELATIONSHIPS_TOTAL:
            raise PackageError("too-many-relationships")
        for relation in relationships:
            if not isinstance(relation, dict):
                _mark_record(entry, "invalid-relationship", report, "error")
                continue
            target = relation.get("target_record_id")
            relation_type = relation.get("relation_type")
            if not isinstance(target, str) or not target or not isinstance(relation_type, str) or not relation_type:
                _mark_record(entry, "invalid-relationship", report, "error")
                continue
            edge_key = (str(entry["record"].get("record_id", "")), target, relation_type)
            if edge_key in edge_rows:
                _mark_record(entry, "duplicate-relationship", report, "warning")
                _mark_record(edge_rows[edge_key], "duplicate-relationship", report, "warning")
            else:
                edge_rows[edge_key] = entry
            if edge_key[0] == target:
                _mark_record(entry, "self-relationship", report, "warning")
            edges.append((edge_key[0], target, entry))
            target_indices = id_rows.get(target, [])
            ambiguous_target = len(target_indices) > 1
            if target not in identifiers:
                _mark_record(entry, "broken-reference", report, "error")
            elif ambiguous_target:
                _mark_record(entry, "ambiguous-relationship-target", report, "warning")
            if relation_type not in relation_types:
                _mark_record(entry, "unknown-relation-type", report, "warning")
            evidence = relation.get("evidence_source_refs", [])
            if isinstance(evidence, list) and any(
                isinstance(source_id, str) and source_id in ambiguous_source_ids for source_id in evidence
            ):
                _mark_record(entry, "ambiguous-source-reference", report, "error")
            if not isinstance(evidence, list) or any(
                not isinstance(source_id, str) or (source_id not in source_rows and source_id not in ambiguous_source_ids)
                for source_id in evidence
            ):
                _mark_record(entry, "unknown-source-reference", report, "error")
            if not evidence:
                _mark_record(entry, "relationship-evidence-missing", report, "warning")
            report["relationships"].append({
                "from_record_row": entry["row"],
                "to_record_row": entries[target_indices[0]]["row"] if len(target_indices) == 1 else None,
                "resolved": len(target_indices) == 1,
                "ambiguous": ambiguous_target,
                "has_evidence": isinstance(evidence, list) and bool(evidence) and all(
                    isinstance(source_id, str) and source_id in source_rows and source_id not in ambiguous_source_ids
                    for source_id in evidence
                ),
            })
    _mark_cycle_edges(edges, report)


def _mark_cycle_edges(edges: list[tuple[str, str, dict[str, Any]]], report: dict[str, Any]) -> None:
    """Mark only edges that lie on a real cycle (both ends in one strongly connected component).

    An edge that merely leads into a cycle (A->B when only B<->C loop) is not a cycle edge."""
    adjacency: dict[str, list[str]] = defaultdict(list)
    for source, target, _entry in edges:
        adjacency[source].append(target)
        adjacency.setdefault(target, [])
    index_of: dict[str, int] = {}
    low: dict[str, int] = {}
    on_stack: set[str] = set()
    component: dict[str, int] = {}
    component_size: dict[int, int] = defaultdict(int)
    tarjan_stack: list[str] = []
    counter = 0
    next_component = 0
    for root in list(adjacency):
        if root in index_of:
            continue
        work: list[tuple[str, int]] = [(root, 0)]
        while work:
            node, child_pos = work.pop()
            if child_pos == 0:
                index_of[node] = low[node] = counter
                counter += 1
                tarjan_stack.append(node)
                on_stack.add(node)
            children = adjacency[node]
            descended = False
            while child_pos < len(children):
                child = children[child_pos]
                child_pos += 1
                if child not in index_of:
                    work.append((node, child_pos))
                    work.append((child, 0))
                    descended = True
                    break
                if child in on_stack:
                    low[node] = min(low[node], index_of[child])
            if descended:
                continue
            if low[node] == index_of[node]:
                while True:
                    member = tarjan_stack.pop()
                    on_stack.discard(member)
                    component[member] = next_component
                    component_size[next_component] += 1
                    if member == node:
                        break
                next_component += 1
            if work:
                parent = work[-1][0]
                low[parent] = min(low[parent], low[node])
    for source, target, entry in edges:
        same = component[source] == component[target]
        if same and (source == target or component_size[component[source]] > 1):
            _mark_record(entry, "relationship-cycle", report, "warning")


def _mark_source_identifier_conflicts(
    sources: list[dict[str, Any]], report: dict[str, Any]
) -> set[str]:
    seen: dict[tuple[str, str], tuple[int, dict[str, Any]]] = {}
    conflicting_ids: set[str] = set()
    for entry in sources:
        source = entry["source"]
        key = (str(source.get("source_type", "")), str(source.get("original_identifier", "")))
        if not key[1]:
            continue
        if key in seen:
            previous_row, previous = seen[key]
            fields = ("original_title", "source_date")
            if any(previous.get(field) != source.get(field) for field in fields):
                _issue(report, "duplicate-source-identifier-conflict", "warning", source_row=entry["row"])
                _issue(report, "duplicate-source-identifier-conflict", "warning", source_row=previous_row)
                conflicting_ids.add(str(source.get("source_id", "")))
                conflicting_ids.add(str(previous.get("source_id", "")))
            else:
                _issue(report, "duplicate-source-identifier-candidate", "warning", source_row=entry["row"])
                _issue(report, "duplicate-source-identifier-candidate", "warning", source_row=previous_row)
        else:
            seen[key] = (entry["row"], source)
    return conflicting_ids


def _finish_records(entries: list[dict[str, Any]], report: dict[str, Any]) -> None:
    counts = {
        "accepted_for_review": 0, "rejected": 0, "duplicate_candidate": 0,
        "conflicting": 0, "unclassified": 0,
    }
    outcomes = []
    for entry in entries:
        if entry["blocking"]:
            outcome = "rejected"
        elif entry["conflict"]:
            outcome = "conflicting"
        elif entry["duplicate"]:
            outcome = "duplicate_candidate"
        elif entry["unclassified"] or "relationship-evidence-missing" in entry["issue_codes"]:
            outcome = "unclassified"
        else:
            outcome = "accepted_for_review"
        counts[outcome] += 1
        outcomes.append({"row": entry["row"], "outcome": outcome, "issue_codes": entry["issue_codes"]})
    report["record_outcomes"] = outcomes
    report["counts"].update(counts)
    report["counts"]["duplicate_candidate_records"] = sum(1 for entry in entries if entry["duplicate"])
    report["counts"]["conflicting_records"] = sum(1 for entry in entries if entry["conflict"])
    report["counts"]["unclassified_records"] = sum(1 for entry in entries if entry["unclassified"])
    report["counts"]["duplicate_pairs"] = sum(
        1 for pair_entry in report["duplicate_candidates"] if "left_record_row" in pair_entry
    )
    report["counts"]["supported_artifacts"] = sum(1 for item in report["artifacts"] if item["supported"])
    report["counts"]["unsupported_artifacts"] = sum(1 for item in report["artifacts"] if not item["supported"])
    report["counts"]["relationships_declared"] = len(report["relationships"])
    report["counts"]["relationships_resolved"] = sum(1 for item in report["relationships"] if item["resolved"])
    report["counts"]["relationships_missing_evidence"] = sum(
        1 for item in report["relationships"] if not item["has_evidence"]
    )


def inspect_package(package_dir: str | Path) -> dict[str, Any]:
    """Read, validate and report on a package. This function performs no writes.

    Any failure surfaces as PackageError with a short code; raw exception text, paths and
    record content are never carried into the error."""
    try:
        return _inspect_package(package_dir)
    except PackageError:
        raise
    except RecursionError as exc:
        raise PackageError("package-too-deeply-nested") from None
    except MemoryError:
        raise PackageError("resource-limit-exceeded") from None
    except (ValueError, TypeError):
        raise PackageError("invalid-package-input") from None
    except OSError:
        raise PackageError("package-io-error") from None
    except Exception:  # noqa: BLE001 - last resort: never leak a traceback or content
        raise PackageError("unexpected-internal-error") from None


def _inspect_package(package_dir: str | Path) -> dict[str, Any]:
    if isinstance(package_dir, str) and "\0" in package_dir:
        raise PackageError("package-directory-unavailable")
    root_input = Path(package_dir)
    try:
        if root_input.is_symlink() or not root_input.is_dir():
            raise PackageError("package-directory-required")
        root = root_input.resolve(strict=True)
    except (OSError, ValueError) as exc:
        raise PackageError("package-directory-unavailable") from exc

    report: dict[str, Any] = {
        "dry_run_only": True,
        "live_store_modified": False,
        "package_version": None,
        "records_seen": 0,
        "records_parsed": 0,
        "record_outcomes": [],
        "duplicate_candidates": [],
        "relationships": [],
        "artifacts": [],
        "issues": [],
        "counts": {},
    }
    manifest_path = root / "manifest.json"
    if manifest_path.is_symlink() or not manifest_path.is_file():
        raise PackageError("manifest-not-found")
    manifest = _read_json(manifest_path, MAX_MANIFEST_BYTES, "invalid-manifest")
    if not isinstance(manifest, dict):
        raise PackageError("invalid-manifest")
    if manifest.get("format") != PACKAGE_FORMAT or manifest.get("version") != PACKAGE_VERSION:
        raise PackageError("unsupported-package-version")
    for key in (
        "package_id", "created_at", "records", "sources",
        "classification_catalog", "relationship_types", "artifacts",
    ):
        if key not in manifest:
            raise PackageError("manifest-missing-field")
    if not isinstance(manifest.get("package_id"), str) or not manifest["package_id"].strip():
        raise PackageError("invalid-package-id")
    if not _valid_timestamp(manifest.get("created_at")):
        raise PackageError("invalid-package-timestamp")
    catalog = manifest.get("classification_catalog")
    if not isinstance(catalog, dict) or not isinstance(catalog.get("system_codes"), dict):
        raise PackageError("invalid-classification-catalog")
    if not isinstance(manifest.get("relationship_types"), list) or any(
        not isinstance(relation_type, str) or not relation_type.strip()
        for relation_type in manifest["relationship_types"]
    ):
        raise PackageError("invalid-relationship-catalog")
    if (
        not isinstance(manifest.get("records"), str)
        or not isinstance(manifest.get("sources"), str)
        or manifest["records"] == manifest["sources"]
        or manifest["records"] == "manifest.json"
        or manifest["sources"] == "manifest.json"
    ):
        raise PackageError("manifest-path-collision")
    report["package_version"] = manifest["version"]
    declared_paths = {"manifest.json"}
    declared_paths.add(manifest["records"])

    sources, source_rows, incomplete_source_ids, ambiguous_source_ids, undated_source_ids = _validate_source_manifest(
        root, manifest.get("sources"), report, declared_paths
    )
    conflicting_source_ids = _mark_source_identifier_conflicts(sources, report)
    report["artifacts"] = _validate_artifacts(
        root, manifest.get("artifacts"), source_rows, report, declared_paths, ambiguous_source_ids
    )
    _validate_source_artifact_references(sources, report["artifacts"], report)
    entries, id_rows = _validate_records(
        root, manifest.get("records"), catalog["system_codes"],
        set(manifest["relationship_types"]), source_rows, incomplete_source_ids,
        conflicting_source_ids, ambiguous_source_ids, undated_source_ids,
        report, declared_paths,
    )
    _validate_relationships(
        entries, id_rows, source_rows, set(manifest["relationship_types"]), report,
        ambiguous_source_ids,
    )
    _package_files(root, declared_paths, report)
    _finish_records(entries, report)
    return {
        "report": report,
        "records": entries,
        "sources": sources,
    }


def _report_digest(report: dict[str, Any]) -> str:
    canonical = json.dumps(
        report, sort_keys=True, separators=(",", ":"), ensure_ascii=True,
        allow_nan=False,
    ).encode("ascii")
    return hashlib.sha256(canonical).hexdigest()


def redacted_report(result: dict[str, Any]) -> dict[str, Any]:
    """Return only line references, codes and aggregate counts; never source content."""
    report = result["report"]
    redacted = {
        "dry_run_only": True,
        "live_store_modified": False,
        "package_version": report["package_version"],
        "records_seen": report["records_seen"],
        "records_parsed": report["records_parsed"],
        "counts": report["counts"],
        "record_outcomes": report["record_outcomes"],
        "duplicate_candidates": [
            {key: value for key, value in item.items() if key != "basis"}
            | {"basis": item["basis"]}
            for item in report["duplicate_candidates"]
        ],
        "relationships": report["relationships"],
        "issues": report["issues"],
    }
    redacted["report_sha256"] = _report_digest(redacted)
    return redacted


def render_report(result: dict[str, Any]) -> str:
    report = redacted_report(result)
    counts = report["counts"]
    lines = [
        "EMS historical package dry-run (no import; no application data modified)",
        f"Package format version: {report['package_version']}",
        f"Records seen / parsed: {report['records_seen']} / {report['records_parsed']}",
        "Records by primary outcome: "
        + ", ".join(
            f"{name}={counts.get(name, 0)}"
            for name in (
                "accepted_for_review", "rejected", "duplicate_candidate",
                "conflicting", "unclassified",
            )
        ),
        "Independent flags: "
        + ", ".join(
            f"{name}={counts.get(name, 0)}"
            for name in (
                "duplicate_candidate_records", "conflicting_records",
                "unclassified_records", "duplicate_pairs",
            )
        ),
        "Artifacts: "
        + f"supported={counts.get('supported_artifacts', 0)}, "
        + f"unsupported={counts.get('unsupported_artifacts', 0)}",
        "Relationships: "
        + f"declared={counts.get('relationships_declared', 0)}, "
        + f"resolved={counts.get('relationships_resolved', 0)}, "
        + f"missing-evidence={counts.get('relationships_missing_evidence', 0)}",
        "Report SHA-256 (unsigned; not an approval): " + report["report_sha256"],
    ]
    for item in report["record_outcomes"]:
        codes = ",".join(item["issue_codes"]) or "none"
        lines.append(f"  record line {item['row']}: {item['outcome']} [{codes}]")
    for item in report["issues"]:
        location = next(
            (
                f"{key.replace('_', ' ')} {value}"
                for key, value in item.items()
                if key.endswith("_row") or key.endswith("_index")
            ),
            "package",
        )
        lines.append(f"  {item['severity']}: {item['code']} ({location})")
    lines.append("This report is not an import approval.")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Read-only validation of an EMS historical interchange package."
    )
    parser.add_argument("package_dir", help="Path to a package directory; no files are written.")
    parser.add_argument("--json", action="store_true", help="Print a redacted JSON report.")
    args = parser.parse_args(argv)
    try:
        result = inspect_package(args.package_dir)
    except PackageError as exc:
        fatal_report = {
            "dry_run_only": True,
            "live_store_modified": False,
            "fatal_error": exc.code,
        }
        sys.stdout.write(
            json.dumps(fatal_report, ensure_ascii=False, indent=2)
            if args.json else
            "EMS historical package dry-run failed (no import; no application data modified)\n"
            + f"Fatal issue: {exc.code}\n"
        )
        return 2
    try:
        output = (
            json.dumps(redacted_report(result), ensure_ascii=True, indent=2)
            if args.json else render_report(result)
        )
        sys.stdout.write(output.encode("ascii", "backslashreplace").decode("ascii") + "\n")
    except Exception:  # noqa: BLE001 - never leak a traceback
        sys.stdout.write("EMS historical package dry-run failed (no import; no application data modified)\nFatal issue: report-output-error\n")
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
