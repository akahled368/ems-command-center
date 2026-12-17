/* Package review screen: choose the three package files, see the dry-run result. Everything stays in memory:
   nothing is saved, imported, uploaded or added to the live store. */
(function (root) {
  'use strict';
  var E = root.EMS, K = E.ui, h = K.h, t = K.t, st = K.st;
  var state = { report: null, error: '', busy: false, filter: 'all' };

  var NAMES = { fixed: ['manifest.json', 'sources.json'] };
  function readFiles(files) {
    var by = {};
    Array.prototype.forEach.call(files, function (f) { by[f.name] = f; });
    if (!by['manifest.json'] || !by['sources.json']) return Promise.reject({ code: 'files-missing' });
    return by['manifest.json'].text().then(function (mt) {
      var manifest;
      try { manifest = JSON.parse(mt); } catch (e) { throw { code: 'invalid-manifest' }; }
      var recName = manifest && typeof manifest.records === 'string' ? manifest.records.split('/').pop() : 'records.jsonl';
      if (!by[recName]) throw { code: 'files-missing' };
      return Promise.all([by['sources.json'].text(), by[recName].text()]).then(function (r) {
        var sources;
        try { sources = JSON.parse(r[0]); } catch (e) { throw { code: 'invalid-source-manifest' }; }
        return E.packageReview.review({ manifest: manifest, sources: sources, records: r[1] });
      });
    });
  }

  function pick() {
    var input = h('input', { type: 'file', multiple: true, accept: '.json,.jsonl,application/json', class: 'visually-hidden', onchange: function () {
      if (!input.files.length) return;
      state.busy = true; state.error = ''; K.render();
      readFiles(input.files).then(function (rep) { state.report = rep; state.busy = false; state.filter = 'all'; K.render(); },
        function (e) { state.report = null; state.busy = false; state.error = e && e.code ? e.code : 'review-failed'; K.render(); });
    } });
    return h('label', { class: 'btn primary file', 'data-mode': 'review' }, t('review.pick'), input);
  }

  function count(label, n, kind) {
    return h('li', null, h('span', { class: 'row' }, h('span', { class: 'row-title' }, label), K.badge(String(n), kind)));
  }
  var OUT_KIND = { rejected: 'bad', conflicting: 'warn', duplicate_candidate: 'warn', unclassified: 'info', accepted_for_review: 'ok' };

  function summary(r) {
    var c = r.counts, priv = r.record_outcomes.filter(function (o) { return o.issue_codes.indexOf('privacy-review-required') >= 0; }).length;
    return K.section(t('review.summary'), h('div', { class: 'panel' },
      h('p', { class: 'muted small' }, t('review.safe')),
      h('ul', { class: 'list' }, [
        count(t('review.records'), r.records_parsed + ' / ' + r.records_seen),
        count(t('review.accepted'), c.accepted_for_review, 'ok'),
        count(t('review.warnings'), r.issues_by_severity.warning, 'warn'),
        count(t('review.errors'), r.issues_by_severity.error, r.issues_by_severity.error ? 'bad' : 'ok'),
        count(t('review.rejected'), c.rejected, c.rejected ? 'bad' : 'ok'),
        count(t('review.privacy'), priv, priv ? 'warn' : 'ok'),
        count(t('review.conflicts'), c.conflicting_records, c.conflicting_records ? 'warn' : 'ok'),
        count(t('review.duplicates'), c.duplicate_candidate_records, 'info'),
        count(t('review.unclassified'), c.unclassified_records, 'info')])));
  }

  function reasons(r) {
    var sev = {};
    r.issues.forEach(function (i) { if (sev[i.code] !== 'error') sev[i.code] = i.severity; });
    var codes = Object.keys(r.issues_by_code).sort(function (a, b) { return r.issues_by_code[b] - r.issues_by_code[a]; });
    if (!codes.length) return K.section(t('review.reasons'), K.empty(t('review.noissues')));
    return K.section(t('review.reasons'), h('ul', { class: 'list' }, codes.map(function (c) {
      return h('li', null, h('span', { class: 'row' }, h('span', { class: 'row-title', dir: 'ltr' }, c),
        h('span', { class: 'row-meta' }, K.badge(sev[c] === 'error' ? t('review.error') : t('review.warning'), sev[c] === 'error' ? 'bad' : 'warn'), K.badge('× ' + r.issues_by_code[c]))));
    })));
  }

  function rows(r) {
    var f = state.filter, list = r.record_outcomes.filter(function (o) { return f === 'all' || o.outcome === f; });
    var chips = ['all', 'rejected', 'conflicting', 'duplicate_candidate', 'unclassified', 'accepted_for_review'].map(function (k) {
      return h('button', { class: 'chip', 'aria-pressed': f === k ? 'true' : 'false', onclick: function () { state.filter = k; K.render(); } }, t('review.f.' + k));
    });
    return K.section(t('review.rows'), [h('div', { class: 'chips' }, chips),
      list.length ? h('ul', { class: 'list' }, list.slice(0, 300).map(function (o) {
        return h('li', null, h('span', { class: 'row' },
          h('span', { class: 'row-title' }, t('review.row') + ' ' + o.row, o.public_title ? ' · ' : '', o.public_title ? h('bdi', null, o.public_title) : null),
          h('span', { class: 'row-meta' }, K.badge(t('review.f.' + o.outcome), OUT_KIND[o.outcome]), o.record_type ? K.badge(o.record_type) : null, o.privacy_class ? K.badge(o.privacy_class) : null),
          o.issue_codes.length ? h('span', { class: 'row-detail', dir: 'ltr' }, o.issue_codes.join(', ')) : null));
      })) : K.empty(t('review.noissues')),
      list.length > 300 ? h('p', { class: 'muted small' }, t('review.more', { n: list.length - 300 })) : null]);
  }

  K.packageReviewView = function () {
    var body = [h('h1', null, t('review.title')), h('div', { class: 'panel' }, h('p', null, t('review.intro')), h('div', { class: 'actions' }, pick(), h('a', { class: 'btn', href: '#/more' }, t('nav.more'))),
      state.busy ? h('p', { class: 'muted' }, t('review.busy')) : null,
      state.error ? h('p', { class: 'notice bad', role: 'alert' }, t('review.err.' + state.error) !== 'review.err.' + state.error ? t('review.err.' + state.error) : t('review.err.generic') + ' (' + state.error + ')') : null)];
    if (state.report) body.push(summary(state.report), reasons(state.report), rows(state.report),
      h('p', { class: 'muted small' }, t('review.nosave')));
    return body;
  };
  K.packageReviewReset = function () { state.report = null; state.error = ''; };
  void st; void NAMES;
})(window);
