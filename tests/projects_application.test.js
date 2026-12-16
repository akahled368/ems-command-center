'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
require('../web/js/core/model.js');
require('../web/js/core/schema.js');
require('../web/js/core/store.js');
require('../web/js/platform/repository.js');
require('../web/js/platform/application.js');
require('../web/js/application/tasks.js');
require('../web/js/application/projects.js');

const E = globalThis.EMS;
const NOW = '2026-12-16T10:00:00.000Z';

test('Projects application service validates repository and Tasks contracts', () => {
  assert.throws(() => E.application.createProjects(null, {}), /projects-repository-required/);
  assert.throws(() => E.application.createProjects({}, null), /projects-tasks-service-required/);
  assert.throws(() => E.application.createProjects({
    listProjects() {}, find() {}, saveRecord() {}, removeRecord() {}
  }, {}), /projects-tasks-service-method-required:list/);
});

test('Projects application service delegates CRUD and linked-task queries', () => {
  const project = { id: 'project-1', title: 'Synthetic project' };
  const task = { id: 'task-1', projectId: 'project-1' };
  const calls = [];
  const repository = {
    listProjects() { calls.push('list'); return [project]; },
    find(collection, id) { calls.push(['find', collection, id]); return project; },
    saveRecord(collection, input) { calls.push(['save', collection, input]); return { record: input }; },
    removeRecord(collection, id) { calls.push(['remove', collection, id]); return {}; }
  };
  const tasks = { list() { calls.push('tasks'); return [task, { id: 'task-2', projectId: '' }]; } };
  const projects = E.application.createProjects(repository, tasks);
  assert.ok(Object.isFrozen(projects));
  assert.deepStrictEqual(projects.list(), [project]);
  assert.strictEqual(projects.find('project-1'), project);
  assert.deepStrictEqual(projects.save({ title: 'Saved' }), { record: { title: 'Saved' } });
  assert.deepStrictEqual(projects.remove('project-1'), {});
  assert.deepStrictEqual(projects.tasksFor('project-1'), [task]);
  assert.deepStrictEqual(calls.map(call => Array.isArray(call) ? call[0] : call),
    ['list', 'find', 'save', 'remove', 'tasks']);
});

test('Projects service integrates with the existing store and preserves task unlink behavior', () => {
  const app = E.application.create({ storage: E.store.memoryStorage(), clock: () => NOW });
  const tasks = E.application.createTasks(app.repository);
  const projects = E.application.createProjects(app.repository, tasks);
  const saved = projects.save({
    title: 'Projects boundary integration',
    system: 'EMS OS',
    status: 'In progress'
  });
  assert.ok(saved.record);
  const task = tasks.save({
    title: 'Linked task',
    system: 'EMS OS',
    status: 'In progress',
    projectId: saved.record.id
  });
  assert.ok(task.task);
  assert.deepStrictEqual(projects.tasksFor(saved.record.id).map(item => item.id), [task.task.id]);
  assert.deepStrictEqual(projects.remove(saved.record.id), {});
  assert.strictEqual(projects.find(saved.record.id), null);
  assert.strictEqual(tasks.find(task.task.id).projectId, '');
  assert.deepStrictEqual(app.repository.integrity(), []);
});

test('project presentation operations use the Projects application boundary', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const root = path.join(__dirname, '..');
  const records = fs.readFileSync(path.join(root, 'web/js/ui/records.js'), 'utf8');
  const appUi = fs.readFileSync(path.join(root, 'web/js/ui/app.js'), 'utf8');
  const modulesUi = fs.readFileSync(path.join(root, 'web/js/ui/modules.js'), 'utf8');
  const index = fs.readFileSync(path.join(root, 'web/index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'web/sw.js'), 'utf8');
  assert.match(records, /K\.projects\.save\(input\)/);
  assert.match(records, /K\.projects\.remove\(id\)/);
  assert.match(records, /K\.projects\.list\(\)/);
  assert.match(appUi, /K\.projects\.find\(/);
  assert.match(modulesUi, /K\.projects\.tasksFor\(/);
  assert.doesNotMatch(records + appUi + modulesUi, /store\.state\.projects|store\.find\(['"]projects['"]|store\.saveRecord\(['"]projects['"]|store\.removeRecord\(['"]projects['"]|st\(['"]projects['"]\)/);
  assert.match(index, /js\/application\/projects\.js/);
  assert.match(sw, /js\/application\/projects\.js/);
  assert.doesNotMatch(records, /store\.saveRecord\(c, input\)|store\.removeRecord\(c, id\)/);
});
