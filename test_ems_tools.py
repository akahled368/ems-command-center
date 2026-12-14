"""Tests for ems_tools.py. Expected values were written by hand BEFORE the first run.
Synthetic fixtures only (no private EMS data). Run: python3 -m unittest -v test_ems_tools"""
import json
import os
import shutil
import tempfile
import unittest

import ems_audit as ea
import ems_tools as et


def msg(mid, frm, to, subject, extra="", title=None, heading_id=None):
    return ("### %s — %s — x\n\n- <b>Message ID:</b> %s\n- <b>From:</b> %s\n- <b>To:</b> %s\n"
            "- <b>Subject:</b> %s\n- <b>Status:</b> Unread\n%s\n---\n\n") % (
        heading_id or mid, title or subject, mid, frm, to, subject, extra)


ASSIGN = "- <b>Requested action:</b> do it\n- <b>Context / Source links:</b> none\n"
# order matters: the LAST heading is a duplicate 002, so naive 'last+1' would give 003 (a collision)
MB = ("# Mailbox\n\n"
      + msg("MSG-20260101-001", "ChatGPT", "Claude", "Do X", ASSIGN)
      + msg("MSG-20260101-002", "Claude", "ChatGPT", "Re: X", "- <b>In-Reply-To:</b> MSG-20260101-001\n", title="Re: MSG-20260101-001")
      + msg("MSG-20260101-003", "ChatGPT", "Gemini", "Do Z", ASSIGN)
      + msg("MSG-20260101-002", "ChatGPT", "Grok", "Do Y", ASSIGN))

ROWS = [
    {"name": "Local raisin retail pilot Cairo", "system": "BUS", "status": "In progress", "priority": "P2",
     "due": "", "next_action": True, "blocker": True, "evidence": True},
    {"name": "Pilot local raisin retail test Cairo", "system": "BUS", "status": "In progress", "priority": "P2",
     "due": "2026-01-01", "next_action": True, "blocker": False, "evidence": True},
    {"name": "Close the audit", "system": "OS", "status": "In progress", "priority": "P1",
     "due": "", "next_action": False, "blocker": False, "evidence": False},
    {"name": "Old dashboard", "system": "ALL", "status": "Done", "priority": "P1",
     "due": "", "next_action": False, "blocker": False, "evidence": False},
]


class NextIdTests(unittest.TestCase):
    def setUp(self):
        self.msgs = ea.parse_mailbox(MB)

    def test_uses_max_not_last_heading(self):
        self.assertEqual(et.next_id(self.msgs, "20260101"), "MSG-20260101-004")

    def test_new_day_starts_at_001(self):
        self.assertEqual(et.next_id(self.msgs, "20260102"), "MSG-20260102-001")

    def test_overflow_is_an_error(self):
        big = ea.parse_mailbox(msg("MSG-20260103-999", "a", "b", "s"))
        with self.assertRaises(ValueError):
            et.next_id(big, "20260103")


