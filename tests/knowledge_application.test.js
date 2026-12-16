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
require('../web/js/application/knowledge.js');

const E = globalThis.EMS;
const NOW = '2026-12-16T10:00:00.000Z';

function fixture() {
  const app = E.application.create({ storage: E.store.memoryStorage(), clock: () => NOW });
  const knowledge = E.application.createKnowledge(app.repository);
  const project = app.repository.saveRecord('projects', { title: 'Knowledge project', system: 'EMS OS' }).record;
  const course = app.repository.saveRecord('courses', { title: 'Microeconomics', code: 'ECO301' }).record;
  const first = knowledge.save({ title: 'General equilibrium', kind: 'Research', body: 'Markets clear together.', source: 'Journal', sourceDate: '2026-01-10', tags: 'economics, equilibrium', projectId: project.id, courseId: course.id }).record;
  const second = knowledge.save({ title: 'Hicks lesson', kind: 'Lesson', body: 'Compare compensated and uncompensated changes.', tags: 'economics, micro' }).record;
  const third = knowledge.save({ title: 'Read later', kind: 'Source', body: 'Pending citation.' }).record;
  return { app, knowledge, project, course, first, second, third };
}

test('Knowledge service validates its repository contract and is immutable', () => {
  assert.throws(() => E.application.createKnowledge(null), /knowledge-repository-required/);
  assert.throws(() => E.application.createKnowledge({}), /knowledge-repository-method-required/);
  const service = E.application.createKnowledge({ listNotes() { return []; }, find() { return null; }, saveRecord() { return {}; }, removeRecord() { return {}; } });
  assert.ok(Object.isFrozen(service));
});

test('Knowledge service supports CRUD and filters by kind, tag, project, course and query', () => {
  const f = fixture();
  assert.equal(f.knowledge.list().length, 3);
  assert.equal(f.knowledge.find(f.first.id).title, 'General equilibrium');
  assert.equal(f.knowledge.list({ kind: 'Research' })[0].id, f.first.id);
  assert.equal(f.knowledge.list({ tag: 'EQUILIBRIUM' })[0].id, f.first.id);
  assert.equal(f.knowledge.forProject(f.project.id)[0].id, f.first.id);
  assert.equal(f.knowledge.forCourse(f.course.id)[0].id, f.first.id);
  assert.equal(f.knowledge.search('compensated')[0].id, f.second.id);
  assert.deepEqual(f.knowledge.remove(f.second.id), {});
  assert.equal(f.knowledge.find(f.second.id), null);
});

test('Knowledge source register orders source and research records by source date', () => {
  const f = fixture();
  const older = f.knowledge.save({ title: 'Older research', kind: 'Research', sourceDate: '2025-02-01', source: 'Archive' }).record;
  const undated = f.knowledge.save({ title: 'Undated source', kind: 'Source' }).record;
  assert.deepEqual(f.knowledge.sourcesByDate().map(x => x.id), [f.first.id, older.id, f.third.id, undated.id]);
});

test('Knowledge source-quality report identifies missing provenance fields', () => {
  const f = fixture();
  assert.deepEqual(f.knowledge.sourceQuality(), { total: 2, missingSource: 1, missingSourceDate: 1 });
});

test('Knowledge service preserves project and course relations under existing store integrity rules', () => {
  const f = fixture();
  assert.deepEqual(f.app.repository.integrity(), []);
  assert.deepEqual(f.app.repository.removeRecord('projects', f.project.id), {});
  assert.equal(f.knowledge.find(f.first.id).projectId, '');
  assert.equal(f.knowledge.find(f.first.id).courseId, f.course.id);
  assert.deepEqual(f.app.repository.integrity(), []);
});

test('Knowledge UI, search and specialist views use the application service and offline loading', () => {
  const root = path.join(__dirname, '..');
  const records = fs.readFileSync(path.join(root, 'web/js/ui/records.js'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'web/js/ui/app.js'), 'utf8');
  const search = fs.readFileSync(path.join(root, 'web/js/application/search.js'), 'utf8');
  const modules = fs.readFileSync(path.join(root, 'web/js/ui/modules.js'), 'utf8');
  const index = fs.readFileSync(path.join(root, 'web/index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'web/sw.js'), 'utf8');
  assert.match(records, /K\.knowledge\.save\(input\)/);
  assert.match(records, /K\.knowledge\.list\(\)/);
  assert.ok(app.includes('K.search.documents()'));
  assert.ok(search.includes("coll === 'notes' ? knowledge.list() :"));
  assert.match(search, /coll === 'notes' \\? knowledge\\.list\\(\\)/);
  assert.match(modules, /K\.knowledge\.list\(\)/);
  assert.doesNotMatch(modules, /st\(['"]notes['"]\)/);
  assert.ok(index.includes('js/application/knowledge.js'));
  assert.ok(sw.includes('js/application/knowledge.js'));
  assert.ok(index.includes('js/application/search.js'));
  assert.ok(sw.includes('js/application/search.js'));
  assert.match(index, /js\\/application\\/search\\.js/);
  assert.match(sw, /js\\/application\\/search\\.js/);
});
