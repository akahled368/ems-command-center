'use strict';
/* Consolidation regressions: reject corrupt undo snapshots and preserve state on failed reset. */
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const root = path.join(__dirname, '..');
['core/model', 'core/schema', 'core/store', 'core/calc', 'core/i18n', 'data/systems', 'data/mock'].forEach((f) => require(path.join(root, 'web/js', f + '.js')));
const E = globalThis.EMS;
const NOW = '2026-12-16T10:00:00.000Z';
const mk = (storage) => E.store.createStore(storage, () => NOW);

test('undo refuses a valid-JSON snapshot with broken relationships before replacing current data', () => {
  const storage = E.store.memoryStorage();
  const store = mk(storage);
  const saved = store.saveRecord('courses', { title: 'Current course' });
  assert.ok(saved.record);
  const currentRaw = storage.getItem(E.store.KEY);
  const currentState = JSON.stringify(store.state);
  storage.setItem(E.store.PREV, JSON.stringify({
    schema: E.store.SCHEMA,
    tasks: [],
    courses: [],
    assessments: [{ id: 'bad-assessment', courseId: 'missing-course' }]
  }));

  assert.deepStrictEqual(store.undoImport(), { error: 'storage-corrupt' });
  assert.strictEqual(storage.getItem(E.store.KEY), currentRaw);
  assert.strictEqual(JSON.stringify(store.state), currentState);
  assert.ok(storage.getItem(E.store.PREV));
});

test('undo refuses wrong-schema and malformed snapshots without overwriting current data', () => {
  const storage = E.store.memoryStorage();
  const store = mk(storage);
  assert.ok(store.saveRecord('courses', { title: 'Keep this course' }).record);
  const currentRaw = storage.getItem(E.store.KEY);
  for (const bad of ['{not json', JSON.stringify({ schema: 'wrong/schema', tasks: [] }), JSON.stringify({ schema: E.store.SCHEMA, tasks: {}, courses: [] })]) {
    storage.setItem(E.store.PREV, bad);
    assert.deepStrictEqual(store.undoImport(), { error: 'storage-corrupt' });
    assert.strictEqual(storage.getItem(E.store.KEY), currentRaw);
    assert.strictEqual(store.state.courses[0].title, 'Keep this course');
  }
});

test('failed reset preserves in-memory data, saved data, undo data and listeners', () => {
  const memory = E.store.memoryStorage();
  let failMainRemoval = false;
  const storage = {
    getItem: memory.getItem.bind(memory),
    setItem: memory.setItem.bind(memory),
    removeItem(key) {
      if (failMainRemoval && key === E.store.KEY) throw new Error('blocked');
      memory.removeItem(key);
    }
  };
  const store = mk(storage);
  assert.ok(store.saveRecord('courses', { title: 'Keep on reset failure' }).record);
  memory.setItem(E.store.PREV, 'older-undo-snapshot');
  const beforeState = JSON.stringify(store.state);
  const beforeMain = memory.getItem(E.store.KEY);
  const beforeUndo = memory.getItem(E.store.PREV);
  let notifications = 0;
  store.onChange(() => notifications++);
  failMainRemoval = true;

  assert.deepStrictEqual(store.reset(), { error: 'storage-unavailable' });
  assert.strictEqual(JSON.stringify(store.state), beforeState);
  assert.strictEqual(memory.getItem(E.store.KEY), beforeMain);
  assert.strictEqual(memory.getItem(E.store.PREV), beforeUndo);
  assert.strictEqual(notifications, 0);
});

test('undo rejects records with invalid required fields or field types even when JSON shape is valid', () => {
  const storage = E.store.memoryStorage();
  const store = mk(storage);
  const saved = store.saveRecord('courses', { title: 'Keep current course' });
  assert.ok(saved.record);
  const currentRaw = storage.getItem(E.store.KEY);
  const currentState = JSON.stringify(store.state);
  const malformed = JSON.parse(store.exportBackup());
  malformed.courses = [{ ...store.state.courses[0], title: '' }];
  storage.setItem(E.store.PREV, JSON.stringify(malformed));
  assert.deepStrictEqual(store.undoImport(), { error: 'storage-corrupt' });
  assert.strictEqual(storage.getItem(E.store.KEY), currentRaw);
  assert.strictEqual(JSON.stringify(store.state), currentState);

  malformed.courses = [{ ...store.state.courses[0], credits: 'not-a-number' }];
  storage.setItem(E.store.PREV, JSON.stringify(malformed));
  assert.deepStrictEqual(store.undoImport(), { error: 'storage-corrupt' });
  assert.strictEqual(storage.getItem(E.store.KEY), currentRaw);
  assert.strictEqual(JSON.stringify(store.state), currentState);
});
