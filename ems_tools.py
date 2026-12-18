#!/usr/bin/env python3
"""EMS Handoff Guard + Command Center (Python stdlib only; offline; no secrets).

Built on ems_audit.py. Works on TEXT FILES you export/paste from Notion; it never
talks to Notion, so it cannot change anything there.

Commands
  next-id     --mailbox M [--date YYYYMMDD]            print the next free Message ID
  check-draft --mailbox M --draft D                    validate a message BEFORE you post it
  threads     --mailbox M [--json]                     who is waiting for whom (status derived from replies)
  backup      --mailbox M --tasks T --outdir DIR       timestamped copy + SHA-256 manifest
  verify      --manifest FILE                          detect missing / altered backup files
  command-center --tasks T --mailbox M --today D --out index.html [--json]

Exit codes: 0 ok, 1 problem found (check-draft / verify), 2 bad input.
"""
import argparse
import datetime as dt
import hashlib
import html
import json
import os
import re
import shutil
import sys

import ems_audit as ea

AGENTS = ("chatgpt", "claude", "gemini", "genspark", "grok", "owner")


# ---------------------------------------------------------------- helpers
def _who(text):
    m = re.search(r"[a-z]+", (text or "").lower())
    return m.group(0) if m else ""


def _id_counts(msgs):
    c = {}
    for m in msgs:
        c[m["id"]] = c.get(m["id"], 0) + 1
    return c


def _is_reply(m):
    """Whether this message is explicitly formatted as a reply.

    A reference alone is NOT enough: reports and status updates may cite an
    earlier assignment while still requiring review by their recipient.
    This helper is retained for draft/UI semantics; thread closure is derived
    separately from later messages referencing this message.
    """
    subject = m["fields"].get("subject", "")
    return m["title"].lower().startswith("re:") or subject.lower().startswith("re:")


# ---------------------------------------------------------------- next id
def next_id(msgs, date):
    """Next free ID for `date` (YYYYMMDD). Uses the MAX number seen, not the last heading,
    so duplicates or out-of-order entries cannot cause a collision."""
    nums = [int(m["id"][-3:]) for m in msgs if m["id"][4:12] == date]
    n = (max(nums) if nums else 0) + 1
    if n > 999:
        raise ValueError("more than 999 messages on %s" % date)
    return "MSG-%s-%03d" % (date, n)


# ---------------------------------------------------------------- draft check
def check_draft(msgs, draft_text):
    """Return a list of (level, text). Any FAIL means: do not post yet."""
    out = []
    parsed = ea.parse_mailbox(draft_text)
    if len(parsed) != 1:
        return [("FAIL", "draft must contain exactly one '### MSG-YYYYMMDD-NNN — title' heading (found %d)" % len(parsed))]
    d = parsed[0]
    counts = _id_counts(msgs)
    if counts.get(d["id"], 0):
        out.append(("FAIL", "ID %s is already used %d time(s) on the page; next free is %s"
                    % (d["id"], counts[d["id"]], next_id(msgs, d["id"][4:12]))))
    fid = d["fields"].get("message id", "")
    if not fid:
        out.append(("FAIL", "missing field: Message ID"))
    elif fid != d["id"]:
        out.append(("FAIL", "Message ID field %s differs from heading %s" % (fid, d["id"])))
    for f in ea.CORE_FIELDS:
        if f not in d["fields"] and not (f == "message id"):
            out.append(("FAIL", "missing field: " + f))
    st = d["fields"].get("status", "").split()[0].lower().strip(".,") if d["fields"].get("status") else ""
    if st and st not in ea.VALID_STATUS:
        out.append(("WARN", "non-standard status %r" % st))
    frm, to = _who(d["fields"].get("from")), _who(d["fields"].get("to"))
    if frm and to and frm == to:
        out.append(("WARN", "From and To are the same party"))
    refs = ea._refs(d)
    if d["title"].lower().startswith("re:") and not refs:
        out.append(("FAIL", "title says Re: but no In-Reply-To / Reply reference ID"))
    for r in sorted(refs):
        if r not in counts:
            out.append(("FAIL", "replies to %s which is not on the page" % r))
        elif counts[r] > 1:
            out.append(("WARN", "reply target %s exists %d times (ambiguous); name the sender and subject in the reply" % (r, counts[r])))
    is_assignment = not d["title"].lower().startswith("re:") and frm == "chatgpt" and to != "chatgpt"
    if is_assignment:
        for f in ea.ASSIGNMENT_FIELDS:
            if f not in d["fields"]:
                out.append(("FAIL", "assignment missing field: " + f))
    if d["bytes"] > 20 * 1024:
        out.append(("WARN", "draft is %.0f KB; link to a page instead of pasting" % (d["bytes"] / 1024.0)))
    return out


