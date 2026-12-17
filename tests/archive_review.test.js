'use strict';
const test = require('node:test');
const assert = require('node:assert');
require('../web/js/data/archive-review.js');
const review = globalThis.EMS.archiveReview;

test('synthetic review queue supports independent source, domain, review, privacy and issue filters', () => {
  const found = review.filtered({
    sourceType: 'chatgpt_memory',
    domain: 'HUM',
    reviewStatus: 'needs_privacy_review',
    privacyClass: 'hum-private',
    issueCode: 'privacy-review'
  });
  assert.deepStrictEqual(found.map((record) => record.id), ['demo-hum-private-001']);
  assert.strictEqual(found.every((record) => record.synthetic), true);
});

test('restricted and unclassified content is hidden until explicit preview authorization', () => {
  const item = review.record('demo-hum-private-001');
  assert.strictEqual(review.visibleInGeneral(item), false);
  assert.strictEqual(review.canShowContent(item), false);
  assert.strictEqual(review.canShowMetadata(item), false);
  assert.deepStrictEqual(review.authorizePreview(item.id, false), { error: 'explicit-review-required' });
  assert.strictEqual(review.canShowContent(item), false);
  assert.strictEqual(review.canShowMetadata(item), false);
  assert.strictEqual(review.authorizePreview(item.id, true).ok, true);
  assert.strictEqual(review.canShowContent(item), true);
  assert.strictEqual(review.canShowMetadata(item), true);
  assert.strictEqual(review.canShowMetadata(review.record('demo-memory-001')), false);
  assert.strictEqual(review.canShowMetadata(review.record('demo-conversation-001')), false);
  assert.strictEqual(review.canShowMetadata(review.record('demo-mailbox-001')), true);
});

test('review decisions append before/after events without storing content in audit', () => {
  const item = review.record('demo-conversation-001');
  const body = item.content;
  const before = review.audit().length;
  const result = review.decide(item.id, 'accept-for-review');
  const events = review.audit();
  assert.strictEqual(item.reviewStatus, 'accepted_for_review');
  assert.strictEqual(events.length, before + 1);
  assert.strictEqual(Object.isFrozen(result.event), true);
  assert.deepStrictEqual([result.event.before, result.event.after], ['pending', 'accepted_for_review']);
  assert.strictEqual(JSON.stringify(events).includes(body), false);
  assert.strictEqual(review.decide(item.id, 'import').error, 'invalid-review-decision');
});

test('duplicate mailbox identifiers remain distinct and mailbox status changes are audited', () => {
  const duplicates = review.mailboxThreads()[0].messages;
  assert.strictEqual(duplicates.length, 2);
  assert.strictEqual(duplicates[0].originalIdentifier, duplicates[1].originalIdentifier);
  assert.notStrictEqual(duplicates[0].id, duplicates[1].id);
  const before = review.audit().length;
  assert.strictEqual(review.setMailboxStatus(duplicates[0].id, 'in_progress').ok, true);
  assert.strictEqual(review.audit().length, before + 1);
  assert.deepStrictEqual(
    [review.audit().at(-1).before, review.audit().at(-1).after],
    ['unread', 'in_progress']
  );
  assert.strictEqual(review.setMailboxStatus(duplicates[0].id, 'invalid').error, 'invalid-mailbox-status');
});

test('archive prototype has no export path and declares all fixtures synthetic', () => {
  assert.strictEqual('exportRecords' in review, false);
  assert.strictEqual('apply' in review, false);
  assert.strictEqual('persist' in review, false);
  assert.strictEqual(review.records.every((record) => record.synthetic), true);
});
