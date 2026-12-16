/* Synthetic-only Import Review workspace data. This module has no storage or network access. */
(function (root) {
  'use strict';
  var E = root.EMS = root.EMS || {};
  var records = [
    {
      id: 'demo-conversation-001', sourceType: 'chatgpt_conversation', provider: 'ChatGPT',
      title: 'Synthetic ChatGPT conversation', content: 'Synthetic conversation body for UI review only.',
      sourceRef: 'SYNTH-CONV-001', sourceDate: null, systemCodes: ['EMS', 'OS'],
      domainTags: ['OS'], relationshipRefs: ['demo-memory-001'], reviewStatus: 'pending', privacyClass: 'personal', issueCode: 'none',
      originalIdentifier: 'synthetic-conversation-id-001', synthetic: true
    },
    {
      id: 'demo-memory-001', sourceType: 'chatgpt_memory', provider: 'ChatGPT',
      title: 'Synthetic ChatGPT memory summary', content: 'Synthetic memory summary; not a transcript.',
      sourceRef: 'SYNTH-MEM-001', sourceDate: null, systemCodes: ['EMS', 'HUM'],
      domainTags: ['HUM'], relationshipRefs: ['demo-conversation-001'], reviewStatus: 'needs_privacy_review', privacyClass: 'unknown',
      issueCode: 'privacy-review', memoryScope: 'synthetic-demo-scope',
      originalIdentifier: 'synthetic-memory-id-001', synthetic: true
    },
    {
      id: 'demo-hum-private-001', sourceType: 'chatgpt_memory', provider: 'ChatGPT',
      title: 'Synthetic HUM-private memory', content: 'Synthetic private preview; contains no owner data.',
      sourceRef: 'SYNTH-HUM-001', sourceDate: null, systemCodes: ['EMS', 'HUM'],
      domainTags: ['HUM'], relationshipRefs: ['demo-conversation-001'], reviewStatus: 'needs_privacy_review', privacyClass: 'hum-private',
      issueCode: 'privacy-review', memoryScope: 'synthetic-HUM-demo-scope',
      originalIdentifier: 'synthetic-hum-memory-id-001', synthetic: true
    },
    {
      id: 'demo-mailbox-001', sourceType: 'mailbox_message', provider: 'Mailbox',
      title: 'Synthetic mailbox message A', content: 'Synthetic inbound mailbox body for UI review only.',
      sourceRef: 'SYNTH-MAIL-001', sourceDate: null, systemCodes: ['EMS', 'BUS'],
      domainTags: ['BUS'], reviewStatus: 'pending', privacyClass: 'public', issueCode: 'duplicate-id',
      originalIdentifier: 'synthetic-message-id-duplicate', threadRef: 'demo-thread-001',
      direction: 'inbound', mailboxStatus: 'unread', sender: 'synthetic-sender-a@example.invalid',
      recipients: ['synthetic-owner@example.invalid'], subject: 'Synthetic supplier thread', synthetic: true
    },
    {
      id: 'demo-mailbox-002', sourceType: 'mailbox_message', provider: 'Mailbox',
      title: 'Synthetic mailbox message B', content: 'Synthetic outbound mailbox body for UI review only.',
      sourceRef: 'SYNTH-MAIL-002', sourceDate: null, systemCodes: ['EMS', 'BUS'],
      domainTags: ['BUS'], reviewStatus: 'conflicting', privacyClass: 'public', issueCode: 'duplicate-id',
      originalIdentifier: 'synthetic-message-id-duplicate', threadRef: 'demo-thread-001',
      direction: 'outbound', mailboxStatus: 'sent', sender: 'synthetic-owner@example.invalid',
      recipients: ['synthetic-sender-a@example.invalid'], subject: 'Synthetic supplier thread', synthetic: true
    }
  ];
  var audit = [];
  var revealed = Object.create(null);
  var statuses = ['unread', 'in_progress', 'replied', 'sent', 'archived', 'blocked'];
  var privacySensitive = ['personal', 'restricted', 'hum-private', 'unknown'];

  function record(id) { return records.filter(function (item) { return item.id === id; })[0] || null; }
  function visibleInGeneral(item) {
    return ['restricted', 'hum-private', 'unknown'].indexOf(item.privacyClass || 'unknown') < 0 &&
      item.reviewStatus !== 'needs_privacy_review';
  }
  function needsExplicitPreview(item) {
    return privacySensitive.indexOf(item.privacyClass || 'unknown') >= 0 ||
      item.reviewStatus === 'needs_privacy_review';
  }
  function canShowMetadata(item) { return !needsExplicitPreview(item) || !!revealed[item.id]; }
  function canShowContent(item) { return canShowMetadata(item); }
  function filtered(filters) {
    filters = filters || {};
    return records.filter(function (item) {
      return (!filters.sourceType || item.sourceType === filters.sourceType) &&
        (!filters.domain || item.domainTags.indexOf(filters.domain) >= 0) &&
        (!filters.reviewStatus || item.reviewStatus === filters.reviewStatus) &&
        (!filters.privacyClass || item.privacyClass === filters.privacyClass) &&
        (!filters.issueCode || item.issueCode === filters.issueCode) &&
        (!filters.query || visibleInGeneral(item) && item.title.toLowerCase().indexOf(filters.query.toLowerCase()) >= 0);
    });
  }
  function countBy(key) {
    return records.reduce(function (counts, item) {
      var value = item[key] || 'unknown';
      counts[value] = (counts[value] || 0) + 1;
      return counts;
    }, {});
  }
  function appendEvent(item, type, before, after) {
    var event = {
      id: 'demo-audit-' + (audit.length + 1),
      recordId: item.id,
      eventType: type,
      before: before,
      after: after,
      actor: 'Synthetic demo reviewer',
      at: new Date().toISOString(),
      synthetic: true
    };
    audit.push(Object.freeze(event));
    return event;
  }
  function decide(id, decision) {
    var item = record(id), next = {
      'accept-for-review': 'accepted_for_review',
      reject: 'rejected',
      'needs-privacy-review': 'needs_privacy_review',
      duplicate: 'duplicate_candidate',
      conflict: 'conflicting',
      unresolved: 'unclassified'
    }[decision];
    if (!item || !next) return { error: 'invalid-review-decision' };
    var before = item.reviewStatus;
    item.reviewStatus = next;
    if (decision === 'needs-privacy-review') item.privacyClass = item.privacyClass === 'public' ? 'unknown' : item.privacyClass;
    return { event: appendEvent(item, 'review-decision:' + decision, before, next) };
  }
  function authorizePreview(id, confirmed) {
    var item = record(id);
    if (!item) return { error: 'record-not-found' };
    if (!needsExplicitPreview(item)) return { error: 'preview-review-not-required' };
    if (confirmed !== true) return { error: 'explicit-review-required' };
    if (!revealed[id]) {
      revealed[id] = true;
      appendEvent(item, 'sensitive-preview-authorized', 'hidden', 'revealed-in-this-tab');
    }
    return { ok: true };
  }
  function setMailboxStatus(id, next) {
    var item = record(id);
    if (!item || item.sourceType !== 'mailbox_message' || statuses.indexOf(next) < 0) return { error: 'invalid-mailbox-status' };
    var before = item.mailboxStatus;
    if (before !== next) {
      item.mailboxStatus = next;
      appendEvent(item, 'mailbox-status', before, next);
    }
    return { ok: true };
  }
  function mailboxThreads() {
    var threads = {};
    records.filter(function (item) { return item.sourceType === 'mailbox_message'; }).forEach(function (item) {
      var thread = threads[item.threadRef] || { id: item.threadRef, subject: item.subject, messages: [] };
      thread.messages.push(item);
      threads[item.threadRef] = thread;
    });
    return Object.keys(threads).map(function (id) { return threads[id]; });
  }

  E.archiveReview = {
    records: records,
    statuses: statuses.slice(),
    record: record,
    filtered: filtered,
    countBy: countBy,
    visibleInGeneral: visibleInGeneral,
    needsExplicitPreview: needsExplicitPreview,
    canShowMetadata: canShowMetadata,
    canShowContent: canShowContent,
    mailboxThreads: mailboxThreads,
    audit: function () { return audit.slice(); },
    decide: decide,
    authorizePreview: authorizePreview,
    setMailboxStatus: setMailboxStatus
  };
})(typeof window !== 'undefined' ? window : globalThis);