# ---------------------------------------------------------------- threads
def threads(msgs):
    """Derive status from replies. Returns dict with open items per recipient and ambiguity list."""
    counts = _id_counts(msgs)
    index = {}
    for i, m in enumerate(msgs):
        index.setdefault(m["id"], []).append(i)
    answered = set()
    for i, m in enumerate(msgs):
        for r in ea._refs(m):
            targets = [j for j in index.get(r, []) if j < i]
            if len(index.get(r, [])) == 1 and targets:
                answered.add(targets[0])
            # if the ID is duplicated we cannot know which message was answered:
            # leave all of them open (flagged as ambiguous) rather than hide a real request
    open_by = {}
    for i, m in enumerate(msgs):
        # Every un-answered message is a pending item for its recipient,
        # including a reply/report that itself needs review. A reply can close
        # its referenced parent AND still be open as a new inbound handoff.
        if i in answered:
            continue
        to = _who(m["fields"].get("to"))
        if not to:
            continue
        open_by.setdefault(to, []).append({
            "id": m["id"], "subject": m["fields"].get("subject") or m["title"],
            "from": _who(m["fields"].get("from")), "ambiguous_id": counts[m["id"]] > 1,
        })
    return {
        "messages": len(msgs),
        "answered": len(answered),
        "open_by_recipient": open_by,
        "duplicate_ids": sorted(k for k, v in counts.items() if v > 1),
    }


