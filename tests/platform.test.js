'use strict';
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert');
require('../web/js/core/model.js');
require('../web/js/core/schema.js');
require('../web/js/core/store.js');
require('../web/js/platform/repository.js');
require('../web/js/platform/application.js');

const E = globalThis.EMS;
const NOW = '2026-12-16T10:00:00.000Z';

test('composition root exposes a stable repository port backed by the memory adapter', () => {
  const app = E.application.create({ clock: () => NOW });
  const repo = app.repository;
  assert.ok(Object.isFrozen(repo));
  assert.strictEqual(repo.status, 'ok');
  assert.deepStrictEqual(repo.state.tasks, []);
  assert.deepStrictEqual(repo.listTasks(), []);
  assert.deepStrictEqual(repo.listProjects(), []);
  const saved = repo.saveTask({ title: 'Architecture test', system: 'EMS OS' });
  assert.strictEqual(saved.task.title, 'Architecture test');
  assert.strictEqual(repo.find('tasks', saved.task.id).id, saved.task.id);
  assert.strictEqual(repo.listTasks()[0].id, saved.task.id);
  assert.strictEqual(repo.state.audit.length, 1);
  const project = repo.saveRecord('projects', { title: 'Project port test', system: 'EMS OS' });
  assert.strictEqual(repo.listProjects()[0].id, project.record.id);
});

test('repository port preserves backup, restore and integrity operations', () => {
  const app = E.application.create({ clock: () => NOW });
  const repo = app.repository;
  repo.saveTask({ title: 'Backup test', system: 'EMS OS' });
  const backup = repo.exportBackup();
  const parsed = E.store.parseImport(backup, NOW);
  assert.strictEqual(parsed.error, undefined);
  assert.strictEqual(parsed.full, true);
  assert.deepStrictEqual(repo.integrity(), []);
  const target = E.application.create({ clock: () => NOW }).repository;
  assert.deepStrictEqual(target.restoreAll(parsed), {});
  assert.strictEqual(target.state.tasks.length, 1);
  assert.strictEqual(target.state.tasks[0].title, 'Backup test');
});

test('repository contract rejects incomplete adapters', () => {
  assert.throws(() => E.platform.createRepository({}), /repository-method-required/);
});

test('repository does not expose the concrete adapter or storage internals', () => {
  const app = E.application.create();
  assert.strictEqual('adapter' in app.repository, false);
  assert.strictEqual('storage' in app.repository, false);
});

test('composition root owns storage selection and exposes preference ports', () => {
  const app = E.application.create({ clock: () => NOW });
  assert.strictEqual(typeof app.storageVolatile, 'boolean');
  app.setPreference('ems-lang', 'en');
  assert.strictEqual(app.getPreference('ems-lang'), 'en');
  assert.strictEqual('storage' in app, false);
});


test('presentation modules do not access browser persistence directly', () => {
  const root = path.join(__dirname, '..');
  const kit = fs.readFileSync(path.join(root, 'web/js/ui/kit.js'), 'utf8');
  const appUi = fs.readFileSync(path.join(root, 'web/js/ui/app.js'), 'utf8');
  assert.doesNotMatch(kit, /localStorage|E\.store\.createStore/);
  assert.doesNotMatch(appUi, /localStorage|K\.storage\b/);
});
