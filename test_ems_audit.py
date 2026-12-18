"""Unit tests for ems_audit.py. Expected counts were written by hand BEFORE the first run.
Run: python3 -m unittest -v test_ems_audit
Fixtures are synthetic (no private EMS data)."""
import unittest

import ems_audit as ea

MAILBOX = """# Mailbox

### MSG-20260101-001 — First assignment — ChatGPT to Claude

- <b>Message ID:</b> MSG-20260101-001
- <b>From:</b> ChatGPT
- <b>To:</b> Claude
- <b>Subject:</b> Do X
- <b>Status:</b> Unread
- <b>Requested action:</b> do it
- <b>Context / Source links:</b> none

---

### MSG-20260101-002 — Re: MSG-20260101-001 — done — Claude to ChatGPT

- <b>Message ID:</b> MSG-20260101-002
- <b>From:</b> Claude
- <b>To:</b> ChatGPT
- <b>Subject:</b> Re: X
- <b>Status:</b> Replied
- <b>Reply reference:</b> MSG-20260101-001

---

### MSG-20260101-004 — Second assignment — ChatGPT to Claude

- <b>Message ID:</b> MSG-20260101-004
- <b>From:</b> ChatGPT
- <b>To:</b> Claude
- <b>Subject:</b> Do Y
- <b>Status:</b> Unread

---

### MSG-20260101-005 — Re: ghost — Claude to ChatGPT

- <b>Message ID:</b> MSG-20260101-009
- <b>From:</b> Claude
- <b>To:</b> ChatGPT
- <b>Status:</b> Sent
- <b>Reply reference:</b> MSG-20251231-001
"""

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


class MailboxTests(unittest.TestCase):
    def setUp(self):
        self.msgs = ea.parse_mailbox(MAILBOX)
        self.findings, self.summary = ea.lint_mailbox(self.msgs, max_total_kb=500)

    def codes(self, code, level=None):
        return [f for f in self.findings if f["code"] == code and (level is None or f["level"] == level)]

    def test_parse_count_and_ids(self):
        self.assertEqual([m["id"] for m in self.msgs],
                         ["MSG-20260101-001", "MSG-20260101-002", "MSG-20260101-004", "MSG-20260101-005"])

    def test_status_counts(self):
        self.assertEqual(self.summary["status_counts"], {"unread": 2, "replied": 1, "sent": 1})

    def test_m02_gap_and_order(self):
        # 002 -> 004 is a gap; 004 -> 005 fine
        gaps = self.codes("M02", "INFO")
        self.assertEqual([g["id"] for g in gaps], ["MSG-20260101-004"])

    def test_m03_id_mismatch(self):
        self.assertEqual([f["id"] for f in self.codes("M03")], ["MSG-20260101-005"])

    def test_m04_missing_fields(self):
        core = [f for f in self.codes("M04", "FAIL")]
        # 004 lacks nothing core? it has id,from,to,subject,status -> OK; 005 lacks subject
        self.assertEqual([f["id"] for f in core], ["MSG-20260101-005"])
        warn = self.codes("M04", "WARN")
        # 004 is an assignment missing both extra fields; 001 has them
        self.assertEqual([f["id"] for f in warn], ["MSG-20260101-004"])

    def test_m06_dangling(self):
        self.assertEqual([f["id"] for f in self.codes("M06")], ["MSG-20260101-005"])

    def test_m07_stale_unread(self):
        self.assertEqual([f["id"] for f in self.codes("M07")], ["MSG-20260101-001"])

    def test_m08_unanswered(self):
        # 002 and 004 have no replies; 001 is answered; last message excluded
        self.assertEqual(sorted(f["id"] for f in self.codes("M08")),
                         ["MSG-20260101-002", "MSG-20260101-004"])

    def test_non_list_field_is_still_parsed(self):
        blk = "### MSG-20260102-001 — X — ChatGPT to Claude\n\n- <b>Message ID:</b> MSG-20260102-001\n<b>Status:</b> Unread\n"
        m = ea.parse_mailbox(blk)[0]
        self.assertEqual(m["fields"]["status"], "Unread")

    def test_size_rule(self):
        f, _ = ea.lint_mailbox(self.msgs, max_total_kb=0)
        self.assertTrue([x for x in f if x["code"] == "M09" and x["id"] == "page"])

    def test_duplicate_ids(self):
        dup = MAILBOX + "\n### MSG-20260101-001 — Again — ChatGPT to Claude\n\n- <b>Message ID:</b> MSG-20260101-001\n"
        f, _ = ea.lint_mailbox(ea.parse_mailbox(dup))
        self.assertEqual(len([x for x in f if x["code"] == "M01"]), 1)

    def test_exit_code_fail_on_fail_level(self):
        self.assertEqual(ea._report(self.findings, self.summary, False), 1)


class TaskTests(unittest.TestCase):
    def setUp(self):
        self.findings, self.summary = ea.lint_tasks(ROWS, "2026-06-01")

    def ids(self, code):
        return [f["id"] for f in self.findings if f["code"] == code]

    def test_summary(self):
        self.assertEqual(self.summary["by_status"], {"In progress": 3, "Done": 1})
        self.assertEqual(self.summary["p1_in_progress"], 1)

    def test_t02_next_action(self):
        self.assertEqual(self.ids("T02"), ["Close the audit"])

    def test_t03_done_without_evidence(self):
        self.assertEqual(self.ids("T03"), ["Old dashboard"])

    def test_t04_no_due(self):
        self.assertEqual(sorted(self.ids("T04")), ["Close the audit", "Local raisin retail pilot Cairo"])

    def test_t05_overdue(self):
        self.assertEqual(self.ids("T05"), ["Pilot local raisin retail test Cairo"])

    def test_t06_open_without_evidence(self):
        self.assertEqual(self.ids("T06"), ["Close the audit"])

    def test_t08_duplicates(self):
        self.assertEqual(self.ids("T08"), ["Local raisin retail pilot Cairo"])

    def test_t08_stopwords_do_not_hide_duplicates(self):
        rows = [dict(ROWS[0], name="Local raisin retail test, Cairo and Giza"),
                dict(ROWS[0], name="Raisin retail test Cairo Giza before Ramadan local")]
        f, _ = ea.lint_tasks(rows, "2026-06-01")
        self.assertEqual(len([x for x in f if x["code"] == "T08"]), 1)

    def test_t01_p1_load(self):
        many = [dict(ROWS[2], name="P1 task %d" % i) for i in range(4)]
        f, _ = ea.lint_tasks(many, "2026-06-01")
        self.assertTrue([x for x in f if x["code"] == "T01"])

    def test_no_findings_when_clean(self):
        clean = [{"name": "Ship thing", "system": "OS", "status": "In progress", "priority": "P2",
                  "due": "2026-12-01", "next_action": True, "blocker": False, "evidence": True}]
        f, _ = ea.lint_tasks(clean, "2026-06-01")
        self.assertEqual(f, [])


if __name__ == "__main__":
    unittest.main()
