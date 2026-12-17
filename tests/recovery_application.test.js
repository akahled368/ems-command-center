'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
require('../web/js/core/model.js');
require('../web/js/core/schema.js');
require('../web/js/core/store.js');
require('../web/js/platform/repository.js');
require('../web/js/platform/application.js');
require('../web/js/application/recovery.js');
const E = globalThis.EMS;
const NOW = '2026-12-16T12:00:00.000Z';
function fixture() {
  const app = E.application.create({ storage: E.store.memoryStorage(), clock: () => NOW });
  const recovery = E.application.createRecovery(app.repository, E.store);
  return { app, recovery };
}
test('recovery service validates its dependencies and exposes a stable immutable boundary', () => {
  assert.throws(() => E.application.createRecovery(null, E.store), /recovery-repository-required/);
  assert.throws(() => E.application.createRecovery({}, {}), /recovery-store-tools-required/);
  const f = fixture();
  assert.ok(Object.isFrozen(f.recovery));
});
test('audit history is filtered, newest-first, and detached from persisted audit records', () => {
  const f = fixture();
  const task = f.app.repository.saveTask({ title: 'Audit task', system: 'EMS OS' }).task;
  f.app.repository.saveTask({ id: task.id, title: 'Audit task updated', system: 'EMS OS' });
  const history = f.recovery.history({ coll: 'tasks', id: task.id });
  assert.equal(history.length, 2);
  assert.equal(history[0].action, 'update');
  history[0].title = 'tampered';
  assert.notEqual(f.recovery.history({ coll: 'tasks', id: task.id })[0].title, 'tampered');
});
test('backup export and parse preserve the existing schema and data envelope', () => {
  const f = fixture();
  f.app.repository.saveRecord('notes', { title: 'Recovery note', body: 'Keep unchanged' });
  const backup = f.recovery.exportBackup();
  const parsed = f.recovery.parseImport(backup, NOW);
  assert.equal(parsed.full, true);
  assert.equal(parsed.data.notes[0].title, 'Recovery note');
  assert.equal(JSON.parse(backup).schema, E.store.SCHEMA);
});
test('restore plan, restore, undo and integrity preserve existing recovery semantics', () => {
  const f = fixture();
  f.app.repository.saveRecord('notes', { title: 'Before restore' });
  const backup = f.recovery.parseImport(f.recovery.exportBackup(), NOW);
  f.app.repository.saveRecord('notes', { title: 'After backup' });
  const plan = f.recovery.planRestore(backup);
  assert.equal(plan.full, true);
  assert.equal(plan.valid, true);
  assert.equal(f.recovery.restoreAll(backup).error, undefined);
  assert.equal(f.app.repository.state.notes.length, 1);
  assert.equal(f.recovery.hasUndo(), true);
  assert.deepEqual(f.recovery.undoImport(), {});
  assert.equal(f.app.repository.state.notes.length, 2);
  assert.deepEqual(f.recovery.integrity(), []);
});
test('import planning and application remain delegated to the existing store adapter', () => {
  const f = fixture();
  const incoming = f.recovery.parseImport(JSON.stringify([{ name: 'Imported task', system: 'EMS OS' }]), NOW);
  const plan = f.recovery.planImport(incoming);
  assert.equal(plan.add.length, 1);
  assert.deepEqual(f.recovery.applyImport(plan, false), {});
  assert.equal(f.app.repository.listTasks().length, 1);
});
