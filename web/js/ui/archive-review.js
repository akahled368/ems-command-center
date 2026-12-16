/* Import Review prototype: synthetic in-memory data only; never connected to the live store. */
(function (root) {
  'use strict';
  var E = root.EMS, K = E.ui, h = K.h, t = K.t, data = E.archiveReview;
  var state = { filters: {}, confirmed: Object.create(null) };
  var sourceTypes = ['chatgpt_conversation', 'chatgpt_memory', 'mailbox_message'];
  var reviewStates = ['pending', 'accepted_for_review', 'rejected', 'needs_privacy_review', 'duplicate_candidate', 'conflicting', 'unclassified'];
  var privacyClasses = ['public', 'personal', 'restricted', 'hum-private', 'unknown'];
  var domains = ['OS', 'ACA', 'BUS', 'FIN', 'HUM'];
  var issues = ['none', 'privacy-review', 'duplicate-id'];

  function label(key) { return t('archive.' + key); }
  function optionLabel(value) { return label(value.replace(/[-_]/g, '.')); }
  function choices(id, title, values, current) {
    return h('div', { class: 'field' }, h('label', { for: id }, title),
      h('select', { id: id, onchange: function (event) { state.filters[id] = event.target.value; K.render(); } },
        [h('option', { value: '' }, label('filter.all'))].concat(values.map(function (value) {
          return h('option', { value: value, selected: value === current }, optionLabel(value));
        }))));
  }
  function statusBadge(value, kind) { return K.badge(optionLabel(value), kind || ''); }
  function privacyBadge(value) {
    var kind = value === 'public' ? 'ok' : value === 'personal' ? 'warn' : 'bad';
    return K.badge(optionLabel(value), kind);
  }
  function safeTitle(item) { return data.visibleInGeneral(item) ? item.title : label('restricted.title'); }
  function recordHref(id) { return '#/archive/record/' + encodeURIComponent(id); }
  function summaryList(counts) {
    var keys = Object.keys(counts).sort();
    return keys.length ? h('ul', { class: 'plain small' }, keys.map(function (key) {
      return h('li', null, optionLabel(key), ': ', String(counts[key]));
    })) : K.empty(label('none'));
  }
  function recordRow(item) {
    return h('li', null, h('a', { class: 'row', href: recordHref(item.id) },
      h('span', { class: 'row-title', dir: 'auto' }, safeTitle(item)),
      h('span', { class: 'row-meta' }, statusBadge(item.sourceType), statusBadge(item.reviewStatus),
        privacyBadge(item.privacyClass), item.issueCode !== 'none' ? statusBadge(item.issueCode, 'warn') : null,
        K.badge('SYNTHETIC', 'mock'))));
  }
  function overview() {
    return [
      h('h1', null, label('title')),
      h('p', { class: 'notice mock' }, label('synthetic')),
      h('p', { class: 'notice warn' }, label('client.warning')),
      h('div', { class: 'grid archive-grid' },
        K.section(label('source.counts'), summaryList(data.countBy('sourceType'))),
        K.section(label('review.counts'), summaryList(data.countBy('reviewStatus'))),
        K.section(label('privacy.counts'), summaryList(data.countBy('privacyClass'))),
        K.section(label('conflicts'), summaryList(data.countBy('issueCode')))),
      h('div', { class: 'actions' }, K.btnLink('#/archive/queue', label('queue'), 'primary'),
        K.btnLink('#/archive/mailbox', label('mailbox')), K.btnLink('#/archive/audit', label('audit')))
    ];
  }
  function queue() {
    var filtered = data.filtered({
      sourceType: state.filters.sourceType,
      domain: state.filters.domain,
      reviewStatus: state.filters.reviewStatus,
      privacyClass: state.filters.privacyClass,
      issueCode: state.filters.issueCode
    });
    return [
      h('a', { class: 'backlink', href: '#/archive' }, label('overview')),
      h('h1', null, label('queue')),
      h('p', { class: 'notice mock' }, label('synthetic')),
      h('div', { class: 'grid archive-filters' },
        choices('sourceType', label('source'), sourceTypes, state.filters.sourceType),
        choices('domain', label('domain'), domains, state.filters.domain),
        choices('reviewStatus', label('review'), reviewStates, state.filters.reviewStatus),
        choices('privacyClass', label('privacy'), privacyClasses, state.filters.privacyClass),
        choices('issueCode', label('issue'), issues, state.filters.issueCode)),
      h('p', { class: 'muted small', 'aria-live': 'polite' }, label('results') + ': ' + filtered.length),
      filtered.length ? h('ul', { class: 'list' }, filtered.map(recordRow)) : K.empty(label('none'))
    ];
  }
  function decisionButtons(item) {
    var actions = [
      ['accept-for-review', 'accept'], ['reject', 'reject'],
      ['needs-privacy-review', 'needs.privacy'], ['duplicate', 'duplicate'],
      ['conflict', 'conflict'], ['unresolved', 'unresolved']
    ];
    return h('div', { class: 'actions' }, actions.map(function (action) {
      return h('button', { class: 'btn' + (action[0] === 'accept-for-review' ? ' primary' : ''),
        type: 'button', onclick: function () { data.decide(item.id, action[0]); K.render(); } }, label(action[1]));
    }));
  }
  function detail(id) {
    var item = data.record(id);
    if (!item) return [h('h1', null, t('notfound'))];
    var sensitive = data.needsExplicitPreview(item), allowed = data.canShowContent(item);
    var title = sensitive && !allowed ? label('restricted.title') : item.title;
    var rows = [
      [label('source'), optionLabel(item.sourceType)], [label('provider'), item.provider],
      [label('source.date'), item.sourceDate || label('unknown')],
      [label('domain'), item.domainTags.join(', ')], [label('system'), item.systemCodes.join(', ')],
      [label('privacy'), optionLabel(item.privacyClass)], [label('review'), optionLabel(item.reviewStatus)]
    ];
    if (data.canShowMetadata(item)) {
      if (item.sourceRef) rows.push([label('source.ref'), item.sourceRef]);
      if (item.originalIdentifier) rows.push([label('original.id'), item.originalIdentifier]);
    }
    var relationships = item.relationshipRefs && item.relationshipRefs.length
      ? item.relationshipRefs.map(function (relatedId) {
        var related = data.record(relatedId);
        return related && data.canShowMetadata(related)
          ? K.a(recordHref(relatedId), '', K.bdi(safeTitle(related)))
          : K.bdi(label('restricted.title'));
      }) : K.empty(label('none'));
    var preview;
    if (allowed) preview = h('div', { class: 'panel archive-preview' }, h('h2', null, label('preview')), h('p', { dir: 'auto' }, item.content));
    else {
      var checkbox = h('input', { type: 'checkbox', id: 'archive-review-confirm',
        checked: !!state.confirmed[item.id], onchange: function (event) {
          state.confirmed[item.id] = event.target.checked;
          var button = root.document.getElementById('archive-review-reveal');
          if (button) button.disabled = !event.target.checked;
        } });
      preview = h('div', { class: 'notice warn' }, h('p', null, label('preview.hidden')),
        h('div', { class: 'archive-confirm' }, checkbox,
          h('label', { for: 'archive-review-confirm' }, label('preview.confirm'))),
        h('button', { class: 'btn', id: 'archive-review-reveal', type: 'button', disabled: !state.confirmed[item.id],
          onclick: function () {
            if (!state.confirmed[item.id]) return;
            data.authorizePreview(item.id, true);
            K.render();
          } }, label('preview.reveal')));
    }
    return [
      h('a', { class: 'backlink', href: '#/archive/queue' }, label('queue')),
      h('h1', { dir: 'auto' }, title),
      h('p', { class: 'row-meta' }, K.badge('SYNTHETIC', 'mock'), statusBadge(item.reviewStatus),
        privacyBadge(item.privacyClass), item.issueCode === 'duplicate-id' ? statusBadge(item.issueCode, 'bad') : null),
      h('p', { class: 'notice warn' }, label('detail.limit')),
      h('dl', { class: 'panel archive-metadata' }, rows.map(function (row) {
        return [h('dt', null, row[0]), h('dd', { dir: 'auto' }, row[1])];
      })),
      K.section(label('relationships'), relationships),
      preview,
      K.section(label('decision'), h('div', null, h('p', { class: 'muted small' }, label('decision.limit')), decisionButtons(item))),
      K.section(label('audit'), auditList(data.audit().filter(function (event) { return event.recordId === id; })))
    ];
  }
  function mailbox() {
    var threads = data.mailboxThreads();
    return [
      h('a', { class: 'backlink', href: '#/archive' }, label('overview')),
      h('h1', null, label('mailbox')),
      h('p', { class: 'notice mock' }, label('synthetic')),
      h('p', { class: 'muted small' }, label('mailbox.limit')),
      threads.length ? threads.map(function (thread) {
        var threadPreviewAllowed = thread.messages.every(data.canShowContent);
        return K.section(threadPreviewAllowed ? thread.subject : label('restricted.title'),
          thread.messages.map(function (item) {
            var duplicate = item.issueCode === 'duplicate-id';
            var metadataVisible = data.canShowMetadata(item);
            return h('article', { class: 'panel mailbox-message' },
              h('div', { class: 'row-meta' }, statusBadge(item.direction), statusBadge(item.mailboxStatus),
                privacyBadge(item.privacyClass), duplicate ? K.badge(label('duplicate.warning'), 'bad') : null),
              h('p', { class: 'small' }, label('original.id') + ': ', K.bdi(metadataVisible ? item.originalIdentifier : label('restricted.title'))),
              h('p', { class: 'small', dir: 'auto' }, label('sender') + ': ', metadataVisible ? item.sender : label('restricted.title')),
              h('p', null, K.a(recordHref(item.id), '', label('open.record'))),
              h('div', { class: 'field' }, h('label', { for: 'mailbox-' + item.id }, label('mailbox.status')),
                h('select', { id: 'mailbox-' + item.id, onchange: function (event) {
                  data.setMailboxStatus(item.id, event.target.value);
                  K.render();
                } }, data.statuses.map(function (status) {
                  return h('option', { value: status, selected: status === item.mailboxStatus }, optionLabel(status));
                }))),
              data.canShowContent(item) ? h('p', { class: 'archive-preview', dir: 'auto' }, item.content) :
                h('p', { class: 'muted small' }, label('preview.hidden')));
          }));
      }) : K.empty(label('none'))
    ];
  }
  function auditList(events) {
    if (!events.length) return K.empty(label('audit.empty'));
    return h('ol', { class: 'archive-audit' }, events.slice().reverse().map(function (event) {
      return h('li', { class: 'panel' },
        h('p', { class: 'row-meta' }, K.badge('SYNTHETIC', 'mock'), K.badge(event.eventType)),
        h('p', { class: 'small' }, label('record.id') + ': ', K.bdi(event.recordId)),
        h('p', { class: 'small' }, label('actor') + ': ', event.actor),
        h('p', { class: 'small' }, label('before.after') + ': ', K.bdi(event.before), ' → ', K.bdi(event.after)),
        h('time', { class: 'muted small', datetime: event.at }, event.at));
    }));
  }
  function auditView() {
    return [h('a', { class: 'backlink', href: '#/archive' }, label('overview')),
      h('h1', null, label('audit')), h('p', { class: 'notice mock' }, label('synthetic')),
      h('p', { class: 'muted small' }, label('audit.limit')), auditList(data.audit())];
  }
  K.archiveReviewView = function (parts) {
    var view = parts[0] || 'overview';
    if (view === 'overview') return overview();
    if (view === 'queue') return queue();
    if (view === 'record') return detail(parts[1]);
    if (view === 'mailbox') return mailbox();
    if (view === 'audit') return auditView();
    return [h('h1', null, t('notfound'))];
  };
})(window);
