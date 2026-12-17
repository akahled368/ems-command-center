"""Canonical archive record contracts and privacy-safe presentation helpers.

This module deliberately contains no database, filesystem, network, or import writer.
It validates in-memory objects and is intended for synthetic prototype fixtures only.
"""

from __future__ import annotations

from collections import Counter
from typing import Any


SOURCE_TYPES = {
    "chatgpt_conversation",
    "chatgpt_memory",
    "mailbox_thread",
    "mailbox_message",
    "notion_page",
    "notion_database_record",
    "library_file",
    "external_agent_artifact",
}
PRIVACY_CLASSES = {"public", "personal", "restricted", "hum-private", "unknown"}
REVIEW_STATES = {
    "pending",
    "accepted_for_review",
    "rejected",
    "needs_privacy_review",
    "duplicate_candidate",
    "conflicting",
    "unclassified",
}
RECORD_TYPES = {
    "concept", "decision", "task", "project", "research", "document",
    "conversation", "memory", "message", "attachment", "other",
}
SYSTEM_CODES = {"EMS", "OS", "ACA", "BUS", "FIN", "HUM"}
RESTRICTED_PRIVACY = {"restricted", "hum-private", "unknown"}


class ArchiveValidationError(ValueError):
    """A safe, content-free validation error."""

    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


def _nonempty_string(value: Any) -> bool:
    return isinstance(value, str) and bool(value.strip())


def validate_archive_record(record: Any) -> list[str]:
    """Return stable issue codes; never include private field values in errors."""
    if not isinstance(record, dict):
        raise ArchiveValidationError("record-must-be-object")

    issues: list[str] = []
    required = ("id", "record_type", "source_refs", "privacy_class", "review_status")
    for field in required:
        if field not in record:
            issues.append(f"missing-{field.replace('_', '-')}")
    if "id" in record and not _nonempty_string(record["id"]):
        issues.append("invalid-id")
    if "record_type" in record and record["record_type"] not in RECORD_TYPES:
        issues.append("invalid-record-type")
    if "source_refs" in record and (
        not isinstance(record["source_refs"], list)
        or any(not _nonempty_string(item) for item in record["source_refs"])
    ):
        issues.append("invalid-source-refs")
    if "privacy_class" in record and record["privacy_class"] not in PRIVACY_CLASSES:
        issues.append("invalid-privacy-class")
    if "review_status" in record and record["review_status"] not in REVIEW_STATES:
        issues.append("invalid-review-status")
    if "system_codes" in record and (
        not isinstance(record["system_codes"], list)
        or any(code not in SYSTEM_CODES for code in record["system_codes"])
    ):
        issues.append("invalid-system-codes")
    if record.get("source_date") is not None and not _nonempty_string(record["source_date"]):
        issues.append("invalid-source-date")
    if record.get("record_type") == "memory" and not _nonempty_string(record.get("memory_scope")):
        issues.append("memory-scope-required")
    if record.get("record_type") == "conversation" and not _nonempty_string(record.get("provider")):
        issues.append("conversation-provider-required")
    return issues


def is_visible_in_general_view(record: dict[str, Any]) -> bool:
    """Fail closed for private, unknown, or not-yet-reviewed content."""
    privacy = record.get("privacy_class", "unknown")
    review = record.get("review_status", "pending")
    return privacy not in RESTRICTED_PRIVACY and review != "needs_privacy_review"


def can_export(record: dict[str, Any], *, explicit_private_export: bool = False) -> bool:
    """Default-deny restricted/HUM/unknown records even if structurally accepted."""
    privacy = record.get("privacy_class", "unknown")
    if privacy in RESTRICTED_PRIVACY:
        return bool(explicit_private_export and record.get("privacy_reviewed") is True)
    if privacy == "personal":
        return bool(explicit_private_export and record.get("privacy_reviewed") is True)
    return privacy == "public"


def redact_preview(record: dict[str, Any]) -> dict[str, Any]:
    """Return metadata only for protected records; never leak body/content fields."""
    safe_fields = (
        "id", "record_type", "title", "source_refs", "system_codes",
        "privacy_class", "review_status", "source_date", "provider",
    )
    preview = {key: record[key] for key in safe_fields if key in record}
    if not is_visible_in_general_view(record):
        preview["content_hidden"] = True
        preview.pop("title", None)
    else:
        preview["content_hidden"] = False
    return preview


def validate_mailbox_messages(messages: Any) -> dict[str, Any]:
    """Validate message envelopes and report duplicate original IDs without merging."""
    if not isinstance(messages, list):
        raise ArchiveValidationError("mailbox-messages-must-be-list")
    seen: Counter[str] = Counter()
    issues: list[dict[str, Any]] = []
    for index, message in enumerate(messages):
        if not isinstance(message, dict):
            issues.append({"row": index, "code": "invalid-mailbox-message"})
            continue
        for field in ("id", "direction", "status", "source_refs"):
            if field not in message:
                issues.append({"row": index, "code": f"missing-{field}"})
        original_id = message.get("original_id")
        if _nonempty_string(original_id):
            seen[original_id] += 1
        if message.get("direction") not in {"inbound", "outbound"}:
            issues.append({"row": index, "code": "invalid-direction"})
        if message.get("status") not in {
            "unread", "in_progress", "replied", "sent", "archived", "blocked"
        }:
            issues.append({"row": index, "code": "invalid-mailbox-status"})
    duplicates = sorted(key for key, count in seen.items() if count > 1)
    for original_id in duplicates:
        issues.append({"code": "duplicate-original-id", "occurrences": seen[original_id]})
    return {
        "valid": not any(issue["code"].startswith(("invalid-", "missing-")) for issue in issues),
        "issues": issues,
        "duplicate_original_ids": duplicates,
        "merge_performed": False,
        "renumber_performed": False,
    }