class DraftTests(unittest.TestCase):
    def setUp(self):
        self.msgs = ea.parse_mailbox(MB)

    def fails(self, text):
        return [t for l, t in et.check_draft(self.msgs, text) if l == "FAIL"]

    def warns(self, text):
        return [t for l, t in et.check_draft(self.msgs, text) if l == "WARN"]

    def reply(self, mid="MSG-20260101-004", to_ref="MSG-20260101-001", extra=None):
        return msg(mid, "Claude", "ChatGPT", "Re: X",
                   extra if extra is not None else "- <b>In-Reply-To:</b> %s\n" % to_ref, title="Re: " + to_ref)

    def test_good_reply_has_no_fail(self):
        self.assertEqual(self.fails(self.reply()), [])

    def test_collision_is_blocked_and_suggests_next(self):
        f = self.fails(self.reply(mid="MSG-20260101-003"))
        self.assertEqual(len(f), 1)
        self.assertIn("already used", f[0])
        self.assertIn("MSG-20260101-004", f[0])

    def test_ghost_reference_blocked(self):
        f = self.fails(self.reply(to_ref="MSG-20251231-009"))
        self.assertEqual(len(f), 1)
        self.assertIn("not on the page", f[0])

    def test_ambiguous_reference_is_warning_not_fail(self):
        d = self.reply(to_ref="MSG-20260101-002")
        self.assertEqual(self.fails(d), [])
        self.assertEqual(len(self.warns(d)), 1)

    def test_missing_subject_blocked(self):
        d = self.reply().replace("- <b>Subject:</b> Re: X\n", "")
        self.assertEqual(self.fails(d), ["missing field: subject"])

    def test_heading_field_mismatch_blocked(self):
        d = msg("MSG-20260101-004", "Claude", "ChatGPT", "Re: X", "- <b>In-Reply-To:</b> MSG-20260101-001\n",
                title="Re: MSG-20260101-001", heading_id="MSG-20260101-005")
        f = self.fails(d)
        self.assertEqual(len(f), 1)
        self.assertIn("differs from heading", f[0])

    def test_two_messages_in_one_draft_blocked(self):
        d = self.reply() + self.reply(mid="MSG-20260101-005")
        self.assertIn("exactly one", self.fails(d)[0])

    def test_re_without_reference_blocked(self):
        d = msg("MSG-20260101-004", "Claude", "ChatGPT", "Re: X", "", title="Re: something")
        self.assertEqual(self.fails(d), ["title says Re: but no In-Reply-To / Reply reference ID"])

    def test_id_in_title_counts_as_reference(self):
        # by design (same rule as the audit lint): 'Re: MSG-...' in the heading is a valid reference
        d = self.reply(extra="")
        self.assertEqual(self.fails(d), [])

    def test_assignment_missing_fields_blocked(self):
        d = msg("MSG-20260101-004", "ChatGPT", "Claude", "New job")
        self.assertEqual(sorted(self.fails(d)),
                         ["assignment missing field: context / source links",
                          "assignment missing field: requested action"])

    def test_empty_draft_blocked(self):
        self.assertEqual(len(self.fails("")), 1)


class ThreadTests(unittest.TestCase):
    def setUp(self):
        self.t = et.threads(ea.parse_mailbox(MB))

    def test_counts(self):
        self.assertEqual(self.t["messages"], 4)
        self.assertEqual(self.t["answered"], 1)
        self.assertEqual(self.t["duplicate_ids"], ["MSG-20260101-002"])

    def test_open_items(self):
        ob = self.t["open_by_recipient"]
        self.assertEqual(sorted(ob), ["chatgpt", "gemini", "grok"])
        self.assertEqual([i["id"] for i in ob["chatgpt"]], ["MSG-20260101-002"])
        self.assertEqual([i["id"] for i in ob["gemini"]], ["MSG-20260101-003"])
        self.assertFalse(ob["gemini"][0]["ambiguous_id"])
        self.assertTrue(ob["grok"][0]["ambiguous_id"])

    def test_stale_unread_header_does_not_matter(self):
        # message 001 says Unread but is answered; it must NOT be listed as waiting for Claude
        self.assertNotIn("claude", self.t["open_by_recipient"])

    def test_reply_is_also_pending_for_its_recipient(self):
        # Claude's reply closes ChatGPT's assignment to Claude, but now awaits
        # ChatGPT review as a new inbound message.
        item = self.t["open_by_recipient"]["chatgpt"][0]
        self.assertEqual(item["id"], "MSG-20260101-002")
        self.assertEqual(item["from"], "claude")

    def test_report_with_context_reference_is_pending_for_recipient(self):
        mb = (msg("MSG-20260107-001", "ChatGPT", "Grok", "Research assignment", ASSIGN)
              + msg("MSG-20260107-002", "Grok", "ChatGPT", "Independent findings",
                    "- <b>Reply reference:</b> MSG-20260107-001\n"))
        t = et.threads(ea.parse_mailbox(mb))
        self.assertNotIn("grok", t["open_by_recipient"])
        self.assertEqual(t["open_by_recipient"]["chatgpt"][0]["id"], "MSG-20260107-002")
        self.assertEqual(t["answered"], 1)

    def test_duplicate_target_does_not_hide_inbound_report(self):
        mb = (msg("MSG-20260108-001", "ChatGPT", "Claude", "Job A", ASSIGN)
              + msg("MSG-20260108-001", "ChatGPT", "Grok", "Job B", ASSIGN)
              + msg("MSG-20260108-002", "Grok", "ChatGPT", "Report citing duplicate",
                    "- <b>Reply reference:</b> MSG-20260108-001\n"))
        t = et.threads(ea.parse_mailbox(mb))
        self.assertEqual(t["answered"], 0)
        self.assertEqual(sorted(t["open_by_recipient"]), ["chatgpt", "claude", "grok"])
        self.assertEqual(t["open_by_recipient"]["chatgpt"][0]["id"], "MSG-20260108-002")


