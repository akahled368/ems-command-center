'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
require('../web/js/core/model.js');
require('../web/js/core/schema.js');
require('../web/js/core/store.js');
require('../web/js/platform/repository.js');
require('../web/js/platform/application.js');
require('../web/js/application/tasks.js');

const E = globalThis.EMS;
const NOW = '2026-12-16T10:00:00.000Z';

test('Tasks application service validates its repository contract', () => {
  assert.throws(() => E.application.createTasks(null), /tasks-repository-required/);
  assert.throws(() => E.application.createTasks({ state: { tasks: [] } }), /tasks-repository-method-required/);
  assert.throws(() => E.application.createTasks({
    find() {}, saveTask() {}, setFocus() {}
  }), /tasks-repository-method-required:listTasks/);
});

test('Tasks application service delegates list, find, save and focus use cases', () => {
  const task = { id: 'task-1', title: 'Synthetic task' };
  const calls = [];
  const repository = {
    listTasks() { calls.push(['list']); return [task]; },
    find(collection, id) { calls.push(['find', collection, id]); return task; },
    saveTask(input) { calls.push(['save', input]); return { task: input }; },
    setFocus(id, focus) { calls.push(['focus', id, focus]); return {}; }
  };
  const tasks = E.application.createTasks(repository);
  assert.ok(Object.isFrozen(tasks));
  const listed = tasks.list();
  assert.deepStrictEqual(listed, [task]);
  assert.notStrictEqual(listed, tasks.list());
  assert.strictEqual(tasks.find('task-1'), task);
  const input = { title: 'Saved through service' };
  assert.deepStrictEqual(tasks.save(input), { task: input });
  assert.deepStrictEqual(tasks.setFocus('task-1', 'main'), {});
  assert.deepStrictEqual(calls.map(call => call[0]), ['list', 'find', 'save', 'focus']);
});

test('Tasks application service works with the existing store adapter without changing its task rules', () => {
  const app = E.application.create({ storage: E.store.memoryStorage(), clock: () => NOW });
  const tasks = E.application.createTasks(app.repository);
  const saved = tasks.save({
    title: 'Application boundary integration',
    system: 'EMS OS',
    status: 'In progress',
    nextAction: 'Verify the application service'
  });
  assert.ok(saved.task);
  assert.strictEqual(tasks.find(saved.task.id).title, 'Application boundary integration');
  assert.deepStrictEqual(tasks.setFocus(saved.task.id, 'main'), {});
  assert.strictEqual(tasks.find(saved.task.id).focus, 'main');
  assert.deepStrictEqual(app.repository.integrity(), []);
});

test('task presentation uses the Tasks application boundary for task-specific reads and writes', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const root = path.join(__dirname, '..');
  const appUi = fs.readFileSync(path.join(root, 'web/js/ui/app.js'), 'utf8');
  const modulesUi = fs.readFileSync(path.join(root, 'web/js/ui/modules.js'), 'utf8');
  const ui = appUi + '\n' + modulesUi;
  assert.doesNotMatch(ui, /store\.state\.tasks|store\.saveTask|store\.setFocus|store\.find\(['"]tasks['"]/);
  assert.match(appUi, /K\.tasks\.save\(/);
  assert.match(appUi, /K\.tasks\.setFocus\(/);
  assert.match(modulesUi, /K\.tasks\.list\(/);
});
