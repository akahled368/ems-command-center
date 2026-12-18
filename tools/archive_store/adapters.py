"""Source adapter contracts; intentionally no network or persistence implementation."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Callable


@dataclass(frozen=True)
class AdapterContract:
    source_type: str
    provider: str
    capabilities: tuple[str, ...]
    validate: Callable[[Any], list[str]]
    normalize: Callable[[Any], dict[str, Any]]
    preview: Callable[[Any], dict[str, Any]]


def _object_input(value: Any) -> list[str]:
    if not isinstance(value, dict):
        return ["input-must-be-object"]
    return []


def _chatgpt_conversation(value: Any) -> dict[str, Any]:
    if _object_input(value):
        raise ValueError("input-must-be-object")
    return {
        "record_type": "conversation",
        "provider": "chatgpt",
        "original_identifier": value.get("conversation_id"),
        "title": value.get("title", ""),
        "message_refs": list(value.get("message_refs", [])),
        "privacy_class": value.get("privacy_class", "unknown"),
        "review_status": "pending",
        "synthetic": True,
    }


def _chatgpt_memory(value: Any) -> dict[str, Any]:
    if _object_input(value):
        raise ValueError("input-must-be-object")
    return {
        "record_type": "memory",
        "provider": "chatgpt",
        "original_identifier": value.get("memory_id"),
        "memory_scope": value.get("scope", "unknown"),
        "privacy_class": value.get("privacy_class", "unknown"),
        "review_status": "needs_privacy_review",
        "synthetic": True,
    }


def _mailbox_message(value: Any) -> dict[str, Any]:
    if _object_input(value):
        raise ValueError("input-must-be-object")
    return {
        "record_type": "message",
        "provider": "mailbox",
        "original_identifier": value.get("original_id"),
        "direction": value.get("direction"),
        "status": value.get("status"),
        "thread_ref": value.get("thread_ref"),
        "privacy_class": value.get("privacy_class", "unknown"),
        "review_status": "pending",
        "synthetic": True,
    }


def _preview(value: Any) -> dict[str, Any]:
    if _object_input(value):
        raise ValueError("input-must-be-object")
    return {
        "source_identifier_present": bool(value.get("conversation_id") or value.get("memory_id") or value.get("original_id")),
        "field_count": len(value),
        "content_included": False,
        "synthetic_contract_only": True,
    }


def _contract(source_type: str, provider: str, normalize: Callable[[Any], dict[str, Any]]) -> AdapterContract:
    return AdapterContract(
        source_type=source_type,
        provider=provider,
        capabilities=("validate", "normalize-draft", "redacted-preview"),
        validate=_object_input,
        normalize=normalize,
        preview=_preview,
    )


ADAPTERS = {
    "chatgpt_conversation": _contract("chatgpt_conversation", "chatgpt", _chatgpt_conversation),
    "chatgpt_memory": _contract("chatgpt_memory", "chatgpt", _chatgpt_memory),
    "mailbox_message": _contract("mailbox_message", "mailbox", _mailbox_message),
}


def get_adapter(source_type: str) -> AdapterContract:
    """Return a declared contract or raise a content-free unsupported-source error."""
    try:
        return ADAPTERS[source_type]
    except KeyError:
        raise ValueError("unsupported-source-type") from None
