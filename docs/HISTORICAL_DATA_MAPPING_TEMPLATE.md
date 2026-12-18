# Historical Data Mapping Template

Use this blank template only after the owner supplies the final inventory. Do not fill gaps by guessing. Preserve the original value alongside any proposed mapping. `Pending owner review` is a valid state; it is not an implicit approval.

## Package identity

| Field | Value |
|---|---|
| Package identifier | |
| Package format/version | |
| Inventory owner and delivery date | |
| Inventory completeness confirmed by owner? | |
| Dry-run report digest / run date | |
| Approval status / approver / date | |

## Source inventory

| Source ID | Source kind (Notion/mail/GitHub/Library/other) | Original identifier | Original title | Source date | Reference URI or package-relative artifact | Privacy classification | Notes |
|---|---|---|---|---|---|---|---|
| | | | | | | | |

Preserve source identifiers and dates verbatim. Keep source URI/reference local to the package; the validator does not fetch remote URIs.

## Classification mapping

| Exact incoming system code/label | Exact incoming subsystem | Proposed current system (if any) | Proposed subsystem/container | Mapping basis/source | Confidence | Owner decision (`pending`/`approved`/`rejected`) | Reviewer/date |
|---|---|---|---|---|---|---|---|
| | | | | | | | |

Do not assume historical codes such as `AGRI`, `TECH`, `Academy`, `Export`, `Global`, or `Real Estate` are equivalent to current app modules. Each mapping requires evidence and owner approval.

## Record mapping

| Source record ID | Original type | Original title | Proposed record type | Temporal status (`historical`/`current`/`unknown`) | Decision status | Verification status | Confidence | Privacy class | Source refs | Duplicate/conflict candidate | Owner disposition |
|---|---|---|---|---|---|---|---|---|---|---|
| | | | | | | | | | | | |

Keep historical/current separate from decision/verification status. Never convert `proposed`, `draft`, `assumption`, or `unverified` into `approved` by inference.

## Relationship mapping

| From source record ID | Relationship type | To source record ID | Evidence source ID or exact citation | Proposed/verified | Missing evidence or conflict | Owner decision |
|---|---|---|---|---|---|---|
| | | | | | | |

Only list relationships supported by evidence. Do not infer links from shared words, titles, dates, or proximity in a source document.

## Duplicate and conflict review

| Candidate A | Candidate B | Detector reason (`same hash`/`same source ID`/`similar title`/`field conflict`) | Differences preserved | Human conclusion | Merge? (separate approval required) | Reviewer/date |
|---|---|---|---|---|---|---|
| | | | | | | |

Detection creates review candidates only. Do not delete or merge records as part of mapping.

## Restricted-data review

| Source/record reference | Privacy class | HUM/other restricted? | Handling allowed | General search excluded? | Export excluded? | Owner approval / date |
|---|---|---|---|---|---|---|
| | | | | | | |

Do not put sensitive record content into this review sheet. Use package-local row references and conduct review in the owner's approved private environment.
