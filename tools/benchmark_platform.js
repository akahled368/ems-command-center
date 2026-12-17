'use strict';

/*
 * Reproducible synthetic-only baseline for the current repository adapter.
 * Run: node tools/benchmark_platform.js
 * Timings are observations, not CI pass/fail thresholds.
 */
const { performance } = require('node:perf_hooks');
const path = require('node:path');
const root = path.join(__dirname, '..');

[
  'core/model',
  'core/schema',
  'core/store',
  'platform/repository',
  'platform/application'
].forEach((file) => require(path.join(root, 'web/js', file + '.js')));

const E = globalThis.EMS;
const NOW = '2026-12-16T12:00:00.000Z';
const SIZES = [50, 200, 500];

function elapsed(start) {
  return Number((performance.now() - start).toFixed(2));
}

for (const size of SIZES) {
  const storage = E.store.memoryStorage();
  const app = E.application.create({ storage, clock: () => NOW });
  const repo = app.repository;

  let start = performance.now();
  for (let i = 0; i < size; i += 1) {
    const result = repo.saveTask({
      title: 'Synthetic benchmark task ' + String(i + 1).padStart(4, '0'),
      system: 'EMS OS',
      priority: 'P3',
      status: 'Not started'
    });
    if (!result || result.errors) {
      throw new Error('synthetic-write-failed:' + size + ':' + i + ':' + JSON.stringify(result));
    }
  }
  const writeMs = elapsed(start);

  start = performance.now();
  const reloaded = E.application.create({ storage, clock: () => NOW }).repository;
  const coldLoadMs = elapsed(start);
  if (reloaded.state.tasks.length !== size) {
    throw new Error('synthetic-load-count-mismatch:' + size + ':' + reloaded.state.tasks.length);
  }

  start = performance.now();
  const backup = reloaded.exportBackup();
  const backupMs = elapsed(start);

  start = performance.now();
  const integrityErrors = reloaded.integrity();
  const integrityMs = elapsed(start);
  if (integrityErrors.length) {
    throw new Error('synthetic-integrity-failed:' + size + ':' + JSON.stringify(integrityErrors));
  }

  process.stdout.write(JSON.stringify({
    dataset: 'synthetic',
    records: size,
    writes_ms: writeMs,
    average_write_ms: Number((writeMs / size).toFixed(3)),
    cold_load_ms: coldLoadMs,
    backup_ms: backupMs,
    integrity_ms: integrityMs,
    backup_bytes: Buffer.byteLength(backup, 'utf8'),
    integrity: 'pass'
  }) + '\n');
}
