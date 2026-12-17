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
require('../web/js/application/decisions.js');

const E = globalThis.EMS;
const NOW = '2026-12-16T10:00:00.000Z';

test('Decisions service validates its repository contract and is immutable', () => {
  assert.throws(() => E.application.createDecisions(null), /decisions-repository-required/);
  assert.throws(() => E.application.createDecisions({}), /decisions-repository-method-required/);
  const service = E.application.createDecisions({
    listDecisions() { return []; }, find() { return null; }, saveRecord() { return {}; }, removeRecord() { return {}; }
  });
  assert.ok(Object.isFrozen(service));
});

test('Decisions service enforces explicit governance transitions', () => {
  const app = E.application.create({ storage: E.store.memoryStorage(), clock: () => NOW });
  const decisions = E.application.createDecisions(app.repository);
  const created = decisions.save({ title: 'Approve synthetic plan', system: 'EMS OS' });
  assert.ok(created.record);
  assert.equal(created.record.status, 'Proposed');
  assert.deepEqual(decisions.transition(created.record.id, 'Rejected'), { record: app.repository.find('decisions', created.record.id) });
  assert.deepEqual(decisions.transition(created.record.id, 'Approved'), { errors: ['invalid-decision-transition:Rejected:Approved'] });
  assert.deepEqual(decisions.save({ id: created.record.id, title: 'Edited title', status: 'Approved' }),
    { errors: ['invalid-decision-transition:Rejected:Approved'] });
  const hold = decisions.save({ id: created.record.id, status: 'Proposed' });
  assert.deepEqual(hold, { errors: ['invalid-decision-transition:Rejected:Proposed'] });
});

test('Decisions support Proposed → On Hold → Approved and record status changes in audit', () => {
  const app = E.application.create({ storage: E.store.memoryStorage(), clock: () => NOW });
  const decisions = E.application.createDecisions(app.repository);
  const created = decisions.save({ title: 'Approval path', system: 'EMS OS' }).record;
  assert.ok(decisions.transition(created.id, 'On Hold').record);
  assert.ok(decisions.transition(created.id, 'Approved').record);
  assert.equal(decisions.find(created.id).status, 'Approved');
  const events = app.repository.state.audit.filter(event => event.coll === 'decisions' && event.id === created.id);
  assert.equal(events.length, 3);
  assert.deepEqual(events[2].fields.map(field => field.field), ['status']);
});

test('Decisions can link to projects and are safely unlinked with an audit event when a project is removed', () => {
  const app = E.application.create({ storage: E.store.memoryStorage(), clock: () => NOW });
  const decisions = E.application.createDecisions(app.repository);
  const project = app.repository.saveRecord('projects', { title: 'Governance project', system: 'EMS OS' }).record;
  const decision = decisions.save({ title: 'Project decision', system: 'EMS OS', projectId: project.id }).record;
  assert.equal(decisions.forProject(project.id)[0].id, decision.id);
  assert.deepEqual(app.repository.removeRecord('projects', project.id), {});
  assert.equal(decisions.find(decision.id).projectId, '');
  assert.ok(app.repository.state.audit.some(event =>
    event.action === 'unlink' && event.coll === 'decisions' && event.id === decision.id &&
    event.fields.some(field => field.field === 'projectId')));
  assert.deepEqual(app.repository.integrity(), []);
});

test('legacy stored decisions without projectId remain readable and treat the relation as unlinked', () => {
  const storage = E.store.memoryStorage();
  const first = E.application.create({ storage, clock: () => NOW });
  const created = first.repository.saveRecord('decisions', { title: 'Legacy shape', system: 'EMS OS' }).record;
  const legacyState = JSON.parse(storage.getItem(E.store.KEY));
  delete legacyState.decisions[0].projectId;
  storage.setItem(E.store.KEY, JSON.stringify(legacyState));
  const reopened = E.application.create({ storage, clock: () => NOW });
  const legacy = reopened.repository.find('decisions', created.id);
  assert.ok(legacy);
  assert.equal(Object.prototype.hasOwnProperty.call(legacy, 'projectId'), false);
  assert.deepEqual(reopened.repository.integrity(), []);
  assert.deepEqual(E.application.createDecisions(reopened.repository).forProject('not-linked'), []);
  const edited = E.application.createDecisions(reopened.repository).save({ id: created.id, title: 'Edited legacy shape' });
  assert.ok(edited.record);
  assert.equal(edited.record.projectId, '');
});

test('decision presentation uses the application service and loads the service offline', () => {
  const root = path.join(__dirname, '..');
  const records = fs.readFileSync(path.join(root, 'web/js/ui/records.js'), 'utf8');
  const index = fs.readFileSync(path.join(root, 'web/index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'web/sw.js'), 'utf8');
  assert.match(records, /K\.decisions\.save\(input\)/);
  assert.match(records, /K\.decisions\.transition\(record\.id, status\)/);
  assert.match(records, /K\.decisions\.list\(\)/);
  assert.doesNotMatch(records, /store\.state\.decisions|store\.find\(['"]decisions['"]|store\.saveRecord\(['"]decisions['"]|store\.removeRecord\(['"]decisions['"]/) ;
  assert.match(index, /js\/application\/decisions\.js/);
  assert.match(sw, /js\/application\/decisions\.js/);
});