class AmbiguousReplyTests(unittest.TestCase):
    def test_reply_to_duplicated_id_does_not_hide_either_request(self):
        mb = (msg("MSG-20260105-001", "ChatGPT", "Claude", "Job A", ASSIGN)
              + msg("MSG-20260105-001", "ChatGPT", "Grok", "Job B", ASSIGN)
              + msg("MSG-20260105-002", "Claude", "ChatGPT", "Re: A", "- <b>In-Reply-To:</b> MSG-20260105-001\n",
                    title="Re: MSG-20260105-001"))
        t = et.threads(ea.parse_mailbox(mb))
        self.assertEqual(t["answered"], 0)
        self.assertEqual(sorted(t["open_by_recipient"]), ["chatgpt", "claude", "grok"])
        self.assertTrue(t["open_by_recipient"]["grok"][0]["ambiguous_id"])
        self.assertEqual(t["open_by_recipient"]["chatgpt"][0]["id"], "MSG-20260105-002")


class BackupTests(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.mkdtemp()
        self.a = os.path.join(self.d, "mailbox.md")
        self.b = os.path.join(self.d, "tasks.json")
        open(self.a, "w").write(MB)
        open(self.b, "w").write(json.dumps(ROWS))
        self.out = os.path.join(self.d, "bk")
        os.makedirs(self.out)

    def tearDown(self):
        shutil.rmtree(self.d)

    def test_roundtrip_intact(self):
        man = et.backup([self.a, self.b], self.out, stamp="T1")
        self.assertEqual(et.verify(man), [])

    def test_altered_file_detected(self):
        man = et.backup([self.a, self.b], self.out, stamp="T1")
        open(os.path.join(os.path.dirname(man), "tasks.json"), "a").write(" ")
        self.assertEqual(et.verify(man), ["ALTERED tasks.json"])

    def test_missing_file_detected(self):
        man = et.backup([self.a, self.b], self.out, stamp="T1")
        os.remove(os.path.join(os.path.dirname(man), "mailbox.md"))
        self.assertEqual(et.verify(man), ["MISSING mailbox.md"])

    def test_never_overwrites_existing_backup(self):
        et.backup([self.a, self.b], self.out, stamp="T1")
        with self.assertRaises(FileExistsError):
            et.backup([self.a, self.b], self.out, stamp="T1")

    def test_missing_source_leaves_no_partial_backup(self):
        with self.assertRaises(FileNotFoundError):
            et.backup([self.a, os.path.join(self.d, "nope.json")], self.out, stamp="T2")
        self.assertFalse(os.path.exists(os.path.join(self.out, "ems-backup-T2")))

    def test_original_is_untouched(self):
        et.backup([self.a, self.b], self.out, stamp="T1")
        self.assertEqual(open(self.a).read(), MB)


class CommandCenterTests(unittest.TestCase):
    def setUp(self):
        self.msgs = ea.parse_mailbox(MB)

    def test_view_numbers(self):
        v = et.build_view(ROWS, self.msgs, "2026-06-01")
        self.assertEqual([r["name"] for r in v["p1_open"]], ["Close the audit"])
        self.assertEqual([r["name"] for r in v["overdue"]], ["Pilot local raisin retail test Cairo"])
        self.assertEqual(len(v["in_progress_no_due"]), 2)
        self.assertEqual(v["duplicate_ids"], ["MSG-20260101-002"])

    def test_html_escapes_untrusted_text(self):
        rows = [dict(ROWS[2], name="<script>alert(1)</script>")]
        h = et.render_html(et.build_view(rows, self.msgs, "2026-06-01"))
        self.assertNotIn("<script>alert", h)
        self.assertIn("&lt;script&gt;", h)

    def test_html_is_self_contained_and_mobile_ready(self):
        h = et.render_html(et.build_view(ROWS, self.msgs, "2026-06-01"))
        self.assertIn("width=device-width", h)
        self.assertNotIn("http://", h)
        self.assertNotIn("https://", h)
        self.assertNotIn("<script", h)

    def test_arabic_text_survives_round_trip(self):
        d = tempfile.mkdtemp()
        try:
            mb, tk, out = (os.path.join(d, n) for n in ("m.md", "t.json", "o.html"))
            with open(mb, "w", encoding="utf-8") as f:
                f.write(MB.replace("Do Z", "مراجعة منهج الاقتصاد الجزئي"))
            with open(tk, "w", encoding="utf-8") as f:
                json.dump([dict(ROWS[2], name="مذاكرة الاقتصاد القياسي")], f, ensure_ascii=False)
            self.assertEqual(et.main(["command-center", "--tasks", tk, "--mailbox", mb,
                                      "--today", "2026-06-01", "--out", out]), 0)
            h = open(out, encoding="utf-8").read()
            self.assertIn("مذاكرة الاقتصاد القياسي", h)
            self.assertIn("مراجعة منهج الاقتصاد الجزئي", h)
        finally:
            shutil.rmtree(d)

    def test_empty_inputs_still_render(self):
        h = et.render_html(et.build_view([], self.msgs, "2026-06-01"))
        self.assertIn("Nothing overdue.", h)


class CliTests(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.mkdtemp()
        self.mb = os.path.join(self.d, "m.md")
        open(self.mb, "w").write(MB)

    def tearDown(self):
        shutil.rmtree(self.d)

    def test_next_id_cli(self):
        self.assertEqual(et.main(["next-id", "--mailbox", self.mb, "--date", "20260101"]), 0)

    def test_check_draft_exit_codes(self):
        bad = os.path.join(self.d, "bad.md")
        good = os.path.join(self.d, "good.md")
        open(bad, "w").write(msg("MSG-20260101-003", "Claude", "ChatGPT", "Re: X",
                                 "- <b>In-Reply-To:</b> MSG-20260101-001\n", title="Re: MSG-20260101-001"))
        open(good, "w").write(msg("MSG-20260101-004", "Claude", "ChatGPT", "Re: X",
                                  "- <b>In-Reply-To:</b> MSG-20260101-001\n", title="Re: MSG-20260101-001"))
        self.assertEqual(et.main(["check-draft", "--mailbox", self.mb, "--draft", bad]), 1)
        self.assertEqual(et.main(["check-draft", "--mailbox", self.mb, "--draft", good]), 0)

    def test_garbage_mailbox_is_exit_2(self):
        g = os.path.join(self.d, "g.md")
        open(g, "w").write("nothing useful here")
        self.assertEqual(et.main(["next-id", "--mailbox", g]), 2)

    def test_missing_file_is_exit_2(self):
        self.assertEqual(et.main(["threads", "--mailbox", os.path.join(self.d, "none.md")]), 2)

    def test_bad_tasks_json_is_exit_2(self):
        t = os.path.join(self.d, "t.json")
        open(t, "w").write("{not json")
        self.assertEqual(et.main(["command-center", "--tasks", t, "--mailbox", self.mb,
                                  "--today", "2026-06-01", "--out", os.path.join(self.d, "o.html")]), 2)


if __name__ == "__main__":
    unittest.main()
