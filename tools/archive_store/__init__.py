"""EMS Archive Store foundation contracts. Synthetic-only prototype; no persistence or import path."""

from .model import (
    PRIVACY_CLASSES,
    REVIEW_STATES,
    SOURCE_TYPES,
    ArchiveValidationError,
    can_export,
    is_visible_in_general_view,
    redact_preview,
    validate_archive_record,
    validate_mailbox_messages,
)

__all__ = [
    "PRIVACY_CLASSES",
    "REVIEW_STATES",
    "SOURCE_TYPES",
    "ArchiveValidationError",
    "can_export",
    "is_visible_in_general_view",
    "redact_preview",
    "validate_archive_record",
    "validate_mailbox_messages",
]
