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
require('../web/js/application/workspaces.js');
const E = globalThis.EMS;
function fixture() {
  const app = E.application.create({ storage: E.store.memoryStorage(), clock: () => '2026-12-16T12:00:00.000Z' });
  app.repository.saveRecord('habits', { title: 'Private routine', status: 'Active' });
  app.repository.saveRecord('notes', { title: 'Research note' });
  app.repository.saveTask({ title: 'ACA task', system: 'EMS ACA' });
  return { app, workspaces: E.application.createWorkspaces(app.repository, E.schema) };
}
test('workspace read model validates dependencies and rejects unknown collection names', () => {
  assert.throws(() => E.application.createWorkspaces(null, E.schema), /workspaces-repository-required/);
  assert.throws(() => E.application.createWorkspaces({}, null), /workspaces-repository-required|workspaces-schema-required/);
  const f = fixture();
  assert.throws(() => f.workspaces.list('not-a-collection'), /unknown-workspace-collection/);
  assert.ok(Object.isFrozen(f.workspaces));
});
test('workspace ownership follows the existing schema without inventing new system categories', () => {
  const f = fixture();
  const aca = f.workspaces.collectionsFor('aca').map(x => x.key);
  const hum = f.workspaces.collectionsFor('hum').map(x => x.key);
  assert.ok(aca.includes('courses'));
  assert.ok(hum.includes('habits'));
  assert.equal(f.workspaces.collectionsFor('unknown-system').length, 0);
});
test('collection snapshots are detached so UI consumers cannot mutate persisted records', () => {
  const f = fixture();
  const rows = f.workspaces.list('habits');
  rows[0].title = 'Tampered';
  rows.push({ title: 'Injected' });
  assert.equal(f.app.repository.state.habits.length, 1);
  assert.equal(f.app.repository.state.habits[0].title, 'Private routine');
});
test('task projections preserve existing system filters and detached values', () => {
  const f = fixture();
  const rows = f.workspaces.listTasks('EMS ACA');
  assert.equal(rows.length, 1);
  rows[0].title = 'Tampered';
  assert.equal(f.app.repository.state.tasks[0].title, 'ACA task');
});

test('specialist workspace UI delegates collection reads to the workspace service', () => {
  const source = fs.readFileSync(path.join(__dirname, '../web/js/ui/modules.js'), 'utf8');
  const index = fs.readFileSync(path.join(__dirname, '../web/index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(__dirname, '../web/sw.js'), 'utf8');
  assert.ok(source.includes('K.workspaces.list(c)'));
  assert.ok(!source.includes('return store.state[c]'));
  assert.ok(index.includes('js/application/workspaces.js'));
  assert.ok(sw.includes('js/application/workspaces.js'));
});
