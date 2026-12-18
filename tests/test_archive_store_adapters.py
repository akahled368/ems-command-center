import unittest

from tools.archive_store.adapters import ADAPTERS, get_adapter


class ArchiveAdapterContractTests(unittest.TestCase):
    def test_expected_first_class_adapters_exist(self):
        self.assertEqual(
            set(ADAPTERS),
            {"chatgpt_conversation", "chatgpt_memory", "mailbox_message"},
        )

    def test_chatgpt_conversation_normalizes_to_pending_draft(self):
        adapter = get_adapter("chatgpt_conversation")
        draft = adapter.normalize({"conversation_id": "C-1", "title": "Synthetic", "message_refs": ["M-1"]})
        self.assertEqual(draft["record_type"], "conversation")
        self.assertEqual(draft["review_status"], "pending")
        self.assertTrue(draft["synthetic"])

    def test_memory_defaults_to_privacy_review(self):
        draft = get_adapter("chatgpt_memory").normalize({"memory_id": "MEM-1"})
        self.assertEqual(draft["review_status"], "needs_privacy_review")
        self.assertEqual(draft["privacy_class"], "unknown")

    def test_mailbox_is_first_class(self):
        draft = get_adapter("mailbox_message").normalize({
            "original_id": "MSG-1", "direction": "inbound", "status": "unread"
        })
        self.assertEqual(draft["provider"], "mailbox")
        self.assertEqual(draft["record_type"], "message")

    def test_preview_never_includes_content(self):
        preview = get_adapter("chatgpt_conversation").preview({
            "conversation_id": "C-1", "content": "synthetic secret"
        })
        self.assertFalse(preview["content_included"])
        self.assertNotIn("content", preview)

    def test_contract_exposes_no_apply_or_persist_operation(self):
        for adapter in ADAPTERS.values():
            self.assertFalse(hasattr(adapter, "apply"))
            self.assertFalse(hasattr(adapter, "persist"))

    def test_unknown_adapter_fails_closed(self):
        with self.assertRaisesRegex(ValueError, "unsupported-source-type"):
            get_adapter("historical_agent_report")


if __name__ == "__main__":
    unittest.main()
