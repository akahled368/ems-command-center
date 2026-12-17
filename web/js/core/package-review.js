/* Read-only review of an ems-history-package v1, entirely in memory.
   Mirrors tools/historical_ingest/dry_run.py rules (see docs/HISTORICAL_DATA_VALIDATION_RULES.md).
   It never touches storage, the network or the live store. Output holds row numbers and issue codes only;
   no titles, content or identifiers. Known difference: the Python tool also uses a character-ratio
   title similarity; this version uses exact content and token overlap only. */
(function (root) {
  'use strict';
  var E = root.EMS = root.EMS || {};

  var LIMITS = { recordLines: 20000, lineBytes: 2 * 1048576, sources: 50000, relationshipsPerRecord: 200,
    relationshipsTotal: 200000, depth: 32, nodes: 100000, comparisons: 250000, candidates: 500, fileBytes: 64 * 1048576 };
  var RECORD_TYPES = ['concept', 'task', 'project', 'decision', 'document', 'strategy', 'research', 'academic_record', 'business_plan', 'message', 'other'];
  var ENUMS = {
    temporal_status: ['historical', 'current', 'unknown'],
    decision_status: ['approved', 'superseded', 'proposed', 'draft', 'unverified', 'conflicting', 'not-applicable', 'unknown'],
    confidence: ['high', 'medium', 'low', 'unknown'],
    verification_status: ['verified', 'owner-reported', 'assumption', 'proposal', 'draft', 'unverified', 'conflicting', 'unknown'],
    privacy_class: ['public', 'personal', 'restricted', 'hum-private', 'unknown'],
    duplicate_status: ['unchecked', 'candidate', 'reviewed-not-duplicate', 'confirmed-duplicate']
  };
  var REQUIRED = ['record_id', 'record_type', 'title', 'system_code', 'subsystem', 'topic', 'category', 'temporal_status', 'decision_status',
    'source_date', 'source_refs', 'confidence', 'verification_status', 'privacy_class', 'duplicate_status', 'relationships'];
  var ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
  var SENSITIVE_KEY = /^(?:password|passwd|secret|client[_-]?secret|api[_-]?key|access[_-]?token|refresh[_-]?token|private[_-]?key)$/i;
  var SENSITIVE_VALUE = [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, /\bgh[pousr]_[A-Za-z0-9]{20,}\b/, /\bAKIA[A-Z0-9]{16}\b/];
  var BLOCKING = ['invalid-jsonl-row', 'missing-required-field', 'invalid-record-id', 'invalid-title', 'missing-provenance', 'unknown-source-reference',
    'broken-reference', 'invalid-relationship', 'ambiguous-source-reference', 'record-line-over-limit', 'too-many-relationships'];
  var UNCLASSIFIED = ['unknown-system-code', 'missing-classification', 'unknown-classification', 'unknown-record-type', 'sensitive-content-review-required',
    'source-date-unknown', 'privacy-review-required', 'ambiguous-relationship-target', 'duplicate-record-id', 'unknown-relation-type',
    'duplicate-relationship', 'self-relationship', 'relationship-cycle'];
  var DUPLICATE = ['similar-record-candidate', 'exact-record-candidate'];
  var CONFLICT = ['same-id-content-conflict', 'date-or-status-conflict', 'duplicate-source-identifier-conflict'];

  function has(list, v) { return list.indexOf(v) >= 0; }
  function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
  function nonEmpty(v) { return typeof v === 'string' && v.trim() !== ''; }
  function validDate(v) {
    if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
    var d = new Date(v + 'T00:00:00Z');
    return !isNaN(d) && d.toISOString().slice(0, 10) === v;
  }
  function normalize(s) {
    return s.normalize('NFKC').toLowerCase().replace(/[\u064B-\u0670\u061F\u0640]/g, '').replace(/[آأإ]/g, 'ا')
      .replace(/ة/g, 'ه').replace(/ى/g, 'ي').split(/\s+/).filter(Boolean).join(' ');
  }
  function tokens(title) {
    var out = {}, m = normalize(title).match(/[\p{L}\p{N}_]+/gu) || [];
    m.forEach(function (t) { if (t.length > 1) out[t] = true; });
    return out;
  }
  /* bounded, non-recursive walk; returns false when too deep or too large */
  function walk(value, visit) {
    var stack = [[value, 0]], nodes = 0;
    while (stack.length) {
      var cur = stack.pop(); nodes++;
      if (nodes > LIMITS.nodes || cur[1] > LIMITS.depth) return false;
      var v = cur[0];
      if (Array.isArray(v)) v.forEach(function (x) { visit(null, x); stack.push([x, cur[1] + 1]); });
      else if (isObj(v)) Object.keys(v).forEach(function (k) { visit(k, v[k]); stack.push([v[k], cur[1] + 1]); });
    }
    return true;
  }
  function textOf(value) {
    if (typeof value === 'string') return value;
    var parts = []; walk(value, function (k, x) { if (typeof x === 'string') parts.push(x); });
    return parts.join(' ');
  }
  function sensitive(data) {
    var hit = false;
    var ok = walk(data, function (k, x) {
      if (k !== null && SENSITIVE_KEY.test(k)) hit = true;
      if (typeof x === 'string' && SENSITIVE_VALUE.some(function (p) { return p.test(x); })) hit = true;
    });
    return hit || !ok;
  }
  function canonical(v) {
    if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
    if (isObj(v)) return '{' + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ':' + canonical(v[k]); }).join(',') + '}';
    return JSON.stringify(v);
  }
  function fail(code) { var e = new Error(code); e.code = code; throw e; }
  function same(a, b) { return JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b); }

  /* parts: { manifest: <parsed object>, sources: <parsed object>, records: <text> } */
  function review(parts) {
    var manifest = parts && parts.manifest, srcDoc = parts && parts.sources, text = parts && parts.records;
    if (!isObj(manifest)) fail('invalid-manifest');
    if (manifest.format !== 'ems-history-package' || manifest.version !== 1) fail('unsupported-package-version');
    ['package_id', 'created_at', 'records', 'sources', 'classification_catalog', 'relationship_types', 'artifacts'].forEach(function (k) {
      if (!(k in manifest)) fail('manifest-missing-field');
    });
    if (!nonEmpty(manifest.package_id)) fail('invalid-package-id');
    if (!isObj(manifest.classification_catalog) || !isObj(manifest.classification_catalog.system_codes)) fail('invalid-classification-catalog');
    if (!Array.isArray(manifest.relationship_types) || manifest.relationship_types.some(function (r) { return !nonEmpty(r); })) fail('invalid-relationship-catalog');
    if (!isObj(srcDoc) || !Array.isArray(srcDoc.sources)) fail('invalid-source-manifest');
    if (srcDoc.sources.length > LIMITS.sources) fail('too-many-sources');
    if (typeof text !== 'string') fail('records-file-unavailable');
    if (text.length > LIMITS.fileBytes) fail('records-file-too-large');
    var systemCodes = manifest.classification_catalog.system_codes, relTypes = manifest.relationship_types;

    var issues = [];
    function issue(code, severity, where) { issues.push({ code: code, severity: severity, where: where || null }); }

    /* sources */
    var seen = {}, sourceRows = {}, incomplete = {}, ambiguous = {}, undated = {}, identKeys = {}, conflicting = {};
    srcDoc.sources.forEach(function (s, i) {
      var row = i + 1;
      if (!isObj(s)) { issue('invalid-source-row', 'error', 's' + row); return; }
      var sid = s.source_id;
      ['source_id', 'source_type', 'original_identifier', 'original_title'].forEach(function (f) {
        if (!(f in s)) { issue('source-missing-fields', 'error', 's' + row); }
      });
      if (typeof sid !== 'string' || !ID.test(sid)) { issue('invalid-source-id', 'error', 's' + row); return; }
      if (seen[sid]) {
        if (!ambiguous[sid]) issue('duplicate-source-id', 'error', 's' + seen[sid]);
        issue('duplicate-source-id', 'error', 's' + row); ambiguous[sid] = true; return;
      }
      seen[sid] = row; sourceRows[sid] = row;
      var identityOk = true;
      if (!nonEmpty(s.source_type)) { issue('invalid-source-type', 'error', 's' + row); identityOk = false; }
      if (!nonEmpty(s.original_identifier)) { issue('missing-source-identifier', 'warning', 's' + row); identityOk = false; }
      if (!nonEmpty(s.original_title)) { issue('missing-source-title', 'warning', 's' + row); identityOk = false; }
      Object.keys(s).length; /* keep shape */
      ['source_id', 'source_type', 'original_identifier', 'original_title'].forEach(function (f) { if (!(f in s)) identityOk = false; });
      if (!identityOk) incomplete[sid] = true;
      if (s.source_date === null || s.source_date === undefined) { issue('source-date-unknown', 'warning', 's' + row); undated[sid] = true; }
      else if (!validDate(s.source_date)) { issue('invalid-source-date', 'warning', 's' + row); incomplete[sid] = true; }
      if (sensitive(s)) issue('sensitive-content-review-required', 'warning', 's' + row);
      if (nonEmpty(s.original_identifier)) {
        var key = String(s.source_type) + '\u0000' + s.original_identifier;
        if (identKeys[key]) {
          var prev = identKeys[key];
          if (!same(prev.s.original_title, s.original_title) || !same(prev.s.source_date, s.source_date)) {
            issue('duplicate-source-identifier-conflict', 'warning', 's' + row); issue('duplicate-source-identifier-conflict', 'warning', 's' + prev.row);
            conflicting[sid] = true; conflicting[prev.sid] = true;
          } else { issue('duplicate-source-identifier-candidate', 'warning', 's' + row); }
        } else identKeys[key] = { row: row, s: s, sid: sid };
      }
    });
    Object.keys(incomplete).forEach(function (k) { delete undated[k]; });

    /* records */
    var entries = [], idRows = {}, signatures = {}, tokenRows = {}, pairSeen = {}, pairs = [], comparisons = 0, parsed = 0, lines = text.split('\n');
    if (lines.length && lines[lines.length - 1] === '') lines.pop();
    if (lines.length > LIMITS.recordLines) fail('too-many-records');
    function mark(entry, code, severity) {
      if (entry.codes.indexOf(code) < 0) { entry.codes.push(code); issue(code, severity || 'warning', 'r' + entry.row); }
      if (has(BLOCKING, code)) entry.blocking = true;
      if (has(UNCLASSIFIED, code)) entry.unclassified = true;
      if (has(DUPLICATE, code)) entry.duplicate = true;
      if (has(CONFLICT, code)) entry.conflict = true;
    }
    function newEntry(row, rec) { return { row: row, record: rec, codes: [], blocking: false, duplicate: false, conflict: false, unclassified: false }; }
    function pair(li, ri, basis, conflict, duplicate) {
      var l = entries[li], r = entries[ri], key = Math.min(l.row, r.row) + ':' + Math.max(l.row, r.row) + ':' + basis;
      if (pairSeen[key]) { if (conflict) { mark(l, 'date-or-status-conflict'); mark(r, 'date-or-status-conflict'); } return; }
      pairSeen[key] = true;
      if (duplicate) { var c = basis.indexOf('exact') === 0 ? 'exact-record-candidate' : 'similar-record-candidate'; mark(l, c); mark(r, c); }
      if (conflict) { mark(l, 'date-or-status-conflict'); mark(r, 'date-or-status-conflict'); }
      pairs.push({ left: l.row, right: r.row, basis: basis, conflict: !!conflict });
    }
    lines.forEach(function (raw, idx) {
      var row = idx + 1;
      if (raw.charCodeAt(0) === 0xFEFF && row === 1) raw = raw.slice(1);
      raw = raw.replace(/\r$/, '');
      if (raw.length > LIMITS.lineBytes) { mark(entries[entries.push(newEntry(row, {})) - 1], 'record-line-over-limit', 'error'); return; }
      if (!raw.trim()) return;
      var data, bad = false;
      try { data = JSON.parse(raw); if (isObj(data) || Array.isArray(data)) { if (!walk(data, function () {})) bad = true; } } catch (e) { bad = true; }
      if (bad || !isObj(data)) { mark(entries[entries.push(newEntry(row, {})) - 1], 'invalid-jsonl-row', 'error'); return; }
      parsed++;
      var entry = newEntry(row, data); entries.push(entry); var at = entries.length - 1;
      if (REQUIRED.some(function (f) { return !(f in data); })) mark(entry, 'missing-required-field', 'error');
      var rid = data.record_id;
      if (typeof rid !== 'string' || !ID.test(rid)) mark(entry, 'invalid-record-id', 'error');
      else {
        (idRows[rid] = idRows[rid] || []).slice().forEach(function (pi) {
          if (canonical(entries[pi].record) === canonical(data)) pair(pi, at, 'exact-id-content', false, true);
          else { mark(entries[pi], 'same-id-content-conflict'); mark(entry, 'same-id-content-conflict'); pair(pi, at, 'same-id-different-content', true, false); }
        });
        idRows[rid].push(at);
        if (idRows[rid].length > 1) mark(entry, 'duplicate-record-id');
      }
      if (!nonEmpty(data.title)) mark(entry, 'invalid-title', 'error');
      if (typeof data.record_type !== 'string' || !has(RECORD_TYPES, data.record_type)) mark(entry, 'unknown-record-type');
      if (data.system_code === null || data.system_code === '' || typeof data.system_code !== 'string' || !Object.prototype.hasOwnProperty.call(systemCodes, data.system_code)) mark(entry, 'unknown-system-code');
      ['subsystem', 'topic', 'category'].forEach(function (f) {
        if (!(f in data) || !Array.isArray(data[f]) || !data[f].length) mark(entry, 'missing-classification');
      });
      Object.keys(ENUMS).forEach(function (f) { if (typeof data[f] !== 'string' || !has(ENUMS[f], data[f])) mark(entry, 'unknown-classification'); });
      if (data.privacy_class !== 'public') mark(entry, 'privacy-review-required');
      if (data.source_date !== null && data.source_date !== undefined && !validDate(data.source_date)) mark(entry, 'invalid-source-date', 'error');
      else if (data.source_date === null || data.source_date === undefined) mark(entry, 'source-date-unknown');
      if (!Array.isArray(data.source_refs) || !data.source_refs.length) mark(entry, 'missing-provenance', 'error');
      else data.source_refs.forEach(function (sid) {
        if (typeof sid === 'string' && ambiguous[sid]) mark(entry, 'ambiguous-source-reference', 'error');
        else if (typeof sid !== 'string' || !sourceRows[sid]) mark(entry, 'unknown-source-reference', 'error');
        else if (incomplete[sid]) mark(entry, 'missing-provenance', 'error');
        else if (undated[sid]) mark(entry, 'source-date-unknown');
        if (typeof sid === 'string' && conflicting[sid]) mark(entry, 'duplicate-source-identifier-conflict');
      });
      if (!Array.isArray(data.relationships)) mark(entry, 'invalid-relationship', 'error');
      if (sensitive(data)) mark(entry, 'sensitive-content-review-required');

      var title = typeof data.title === 'string' ? data.title : '';
      if (title.trim()) {
        var sig = [String(data.record_type === undefined ? '' : data.record_type), normalize(title), normalize(textOf(data.content !== undefined ? data.content : data.body !== undefined ? data.body : data.text !== undefined ? data.text : ''))].join('\u0000');
        var differs = function (a, b) { return ['source_date', 'temporal_status', 'decision_status'].some(function (f) { return !same(a[f], b[f]); }); };
        if (signatures[sig] !== undefined) pair(signatures[sig], at, 'exact-content', differs(entries[signatures[sig]].record, data), true);
        else signatures[sig] = at;
        var toks = tokens(title), cands = {};
        Object.keys(toks).forEach(function (t) { (tokenRows[t] || []).forEach(function (i) { cands[i] = true; }); });
        var list = Object.keys(cands).map(Number).sort(function (a, b) { return a - b; });
        if (list.length > LIMITS.candidates) { mark(entry, 'similarity-scan-limited'); list = list.slice(0, LIMITS.candidates); }
        for (var k = 0; k < list.length; k++) {
          comparisons++;
          if (comparisons > LIMITS.comparisons) { mark(entry, 'similarity-scan-limited'); break; }
          var prevTok = tokens(normalize(entries[list[k]].record.title || '')), un = {}, inter = 0;
          Object.keys(toks).forEach(function (t) { un[t] = true; if (prevTok[t]) inter++; });
          Object.keys(prevTok).forEach(function (t) { un[t] = true; });
          var n = Object.keys(un).length;
          if (n && inter / n >= 0.8) pair(list[k], at, 'similar-title', differs(entries[list[k]].record, data), true);
        }
        Object.keys(toks).forEach(function (t) { (tokenRows[t] = tokenRows[t] || []).push(at); });
      }
    });

    /* relationships */
    var edgeRows = {}, edges = [], total = 0, relDeclared = 0, relResolved = 0, relNoEvidence = 0;
    entries.forEach(function (entry) {
      var rels = entry.record.relationships;
      if (!Array.isArray(rels)) return;
      if (rels.length > LIMITS.relationshipsPerRecord) { mark(entry, 'too-many-relationships', 'error'); return; }
      total += rels.length;
      if (total > LIMITS.relationshipsTotal) fail('too-many-relationships');
      rels.forEach(function (rel) {
        if (!isObj(rel)) { mark(entry, 'invalid-relationship', 'error'); return; }
        var target = rel.target_record_id, rt = rel.relation_type;
        if (!nonEmpty(target) || !nonEmpty(rt)) { mark(entry, 'invalid-relationship', 'error'); return; }
        var from = String(entry.record.record_id === undefined ? '' : entry.record.record_id), key = from + '\u0000' + target + '\u0000' + rt;
        if (edgeRows[key]) { mark(entry, 'duplicate-relationship'); mark(edgeRows[key], 'duplicate-relationship'); } else edgeRows[key] = entry;
        if (from === target) mark(entry, 'self-relationship');
        edges.push([from, target, entry]);
        var tgt = idRows[target] || [];
        if (!idRows[target]) mark(entry, 'broken-reference', 'error');
        else if (tgt.length > 1) mark(entry, 'ambiguous-relationship-target');
        if (!has(relTypes, rt)) mark(entry, 'unknown-relation-type');
        var ev = rel.evidence_source_refs === undefined ? [] : rel.evidence_source_refs;
        if (Array.isArray(ev) && ev.some(function (s) { return typeof s === 'string' && ambiguous[s]; })) mark(entry, 'ambiguous-source-reference', 'error');
        if (!Array.isArray(ev) || ev.some(function (s) { return typeof s !== 'string' || (!sourceRows[s] && !ambiguous[s]); })) mark(entry, 'unknown-source-reference', 'error');
        if (!ev.length) mark(entry, 'relationship-evidence-missing');
        relDeclared++; if (tgt.length === 1) relResolved++;
        if (!(Array.isArray(ev) && ev.length && ev.every(function (s) { return typeof s === 'string' && sourceRows[s] && !ambiguous[s]; }))) relNoEvidence++;
      });
    });
    markCycles(edges, function (entry) { mark(entry, 'relationship-cycle'); });

    var counts = { accepted_for_review: 0, rejected: 0, duplicate_candidate: 0, conflicting: 0, unclassified: 0 };
    var outcomes = entries.map(function (e) {
      var o = e.blocking ? 'rejected' : e.conflict ? 'conflicting' : e.duplicate ? 'duplicate_candidate'
        : (e.unclassified || has(e.codes, 'relationship-evidence-missing')) ? 'unclassified' : 'accepted_for_review';
      counts[o]++;
      return { row: e.row, outcome: o, issue_codes: e.codes, record_type: e.record.record_type, privacy_class: e.record.privacy_class, public_title: e.record.privacy_class === 'public' && typeof e.record.title === 'string' ? e.record.title : null };
    });
    var bySeverity = { error: 0, warning: 0 }, byCode = {};
    issues.forEach(function (i) { bySeverity[i.severity]++; byCode[i.code] = (byCode[i.code] || 0) + 1; });
    return {
      dry_run_only: true, live_store_modified: false, package_version: 1, records_seen: lines.length, records_parsed: parsed,
      counts: Object.assign(counts, {
        duplicate_candidate_records: entries.filter(function (e) { return e.duplicate; }).length,
        conflicting_records: entries.filter(function (e) { return e.conflict; }).length,
        unclassified_records: entries.filter(function (e) { return e.unclassified; }).length,
        duplicate_pairs: pairs.length, relationships_declared: relDeclared, relationships_resolved: relResolved, relationships_missing_evidence: relNoEvidence
      }),
      record_outcomes: outcomes, duplicate_candidates: pairs, issues: issues, issues_by_severity: bySeverity, issues_by_code: byCode
    };
  }

  /* Tarjan SCC, iterative: only edges inside a real cycle are marked */
  function markCycles(edges, onEdge) {
    var adj = {};
    edges.forEach(function (e) { (adj[e[0]] = adj[e[0]] || []).push(e[1]); adj[e[1]] = adj[e[1]] || []; });
    var index = {}, low = {}, on = {}, comp = {}, size = {}, stack = [], counter = 0, nextComp = 0;
    Object.keys(adj).forEach(function (r) {
      if (index[r] !== undefined) return;
      var work = [[r, 0]];
      while (work.length) {
        var w = work.pop(), node = w[0], pos = w[1];
        if (pos === 0) { index[node] = low[node] = counter++; stack.push(node); on[node] = true; }
        var kids = adj[node], descended = false;
        while (pos < kids.length) {
          var c = kids[pos++];
          if (index[c] === undefined) { work.push([node, pos]); work.push([c, 0]); descended = true; break; }
          if (on[c]) low[node] = Math.min(low[node], index[c]);
        }
        if (descended) continue;
        if (low[node] === index[node]) {
          for (;;) { var m = stack.pop(); on[m] = false; comp[m] = nextComp; size[nextComp] = (size[nextComp] || 0) + 1; if (m === node) break; }
          nextComp++;
        }
        if (work.length) { var p = work[work.length - 1][0]; low[p] = Math.min(low[p], low[node]); }
      }
    });
    edges.forEach(function (e) {
      if (comp[e[0]] === comp[e[1]] && (e[0] === e[1] || size[comp[e[0]]] > 1)) onEdge(e[2]);
    });
  }

  E.packageReview = { review: review, LIMITS: LIMITS };
})(typeof window !== 'undefined' ? window : globalThis);