# ---------------------------------------------------------------- backup
def _sha(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for b in iter(lambda: f.read(65536), b""):
            h.update(b)
    return h.hexdigest()


def backup(paths, outdir, stamp=None):
    stamp = stamp or dt.datetime.now().strftime("%Y%m%d-%H%M%S")
    dest = os.path.join(outdir, "ems-backup-" + stamp)
    if os.path.exists(dest):
        raise FileExistsError("backup folder already exists (never overwritten): " + dest)
    os.makedirs(dest)
    files = {}
    for p in paths:
        if not os.path.isfile(p):
            shutil.rmtree(dest)
            raise FileNotFoundError("cannot back up missing file: " + p)
        name = os.path.basename(p)
        shutil.copy2(p, os.path.join(dest, name))
        files[name] = {"sha256": _sha(os.path.join(dest, name)), "bytes": os.path.getsize(p)}
    man = os.path.join(dest, "MANIFEST.json")
    with open(man, "w", encoding="utf-8") as f:
        json.dump({"created": stamp, "files": files}, f, indent=2)
    return man


def verify(manifest):
    base = os.path.dirname(manifest)
    data = json.load(open(manifest, encoding="utf-8"))
    problems = []
    for name, meta in data["files"].items():
        p = os.path.join(base, name)
        if not os.path.isfile(p):
            problems.append("MISSING " + name)
        elif _sha(p) != meta["sha256"]:
            problems.append("ALTERED " + name)
    return problems


# ---------------------------------------------------------------- command center
CSS = """
:root{--bg:#f6f7f9;--card:#fff;--ink:#14181f;--mut:#5b6573;--line:#dde1e7;--bad:#b42318;--warn:#b54708;--ok:#067647;--acc:#1d4ed8}
@media (prefers-color-scheme:dark){:root{--bg:#0e1116;--card:#171b22;--ink:#e8ebf0;--mut:#9aa4b2;--line:#2a313c;--bad:#f97066;--warn:#fdb022;--ok:#47cd89;--acc:#7aa2ff}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.45 system-ui,-apple-system,Segoe UI,sans-serif}
main{max-width:720px;margin:0 auto;padding:16px}h1{font-size:1.25rem;margin:.2rem 0}h2{font-size:1rem;margin:0 0 .5rem}
.sub{color:var(--mut);font-size:.85rem;margin-bottom:12px}.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin:0 0 12px}
ul{list-style:none;margin:0;padding:0}li{padding:8px 0;border-top:1px solid var(--line)}li:first-child{border-top:0}
.tag{display:inline-block;font-size:.72rem;border:1px solid var(--line);border-radius:999px;padding:1px 8px;margin-right:6px;color:var(--mut)}
.bad{color:var(--bad);border-color:var(--bad)}.warn{color:var(--warn);border-color:var(--warn)}.ok{color:var(--ok);border-color:var(--ok)}
.empty{color:var(--mut)}.big{font-size:1.6rem;font-weight:700}.row{display:flex;gap:12px;flex-wrap:wrap}.row .card{flex:1 1 140px;margin:0}
"""


def build_view(task_rows, msgs, today):
    tf, ts = ea.lint_tasks(task_rows, today)
    mf, ms = ea.lint_mailbox(msgs)
    th = threads(msgs)
    today_d = dt.date.fromisoformat(today)
    open_rows = [r for r in task_rows if r["status"] in ("In progress", "Not started")]
    p1 = [r for r in open_rows if r["priority"] == "P1"]
    overdue = [r for r in open_rows if r.get("due") and dt.date.fromisoformat(r["due"]) < today_d]
    due_soon = [r for r in open_rows if r.get("due") and 0 <= (dt.date.fromisoformat(r["due"]) - today_d).days <= 3]
    blocked = [r for r in open_rows if r.get("blocker")]
    nodue = [r for r in task_rows if r["status"] == "In progress" and not r.get("due")]
    return {
        "today": today,
        "p1_open": p1, "overdue": overdue, "due_soon": due_soon, "blocked_count": len(blocked),
        "in_progress_no_due": nodue, "open_handoffs": th["open_by_recipient"],
        "duplicate_ids": th["duplicate_ids"],
        "task_findings": tf, "mailbox_findings": mf,
        "p1_in_progress": ts["p1_in_progress"],
        "counts": {"tasks_open": len(open_rows), "mail_fail": sum(1 for f in mf if f["level"] == "FAIL"),
                   "mail_warn": sum(1 for f in mf if f["level"] == "WARN"),
                   "task_warn": sum(1 for f in tf if f["level"] == "WARN"),
                   "task_fail": sum(1 for f in tf if f["level"] == "FAIL")},
    }


def render_html(v):
    e = html.escape

    def li_task(r, extra=""):
        due = r.get("due") or "no due date"
        return "<li><b>%s</b><br><span class='tag'>%s</span><span class='tag'>%s</span><span class='tag %s'>%s</span>%s</li>" % (
            e(r["name"]), e(r["priority"]), e(r["system"]),
            "bad" if extra == "overdue" else "", e(due), "")

    def block(title, rows, extra="", empty="Nothing here."):
        body = "".join(li_task(r, extra) for r in rows) or "<li class='empty'>%s</li>" % e(empty)
        return "<section class='card'><h2>%s (%d)</h2><ul>%s</ul></section>" % (e(title), len(rows), body)

    c = v["counts"]
    cards = ("<div class='row'><div class='card'><div class='big'>%d</div>open tasks</div>"
             "<div class='card'><div class='big %s'>%d</div>P1 in progress<br><span class='sub'>rule: 1 main + 2 supporting</span></div>"
             "<div class='card'><div class='big %s'>%d</div>overdue</div></div>") % (
        c["tasks_open"], "bad" if v["p1_in_progress"] > 3 else "", v["p1_in_progress"],
        "bad" if v["overdue"] else "ok", len(v["overdue"]))
    hand = ""
    for who, items in sorted(v["open_handoffs"].items()):
        lis = "".join("<li><span class='tag'>%s</span><span class='tag'>from %s</span>%s%s</li>" % (
            e(i["id"]), e(i["from"]), e(i["subject"]),
            " <span class='tag bad'>duplicate ID</span>" if i["ambiguous_id"] else "") for i in items)
        hand += "<section class='card'><h2>Waiting for %s (%d)</h2><ul>%s</ul></section>" % (e(who.capitalize()), len(items), lis)
    if not hand:
        hand = "<section class='card'><h2>Handoffs</h2><p class='empty'>No unanswered handoffs.</p></section>"
    health = "<li>Mailbox: %d FAIL, %d WARN</li><li>Tasks: %d FAIL, %d WARN</li>" % (
        c["mail_fail"], c["mail_warn"], c["task_fail"], c["task_warn"])
    if v["duplicate_ids"]:
        health += "<li class='bad'>Duplicate message IDs: %s</li>" % e(", ".join(v["duplicate_ids"]))
    health += "<li>%d In-progress task(s) have no due date</li>" % len(v["in_progress_no_due"])
    page = ("<!doctype html><html lang='en'><head><meta charset='utf-8'>"
            "<meta name='viewport' content='width=device-width,initial-scale=1'>"
            "<title>EMS Command Center</title><style>%s</style></head><body><main>"
            "<h1>EMS Command Center</h1><div class='sub'>Snapshot of %s. Built from exported text; "
            "not live. Open Notion for the source of truth.</div>%s%s%s%s%s"
            "<section class='card'><h2>Health</h2><ul>%s</ul></section></main></body></html>") % (
        CSS, e(v["today"]), cards,
        block("P1 open: choose ONE main result", v["p1_open"]),
        block("Overdue", v["overdue"], "overdue", "Nothing overdue."),
        block("Due in 3 days", v["due_soon"], "", "Nothing due soon."),
        hand, health)
    return page


# ---------------------------------------------------------------- cli
def _read(p):
    with open(p, encoding="utf-8") as f:
        return f.read()


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    a = sub.add_parser("next-id"); a.add_argument("--mailbox", required=True); a.add_argument("--date")
    a = sub.add_parser("check-draft"); a.add_argument("--mailbox", required=True); a.add_argument("--draft", required=True)
    a = sub.add_parser("threads"); a.add_argument("--mailbox", required=True); a.add_argument("--json", action="store_true")
    a = sub.add_parser("backup"); a.add_argument("--mailbox", required=True); a.add_argument("--tasks", required=True); a.add_argument("--outdir", required=True)
    a = sub.add_parser("verify"); a.add_argument("--manifest", required=True)
    a = sub.add_parser("command-center")
    a.add_argument("--tasks", required=True); a.add_argument("--mailbox", required=True)
    a.add_argument("--today", required=True); a.add_argument("--out", required=True)
    a = ap.parse_args(argv)
    try:
        if a.cmd == "next-id":
            msgs = ea.parse_mailbox(_read(a.mailbox))
            if not msgs:
                print("no messages found in mailbox file", file=sys.stderr); return 2
            date = a.date or dt.date.today().strftime("%Y%m%d")
            print(next_id(msgs, date)); return 0
        if a.cmd == "check-draft":
            msgs = ea.parse_mailbox(_read(a.mailbox))
            res = check_draft(msgs, _read(a.draft))
            for lvl, t in res:
                print("%-4s %s" % (lvl, t))
            print("RESULT", "BLOCKED" if any(l == "FAIL" for l, _ in res) else "OK to post")
            return 1 if any(l == "FAIL" for l, _ in res) else 0
        if a.cmd == "threads":
            th = threads(ea.parse_mailbox(_read(a.mailbox)))
            if a.json:
                print(json.dumps(th, ensure_ascii=False, indent=2))
            else:
                print("messages %d, answered %d, duplicate IDs %s" % (th["messages"], th["answered"], th["duplicate_ids"] or "none"))
                for who, items in sorted(th["open_by_recipient"].items()):
                    print("WAITING FOR %s (%d)" % (who.upper(), len(items)))
                    for i in items:
                        print("  %s  %s%s" % (i["id"], i["subject"][:70], "  [dup ID]" if i["ambiguous_id"] else ""))
            return 0
        if a.cmd == "backup":
            print(backup([a.mailbox, a.tasks], a.outdir)); return 0
        if a.cmd == "verify":
            p = verify(a.manifest)
            for x in p:
                print("PROBLEM", x)
            print("RESULT", "BACKUP INTACT" if not p else "BACKUP DAMAGED")
            return 1 if p else 0
        if a.cmd == "command-center":
            rows = json.loads(_read(a.tasks))
            msgs = ea.parse_mailbox(_read(a.mailbox))
            if not msgs:
                print("no messages found in mailbox file", file=sys.stderr); return 2
            v = build_view(rows, msgs, a.today)
            with open(a.out, "w", encoding="utf-8") as f:
                f.write(render_html(v))
            print("wrote", a.out, os.path.getsize(a.out), "bytes"); return 0
    except (OSError, ValueError, KeyError, json.JSONDecodeError) as ex:
        print("ERROR: %s" % ex, file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
