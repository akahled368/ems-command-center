# EMS Handoff Guard and Command Center: operating manual (v0.1.1, draft)

Written for the owner, not for developers. Everything here was tested on 2026-11-23 on synthetic data and on a copy of the real Mailbox and task list. Nothing here talks to Notion, so nothing here can change Notion.

## What it is, in one paragraph

Notion stays the single source of truth. These tools read text you copy out of Notion and tell you three things: (1) is the message I am about to post safe, (2) who is waiting for whom, and (3) what needs my attention today, on one phone-sized page. They also make a checked backup copy. It costs nothing and needs no account, key or internet.

## What you need

- Python 3.9 or newer (the tests ran on 3.13). No installs.
- The files in this folder: `ems_audit.py`, `ems_tools.py`, the two test files.
- Two text files that you export or paste out of Notion: `mailbox.md` (the Agent Mailbox page) and `tasks.json` (the task list; a sample is included).

## Start (3 minutes)

1. Put all files in one folder, open a terminal in that folder.
2. Check that everything works: `python3 -m unittest test_ems_tools test_ems_audit` . It must end with `OK`.
3. Save the Mailbox page text into `mailbox.md`. (Ask Claude or ChatGPT to export it, or copy the page text.)

## Daily use

| You want to | Run | What you get |
| --- | --- | --- |
| See who is waiting for whom | `python3 ems_tools.py threads --mailbox mailbox.md` | A list per agent of messages nobody has answered |
| Get a safe new message number | `python3 ems_tools.py next-id --mailbox mailbox.md --date 20261123` | The next free ID, for example MSG-20261123-001 |
| Check a message before posting it | `python3 ems_tools.py check-draft --mailbox mailbox.md --draft draft.md` | `OK to post` or `BLOCKED` with the reasons |
| One-page view for your phone | `python3 ems_tools.py command-center --tasks tasks.json --mailbox mailbox.md --today 2026-11-23 --out command_center.html` | An HTML file: P1 tasks, overdue, waiting handoffs, health |
| Full problem list | `python3 ems_audit.py mailbox mailbox.md` and `python3 ems_audit.py tasks tasks.json --today 2026-11-23` | FAIL / WARN / INFO list |
| Backup before big edits | `python3 ems_tools.py backup --mailbox mailbox.md --tasks tasks.json --outdir backups` | A dated folder with a checksum list |
| Check a backup is intact | `python3 ems_tools.py verify --manifest backups/<folder>/MANIFEST.json` | `BACKUP INTACT` or what is missing or changed |

A draft message is a text file in the same format as the Mailbox entries (a `### MSG-... — title` heading, then the `Message ID`, `From`, `To`, `Subject`, `Status` lines).

## Reading the command center

- **P1 open, choose ONE main result:** the rule is one main result plus up to two supporting. Pick the main one in Notion; the tool does not decide for you.
- **Overdue / Due in 3 days:** from the Due dates. The tool never changes a date.
- **Waiting for X:** every message addressed to X that no later message unambiguously answers. A reply/report can close the earlier assignment AND itself remain waiting for its recipient to review it. A contextual reference alone does not make a message disappear from the queue. "Duplicate ID" means two messages share a number, so the tool cannot tell which one was answered and shows both as open.
- **Health:** counts from the lint. FAIL means fix before relying on the log.

The page is a snapshot of the files you gave it. It is not live. Treat Notion as the truth.

## On your iPhone

The page is one self-contained file with no internet calls. Send it to your phone (AirDrop, iCloud Drive or Files) and open it in Safari. It was checked at iPhone 13 screen size with no sideways scrolling, and in light and dark mode styles. It has NOT been tested on a physical iPhone.

## Troubleshooting

| Message | Meaning and fix |
| --- | --- |
| `no messages found in mailbox file` | The file is not the Mailbox text, or headings were lost. Re-export the page. |
| `ERROR: ... No such file` | Wrong folder or file name. |
| `ERROR: ... JSONDecodeError` | `tasks.json` is damaged. Restore from your backup. |
| Tests do not say `OK` | Do not use the tools. Send the output to Claude. |
| `BACKUP DAMAGED` | A file is missing or changed. Use an older backup folder. Backups are never overwritten. |
| Counts look strange for status | The Mailbox Status lines are not reliable; the tool derives who is waiting from replies instead. |

## Backup and recovery

- Local: the `backup` command above. Each backup is a new dated folder; an existing one is never overwritten; a missing source file cancels the whole backup and leaves nothing half-made.
- In Notion: page version history works (reading the change list was tested on the Dashboard on 2026-11-23). Restoring an old version was NOT tested because it is destructive. Use it only on a page you can afford to test on, and take a backup first.
- Rollback of this tool: delete the folder. Nothing else depends on it.

## Security and cost

- Cost: 0. No subscription, API, hosting or account.
- No network access, no passwords or keys read or written, no changes to Notion.
- The generated page contains your private task and message titles. Keep it on your devices. Do not publish or share it. Text from Notion is escaped, and the page contains no scripts.

## Thread queue semantics (v0.1.1)

- A later message that references a unique earlier Message ID marks that earlier message answered.
- The later message remains open for its own recipient until a subsequent message references it.
- A reference is context/relationship metadata; it does not suppress the current message from its recipient's queue.
- If a referenced ID is duplicated, neither candidate is marked answered. Both remain visible as ambiguous, and the inbound report remains visible to its recipient.

## Known limits (honest list)

- The task file is a manual export; a copy mistake changes the numbers. A direct Notion connection would remove this but needs your approval and a secure token.
- It reads the Mailbox format as it is today. If the format changes, the tests will tell you.
- It cannot fix anything in Notion. It tells you what to fix.
- Single-owner, single-machine tool. No multi-user locking.
