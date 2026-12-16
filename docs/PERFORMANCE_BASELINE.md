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
