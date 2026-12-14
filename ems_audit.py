#!/usr/bin/env python3
"""EMS audit helpers (Python stdlib only; no network, no Notion API, no secrets).

Two read-only checkers that implement rules already written in the EMS protocol:

1. Mailbox ledger / handoff lint
   Input : the Markdown text of the EMS Agent Mailbox page (as returned by Notion fetch).
   Rules : Protocol s4 (task packet fields), Protocol s6.7 (manual handoff),
           Runbook s4 (handoff record), plus integrity checks (IDs, status, replies, size).

2. Task registry lint
   Input : JSON list of task rows (name, system, status, priority, due, next_action,
           blocker, evidence).  Booleans for next_action/blocker/evidence are enough.
   Rules : EMS OS Governance Standard s2/s3/s7 and the daily load rule (one main result
           plus up to two supporting results).

Usage:
  python3 ems_audit.py mailbox <mailbox.md> [--max-total-kb 500] [--json]
  python3 ems_audit.py tasks   <tasks.json> --today YYYY-MM-DD [--json]

Exit code: 0 when no FAIL-level finding, 1 otherwise.
Findings are labelled FAIL / WARN / INFO.  The tool checks structure, not truth.
"""
import argparse
import datetime as dt
import json
import re
import sys

MSG_HDR = re.compile(r"^### (MSG-\d{8}-\d{3})\s+—\s+(.*)$", re.M)
FIELD = re.compile(r"^(?:- )?<b>([^<:]+):</b>\s*(.*)$", re.M)
MSG_ID = re.compile(r"MSG-\d{8}-\d{3}")

CORE_FIELDS = ["message id", "from", "to", "subject", "status"]
# Extra fields required on assignments (a message addressed to an agent by the coordinator).
ASSIGNMENT_FIELDS = ["requested action", "context / source links"]
VALID_STATUS = {"unread", "read", "replied", "sent", "closed"}


# ----------------------------------------------------------------------------
# Mailbox
# ----------------------------------------------------------------------------
def parse_mailbox(text):
    """Split the mailbox into message dicts, in page order."""
    text = text.replace("\r\n", "\n")
    heads = list(MSG_HDR.finditer(text))
    out = []
    for i, m in enumerate(heads):
        end = heads[i + 1].start() if i + 1 < len(heads) else len(text)
        block = text[m.start():end]
        fields = {}
        for f in FIELD.finditer(block):
            key = f.group(1).strip().lower()
            fields.setdefault(key, f.group(2).strip())
        if "date & time" in fields and "date" not in fields:
            fields["date"] = fields["date & time"]
        out.append({
            "id": m.group(1),
            "title": m.group(2).strip(),
            "fields": fields,
            "bytes": len(block.encode("utf-8")),
            "pos": m.start(),
        })
    return out


def _refs(msg):
    """Message IDs this message explicitly replies to (header fields + 'Re:' title)."""
    refs = set()
    for key in ("reply reference", "in-reply-to"):
        refs.update(MSG_ID.findall(msg["fields"].get(key, "")))
    if msg["title"].lower().startswith("re:"):
        refs.update(MSG_ID.findall(msg["title"]))
    refs.discard(msg["id"])
    return refs


def lint_mailbox(msgs, max_total_kb=500):
    findings = []

    def add(level, code, mid, text):
        findings.append({"level": level, "code": code, "id": mid, "text": text})

    ids = [m["id"] for m in msgs]
    known = set(ids)
    seen = set()
    for m in msgs:
        if m["id"] in seen:
            add("FAIL", "M01", m["id"], "duplicate Message ID")
        seen.add(m["id"])

    # M02: ordering and gaps inside one day
    prev = None
    for m in msgs:
        d, n = m["id"][4:12], int(m["id"][-3:])
        if prev:
            pd, pn = prev
            if d < pd or (d == pd and n <= pn):
                add("WARN", "M02", m["id"], "out of order versus previous message")
            elif d == pd and n != pn + 1:
                add("INFO", "M02", m["id"], "sequence gap inside the same day")
        prev = (d, n)

    # M03: header id equals Message ID field
    for m in msgs:
        fid = m["fields"].get("message id", "")
        if fid and fid != m["id"]:
            add("FAIL", "M03", m["id"], "Message ID field %r differs from heading" % fid)

    # M04: required fields
    for m in msgs:
        miss = [f for f in CORE_FIELDS if f not in m["fields"]]
        if miss:
            add("FAIL", "M04", m["id"], "missing core fields: " + ", ".join(miss))
        frm = m["fields"].get("from", "").lower()
        to = m["fields"].get("to", "").lower()
        is_assignment = frm.startswith("chatgpt") and not m["title"].lower().startswith("re:") \
            and not to.startswith("chatgpt")
        if is_assignment:
            miss = [f for f in ASSIGNMENT_FIELDS if f not in m["fields"]]
            if miss:
                add("WARN", "M04", m["id"], "assignment missing: " + ", ".join(miss))

    # M05 status value vocabulary
    for m in msgs:
        st = m["fields"].get("status", "").split()[0].lower().strip(".,") if m["fields"].get("status") else ""
        if st and st not in VALID_STATUS:
            add("INFO", "M05", m["id"], "non-standard status value %r" % st)

    # M06 dangling replies
    for m in msgs:
        for r in sorted(_refs(m)):
            if r not in known:
                add("WARN", "M06", m["id"], "references %s which is not on the page" % r)

    # M07 stale Unread: a later message replies to it but its Status still says Unread
    answered_by = {}
    for idx, m in enumerate(msgs):
        for r in _refs(m):
            if r in known:
                answered_by.setdefault(r, []).append(idx)
    index = {m["id"]: i for i, m in enumerate(msgs)}
    for m in msgs:
        st = m["fields"].get("status", "").lower()
        later = [j for j in answered_by.get(m["id"], []) if j > index[m["id"]]]
        if st.startswith("unread") and later:
            add("WARN", "M07", m["id"], "Status says Unread but %d later message(s) reply to it" % len(later))

    # M08 messages that nothing replies to (all but the last one)
    for m in msgs[:-1]:
        if m["id"] not in answered_by:
            add("INFO", "M08", m["id"], "no later message replies to this one")

    # M09 size
    total_kb = sum(m["bytes"] for m in msgs) / 1024.0
    if total_kb > max_total_kb:
        add("WARN", "M09", "page", "mailbox body is %.0f KB (> %d KB); long pages are slow or fail to load whole"
            % (total_kb, max_total_kb))
    big = [m for m in msgs if m["bytes"] > 20 * 1024]
    for m in big:
        add("INFO", "M09", m["id"], "message is %.0f KB; link out instead of pasting" % (m["bytes"] / 1024.0))

    # M10 reply-reference misuse: same field used for backward and forward links
    for m in msgs:
        for r in _refs(m):
            if r in index and index[r] > index[m["id"]]:
                add("WARN", "M10", m["id"], "Reply reference points forward to %s" % r)

    summary = {
        "messages": len(msgs),
        "total_kb": round(total_kb, 1),
        "status_counts": _count(m["fields"].get("status", "(none)").split()[0].lower().strip(".,") for m in msgs),
    }
    return findings, summary


