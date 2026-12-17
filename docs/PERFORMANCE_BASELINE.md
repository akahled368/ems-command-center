# Synthetic platform performance baseline

## Purpose

Record a repeatable baseline for the current local-first repository adapter before introducing query/index/pagination changes or replacing the storage engine.

## Run

```bash
node tools/benchmark_platform.js
```

The harness generates synthetic task records only, using the existing application composition root and in-memory storage. It measures:

- cumulative writes and average write time;
- cold-load time after seeding the selected dataset;
- backup serialization time and UTF-8 backup size;
- integrity-check time and correctness.

Dataset sizes are 50, 200, and 500 records. The script fails on a write error, record-count mismatch, or integrity error. It deliberately does not fail on elapsed-time thresholds because hosted CI runners are variable.

## Interpretation and limits

- This is a Node.js adapter baseline, not a browser or iPhone Safari performance claim.
- In-memory storage removes device I/O variability and isolates serialization/validation costs.
- The current store writes the complete serialized state on each change; write time may grow non-linearly as the dataset grows.
- Compare results only across similar Node versions and runner conditions.
- Before making an IndexedDB, indexing, pagination, or remote-storage decision, add a representative iPhone Safari/PWA measurement with owner-approved synthetic data.

No real user data, Archive Store imports, or production storage is used.


## First recorded observation

One GitHub Actions run on 2026-12-16 (Ubuntu 26.04, Node 20), benchmark commit `cea530f3da166d436b3fc04c5b88c57f5236e0fa`:

| Synthetic records | Total writes (ms) | Average write (ms) | Cold load (ms) | Backup (ms) | Integrity (ms) | Backup bytes |
|---:|---:|---:|---:|---:|---:|---:|
| 50 | 10.46 | 0.209 | 0.19 | 0.09 | 0.08 | 35,649 |
| 200 | 82.05 | 0.410 | 0.37 | 0.29 | 0.02 | 141,399 |
| 500 | 598.96 | 1.198 | 0.87 | 0.73 | 0.03 | 352,899 |

This single-run observation suggests write cost per record rises as the stored state grows, consistent with the current full-state serialization on each write. It is a signal to keep measuring, not yet a threshold or a reason by itself to migrate storage. Cold-load, backup, and integrity timings remained small in this runner. Repeat on equivalent runners before drawing stronger conclusions.


## Final Phase 2 integration observation — 2026-12-17

Exact source head `904f08ee74c3b78a7cbef19dbb80848fdaec405f`, GitHub Actions run [50012828844](https://github.com/akahled368/ems-command-center/actions/runs/50012828844), Ubuntu hosted runner. The benchmark ran as the `Synthetic platform benchmark` step on this exact source head; all integrity checks passed.

| Synthetic records | Total writes (ms) | Average write (ms) | Cold load (ms) | Backup (ms) | Integrity (ms) | Backup bytes |
|---:|---:|---:|---:|---:|---:|---:|
| 50 | 7.96 | 0.159 | 0.14 | 0.07 | 0.08 | 35,666 |
| 200 | 59.94 | 0.300 | 0.30 | 0.21 | 0.02 | 141,416 |
| 500 | 390.83 | 0.782 | 0.68 | 0.53 | 0.03 | 352,916 |

These are measured synthetic in-memory observations from one hosted CI run, not device performance guarantees. Keep the earlier observation above as historical context; this table is the final integration-head measurement and supersedes it for the current baseline.
