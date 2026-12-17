import unittest

from tools.archive_store.model import (
    can_export,
    is_visible_in_general_view,
    redact_preview,
    validate_archive_record,
    validate_mailbox_messages,
)


class ArchiveStoreModelTests(unittest.TestCase):
    def record(self, **overrides):
        value = {
            "id": "ARC-001",
            "record_type": "document",
            "source_refs": ["SRC-001"],
            "privacy_class": "public",
            "review_status": "pending",
            "system_codes": ["EMS", "HUM"],
            "source_date": None,
            "title": "Synthetic record",
            "content": "never expose in protected preview",
        }
        value.update(overrides)
        return value

    def test_valid_record_allows_unknown_source_date(self):
        self.assertEqual(validate_archive_record(self.record()), [])

    def test_hum_private_is_hidden_from_general_view_and_preview(self):
        record = self.record(privacy_class="hum-private", title="Private title")
        self.assertFalse(is_visible_in_general_view(record))
        preview = redact_preview(record)
        self.assertTrue(preview["content_hidden"])
        self.assertNotIn("title", preview)
        self.assertNotIn("content", preview)

    def test_unknown_privacy_fails_closed(self):
        record = self.record(privacy_class="unknown")
        self.assertFalse(is_visible_in_general_view(record))
        self.assertFalse(can_export(record))

    def test_private_export_requires_explicit_review(self):
        record = self.record(privacy_class="hum-private", privacy_reviewed=True)
        self.assertFalse(can_export(record))
        self.assertTrue(can_export(record, explicit_private_export=True))

    def test_personal_export_is_not_default(self):
        record = self.record(privacy_class="personal", privacy_reviewed=True)
        self.assertFalse(can_export(record))
        self.assertTrue(can_export(record, explicit_private_export=True))

    def test_memory_requires_scope(self):
        issues = validate_archive_record(self.record(record_type="memory"))
        self.assertIn("memory-scope-required", issues)

    def test_conversation_requires_provider(self):
        issues = validate_archive_record(self.record(record_type="conversation"))
        self.assertIn("conversation-provider-required", issues)

    def test_mailbox_duplicate_ids_are_reported_not_merged(self):
        messages = [
            {"id": "M-1", "original_id": "MSG-1", "direction": "inbound",
             "status": "unread", "source_refs": ["SRC-1"]},
            {"id": "M-2", "original_id": "MSG-1", "direction": "outbound",
             "status": "sent", "source_refs": ["SRC-2"]},
        ]
        result = validate_mailbox_messages(messages)
        self.assertEqual(result["duplicate_original_ids"], ["MSG-1"])
        self.assertFalse(result["merge_performed"])
        self.assertFalse(result["renumber_performed"])

    def test_needs_privacy_review_hides_even_personal_record(self):
        record = self.record(privacy_class="personal", review_status="needs_privacy_review")
        self.assertFalse(is_visible_in_general_view(record))
        self.assertTrue(redact_preview(record)["content_hidden"])


if __name__ == "__main__":
    unittest.main()
