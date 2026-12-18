'use strict';
/* The in-app review engine must agree with the Python dry-run on the same package. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
require('../web/js/core/package-review.js');
const R = globalThis.EMS.packageReview;
const FIX = path.join(__dirname, 'fixtures', 'historical_package_synthetic');

function copyFixture() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pkgrev-')); const p = path.join(d, 'pkg');
  fs.cpSync(FIX, p, { recursive: true }); return p;
}
const readJson = (p, f) => JSON.parse(fs.readFileSync(path.join(p, f), 'utf8'));
function records(p) { return fs.readFileSync(path.join(p, 'records.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); }
function writeRecords(p, recs) { fs.writeFileSync(path.join(p, 'records.jsonl'), recs.map((r) => JSON.stringify(r)).join('\n') + '\n'); }
function writeSources(p, fn) { const s = readJson(p, 'sources.json'); fn(s.sources); fs.writeFileSync(path.join(p, 'sources.json'), JSON.stringify(s)); }
function js(p) {
  return R.review({ manifest: readJson(p, 'manifest.json'), sources: readJson(p, 'sources.json'), records: fs.readFileSync(path.join(p, 'records.jsonl'), 'utf8') });
}
function py(p) {
  const r = spawnSync('python3', ['-m', 'tools.historical_ingest.dry_run', p, '--json'], { cwd: path.join(__dirname, '..'), encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}
function view(rep) {
  return rep.record_outcomes.map((o) => o.row + ':' + o.outcome + ':' + o.issue_codes.slice().sort().join(','));
}
function parity(p, label) {
  const a = js(p), b = py(p);
  assert.deepStrictEqual(view(a), view(b), label);
  ['accepted_for_review', 'rejected', 'duplicate_candidate', 'conflicting', 'unclassified'].forEach((k) => assert.strictEqual(a.counts[k], b.counts[k], label + ' ' + k));
  assert.strictEqual(a.live_store_modified, false);
  return a;
}

test('parity: unchanged synthetic fixture', () => { parity(FIX, 'fixture'); });

test('parity: identifiable source without date is a warning; unidentifiable source rejects', () => {
  let p = copyFixture(); writeSources(p, (s) => { s[0].source_date = null; });
  let rep = parity(p, 'null date');
  assert.ok(rep.record_outcomes.some((o) => o.issue_codes.includes('source-date-unknown')));
  assert.ok(!rep.record_outcomes.some((o) => o.issue_codes.includes('missing-provenance')));
  p = copyFixture(); writeSources(p, (s) => { delete s[0].source_date; }); parity(p, 'absent date');
  p = copyFixture(); writeSources(p, (s) => { s[0].original_identifier = ''; s[0].source_date = null; });
  rep = parity(p, 'unidentifiable');
  assert.ok(rep.record_outcomes.some((o) => o.outcome === 'rejected' && o.issue_codes.includes('missing-provenance')));
  p = copyFixture(); writeSources(p, (s) => { s[0].source_date = '31/02/2020'; }); parity(p, 'malformed date');
});

test('parity: duplicate source ids make references ambiguous', () => {
  const p = copyFixture(); writeSources(p, (s) => { s.push(Object.assign({}, s[0], { original_title: 'other' })); });
  const rep = parity(p, 'dup source');
  assert.ok(rep.record_outcomes.some((o) => o.issue_codes.includes('ambiguous-source-reference')));
});

test('parity: duplicate record id identical vs different content', () => {
  let p = copyFixture(); let r = records(p); r.push(JSON.parse(JSON.stringify(r[2]))); writeRecords(p, r);
  let rep = parity(p, 'identical id'); assert.ok(rep.record_outcomes.some((o) => o.outcome === 'duplicate_candidate'));
  p = copyFixture(); r = records(p); const o = JSON.parse(JSON.stringify(r[2])); o.title = 'A totally different title'; r.push(o); writeRecords(p, r);
  rep = parity(p, 'different id'); assert.ok(rep.record_outcomes.some((x) => x.issue_codes.includes('same-id-content-conflict')));
});

test('parity: cycles flag only real cycle edges (A->B, B->C, C->B)', () => {
  const p = copyFixture(); const r = records(p);
  r.forEach((x) => { x.relationships = []; });
  const edge = (from, to) => r[from].relationships.push({ target_record_id: r[to].record_id, relation_type: 'supports', evidence_source_refs: [r[from].source_refs[0]] });
  edge(0, 1); edge(1, 2); edge(2, 1); writeRecords(p, r);
  const rep = parity(p, 'cycle');
  const has = (i) => rep.record_outcomes[i].issue_codes.includes('relationship-cycle');
  assert.deepStrictEqual([has(0), has(1), has(2)], [false, true, true]);
});

test('parity: privacy, missing classification, bad rows and BOM/CRLF handled safely', () => {
  const p = copyFixture(); const r = records(p); r[0].subsystem = []; r[1].privacy_class = 'hum-private'; delete r[2].title;
  fs.writeFileSync(path.join(p, 'records.jsonl'), r.map((x) => JSON.stringify(x)).join('\n') + '\nnot json\n[1]\n');
  const rep = parity(p, 'mixed');
  assert.ok(rep.record_outcomes.some((o) => o.issue_codes.includes('invalid-jsonl-row')));
  const bom = copyFixture(); const text = fs.readFileSync(path.join(bom, 'records.jsonl'), 'utf8').replace(/\n/g, '\r\n');
  fs.writeFileSync(path.join(bom, 'records.jsonl'), '\ufeff' + text);
  assert.deepStrictEqual(view(js(bom)), view(js(FIX)), 'BOM and CRLF do not change the result');
});

test('report never contains titles, content or ids of non-public records', () => {
  const rep = js(copyFixture()); const s = JSON.stringify(rep);
  const recs = records(FIX);
  recs.filter((x) => x.privacy_class !== 'public').forEach((x) => { assert.ok(!s.includes(x.title)); assert.ok(!s.includes(x.record_id)); });
});

test('fatal conditions are coded and never throw raw errors', () => {
  const m = readJson(FIX, 'manifest.json'), s = readJson(FIX, 'sources.json');
  const code = (parts) => { try { R.review(parts); return null; } catch (e) { return e.code; } };
  assert.strictEqual(code({ manifest: [], sources: s, records: '' }), 'invalid-manifest');
  assert.strictEqual(code({ manifest: Object.assign({}, m, { version: 2 }), sources: s, records: '' }), 'unsupported-package-version');
  assert.strictEqual(code({ manifest: m, sources: {}, records: '' }), 'invalid-source-manifest');
  assert.strictEqual(code({ manifest: m, sources: s, records: null }), 'records-file-unavailable');
  assert.strictEqual(code({ manifest: m, sources: s, records: '[' .repeat(50000) + '\n' }), null);
});

test('deep or huge record lines are rejected rows, not crashes', () => {
  const m = readJson(FIX, 'manifest.json'), s = readJson(FIX, 'sources.json');
  const rep = R.review({ manifest: m, sources: s, records: '{"record_id":"X","c":' + '['.repeat(5000) + ']'.repeat(5000) + '}\n' });
  assert.strictEqual(rep.record_outcomes[0].outcome, 'rejected');
  const deep = R.review({ manifest: m, sources: s, records: '{"a":' + '['.repeat(100) + ']'.repeat(100) + '}\n' });
  assert.strictEqual(deep.record_outcomes[0].outcome, 'rejected');
});
