'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
require('../web/js/core/model.js');
require('../web/js/core/schema.js');
require('../web/js/core/store.js');
require('../web/js/platform/repository.js');
require('../web/js/platform/application.js');
require('../web/js/application/mailbox.js');

const E = globalThis.EMS;
const NOW = '2026-12-16T10:00:00.000Z';

function fixture() {
  const app = E.application.create({ storage: E.store.memoryStorage(), clock: () => NOW });
  const mailbox = E.application.createMailbox(app.repository);
  const project = app.repository.saveRecord('projects', { title: 'Mailbox project', system: 'EMS OS' }).record;
  const first = mailbox.save({ title: 'First handoff', channel: 'Claude', externalId: 'msg-001', threadId: 'thread-a', summary: 'Review architecture', projectId: project.id }).record;
  const second = mailbox.save({ title: 'Duplicate handoff', channel: 'Claude', externalId: 'msg-001', threadId: 'thread-a', summary: 'Same external ID' }).record;
  const third = mailbox.save({ title: 'Different channel ID', channel: 'Grok', externalId: 'msg-001', threadId: 'thread-b' }).record;
  return { app, mailbox, project, first, second, third };
}

test('Mailbox service validates its repository contract and is immutable', () => {
  assert.throws(() => E.application.createMailbox(null), /mailbox-repository-required/);
  assert.throws(() => E.application.createMailbox({}), /mailbox-repository-method-required/);
  const service = E.application.createMailbox({ listMailbox() { return []; }, find() { return null; }, saveRecord() { return {}; }, removeRecord() { return {}; } });
  assert.ok(Object.isFrozen(service));
});

test('Mailbox defaults to personal privacy and supports thread, channel, status and text queries', () => {
  const f = fixture();
  assert.equal(f.first.privacy, 'Personal');
  assert.equal(f.mailbox.list().length, 3);
  assert.equal(f.mailbox.forThread('thread-a').length, 2);
  assert.equal(f.mailbox.list({ channel: 'Claude' }).length, 2);
  assert.equal(f.mailbox.list({ query: 'architecture' }).length, 1);
});

test('Mailbox groups linked messages into threads and keeps unthreaded messages separate', () => {
  const f = fixture();
  const unthreaded = f.mailbox.save({ title: 'Unthreaded handoff', channel: 'Manual' }).record;
  const threads = f.mailbox.threads();
  assert.deepEqual(threads.map(thread => thread.threadId), ['', 'thread-b', 'thread-a']);
  assert.deepEqual(threads[0].messages.map(message => message.id), [unthreaded.id]);
  assert.deepEqual(threads[2].messages.map(message => message.id), [f.second.id, f.first.id]);
});

test('Duplicate external IDs are conflicts, remain separate, and are never auto-merged or renumbered', () => {
  const f = fixture();
  const groups = f.mailbox.duplicateGroups();
  assert.equal(groups.length, 1);
  assert.equal(groups[0].externalId, 'msg-001');
  assert.deepEqual(groups[0].records.map(x => x.id), [f.first.id, f.second.id]);
  assert.equal(f.mailbox.list().length, 3);
  assert.equal(f.mailbox.find(f.first.id).externalId, f.mailbox.find(f.second.id).externalId);
});

test('Mailbox workflow transitions are guarded and recorded in the existing audit log', () => {
  const f = fixture();
  assert.ok(f.mailbox.transition(f.first.id, 'Triaged').record);
  assert.ok(f.mailbox.transition(f.first.id, 'Actioned').record);
  assert.deepEqual(f.mailbox.transition(f.first.id, 'New'), { errors: ['invalid-mailbox-transition:Actioned:New'] });
  assert.equal(f.mailbox.find(f.first.id).status, 'Actioned');
  const events = f.app.repository.state.audit.filter(event => event.coll === 'mailbox' && event.id === f.first.id);
  assert.equal(events.length, 3);
  assert.deepEqual(events[2].fields.map(field => field.field), ['status']);
});

test('Mailbox project references unlink safely and leave other message content intact', () => {
  const f = fixture();
  assert.deepEqual(f.app.repository.integrity(), []);
  assert.deepEqual(f.app.repository.removeRecord('projects', f.project.id), {});
  assert.equal(f.mailbox.find(f.first.id).projectId, '');
  assert.equal(f.mailbox.find(f.first.id).title, 'First handoff');
  assert.deepEqual(f.app.repository.integrity(), []);
});

test('Old persisted stores without a mailbox collection load with an empty mailbox', () => {
  const storage = E.store.memoryStorage();
  const original = E.application.create({ storage, clock: () => NOW });
  original.repository.saveRecord('notes', { title: 'Old note' });
  const oldState = JSON.parse(storage.getItem(E.store.KEY));
  delete oldState.mailbox;
  storage.setItem(E.store.KEY, JSON.stringify(oldState));
  const reopened = E.application.create({ storage, clock: () => NOW });
  assert.equal(reopened.repository.listMailbox().length, 0);
  assert.equal(reopened.repository.find('notes', oldState.notes[0].id).title, 'Old note');
  assert.deepEqual(reopened.repository.integrity(), []);
});

test('Mailbox is excluded from global search and exposed through the OS workspace and offline shell', () => {
  const root = path.join(__dirname, '..');
  const schema = fs.readFileSync(path.join(root, 'web/js/core/schema.js'), 'utf8');
  const search = fs.readFileSync(path.join(root, 'web/js/application/search.js'), 'utf8');
  const modules = fs.readFileSync(path.join(root, 'web/js/ui/modules.js'), 'utf8');
  const records = fs.readFileSync(path.join(root, 'web/js/ui/records.js'), 'utf8');
  const index = fs.readFileSync(path.join(root, 'web/index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'web/sw.js'), 'utf8');
  assert.match(schema, /mailbox: \{ sys: 'os', private: 1/);
  assert.ok(search.includes('if (!spec || spec.private || spec.hidden) return;'));
  assert.match(modules, /K\.mailbox\.list\(\)/);
  assert.match(records, /K\.mailbox\.transition\(record\.id, status\)/);
  assert.match(index, /js\/application\/mailbox\.js/);
  assert.match(sw, /js\/application\/mailbox\.js/);
});