def _count(it):
    out = {}
    for x in it:
        out[x] = out.get(x, 0) + 1
    return out


# ----------------------------------------------------------------------------
# Tasks
# ----------------------------------------------------------------------------
STOP = {"and", "the", "for", "before", "with", "from", "into", "pilot"}


def _tokens(name):
    return {t for t in re.findall(r"[a-z0-9]+", name.lower()) if len(t) > 2 and t not in STOP}


def lint_tasks(rows, today):
    findings = []

    def add(level, code, name, text):
        findings.append({"level": level, "code": code, "id": name, "text": text})

    today_d = dt.date.fromisoformat(today)
    p1_active = [r for r in rows if r["priority"] == "P1" and r["status"] == "In progress"]
    if len(p1_active) > 3:
        add("WARN", "T01", "registry",
            "%d P1 tasks are In progress; daily rule is one main + two supporting result(s)" % len(p1_active))
    for r in rows:
        n, st = r["name"], r["status"]
        if st == "In progress" and not r.get("next_action"):
            add("FAIL", "T02", n, "In progress without a Next Action")
        if st == "Done" and not r.get("evidence"):
            add("FAIL", "T03", n, "Done without Evidence URL")
        if st == "In progress" and not r.get("due"):
            add("INFO", "T04", n, "In progress without a Due date")
        if r.get("due") and st != "Done" and dt.date.fromisoformat(r["due"]) < today_d:
            add("WARN", "T05", n, "overdue since %s" % r["due"])
        if st in ("In progress", "Not started") and not r.get("evidence"):
            add("WARN", "T06", n, "no Evidence URL on an open task")
        if st == "Done" and r.get("next_action"):
            add("INFO", "T07", n, "Done task still carries a Next Action")
    # duplicate candidates (Jaccard >= 0.5 on name tokens, open tasks only)
    open_rows = [r for r in rows if r["status"] != "Done"]
    for i in range(len(open_rows)):
        for j in range(i + 1, len(open_rows)):
            a, b = _tokens(open_rows[i]["name"]), _tokens(open_rows[j]["name"])
            if a and b and len(a & b) / float(len(a | b)) >= 0.5:
                add("WARN", "T08", open_rows[i]["name"],
                    "possible duplicate of: " + open_rows[j]["name"])
    summary = {
        "rows": len(rows),
        "by_status": _count(r["status"] for r in rows),
        "by_priority": _count(r["priority"] for r in rows),
        "p1_in_progress": len(p1_active),
    }
    return findings, summary


# ----------------------------------------------------------------------------
def _report(findings, summary, as_json):
    if as_json:
        print(json.dumps({"summary": summary, "findings": findings}, ensure_ascii=False, indent=2))
    else:
        print("SUMMARY", json.dumps(summary, ensure_ascii=False))
        counts = _count(f["level"] for f in findings)
        print("COUNTS", json.dumps(counts))
        for f in findings:
            print("%-4s %-3s %-26s %s" % (f["level"], f["code"], f["id"][:26], f["text"]))
    return 1 if any(f["level"] == "FAIL" for f in findings) else 0


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    m = sub.add_parser("mailbox")
    m.add_argument("path")
    m.add_argument("--max-total-kb", type=int, default=500)
    m.add_argument("--json", action="store_true")
    t = sub.add_parser("tasks")
    t.add_argument("path")
    t.add_argument("--today", required=True)
    t.add_argument("--json", action="store_true")
    a = ap.parse_args(argv)
    if a.cmd == "mailbox":
        text = open(a.path, encoding="utf-8").read()
        msgs = parse_mailbox(text)
        if not msgs:
            print("no messages found", file=sys.stderr)
            return 2
        f, s = lint_mailbox(msgs, a.max_total_kb)
    else:
        rows = json.load(open(a.path, encoding="utf-8"))
        f, s = lint_tasks(rows, a.today)
    return _report(f, s, a.json)


if __name__ == "__main__":
    sys.exit(main())
