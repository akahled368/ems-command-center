'use strict';
/* Regression tests for the persistence defect found in review MSG-20261216-001:
   a failed localStorage write must never be reported as success. */
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const root = path.join(__dirname, '..');
['core/model', 'core/schema', 'core/store', 'core/calc', 'core/i18n', 'data/systems', 'data/mock'].forEach((f) => require(path.join(root, 'web/js', f + '.js')));
const E = globalThis.EMS;
const NOW = '2026-12-15T10:00:00.000Z';

/* Storage that can be told to fail writes (any key, or only given keys) like a full or blocked localStorage. */
function flaky() {
  const m = {}; const o = { failAll: false, failKeys: {}, quota: false, writes: 0 };
  o.getItem = (k) => (k in m ? m[k] : null);
  o.setItem = (k, v) => {
    if (o.failAll || o.failKeys[k]) { const e = new Error('The quota has been exceeded.'); e.name = 'QuotaExceededError'; throw e; }
    o.writes++; m[k] = String(v);
  };
  o.removeItem = (k) => { delete m[k]; };
  o.dump = () => JSON.stringify(m);
  return o;
}
const mk = (st) => E.store.createStore(st, () => NOW);
const ok = (r) => { assert.ok(!r.errors && !r.error, JSON.stringify(r)); return r.record || r.task || r; };
const KEY = E.store.KEY, PREV = E.store.PREV;
const WRITE = 'storage-unavailable';
const errOf = (r) => (r && r.errors ? r.errors[0] : r && r.error);
const snap = (s) => JSON.stringify(s.state);

function guard(name, fn) {
  test('write failure: ' + name, () => {
    const st = flaky(); const s = mk(st);
    let notified = 0; s.onChange(() => notified++);
    const before = { mem: snap(s), disk: st.dump() };
    fn(s, st);
    assert.strictEqual(snap(s), before.mem, 'in-memory state must not change');
    assert.strictEqual(st.dump(), before.disk, 'stored data must not change');
    assert.strictEqual(notified, 0, 'listeners must not be told it worked');
  });
}

guard('create task', (s, st) => { st.failAll = true; assert.strictEqual(errOf(s.saveTask({ title: 'A', system: 'EMS OS' })), WRITE); });
guard('create record', (s, st) => { st.failAll = true; assert.strictEqual(errOf(s.saveRecord('courses', { title: 'Micro' })), WRITE); });
guard('quota exceeded on create', (s, st) => { st.failKeys[KEY] = true; assert.strictEqual(errOf(s.saveRecord('projects', { title: 'P', system: 'EMS OS' })), WRITE); });

test('write failure: update, focus and delete leave existing data intact', () => {
  const st = flaky(); const s = mk(st);
  const c = ok(s.saveRecord('courses', { title: 'Micro', credits: 3 }));
  const t = ok(s.saveTask({ title: 'Task A', system: 'EMS OS' }));
  const mem = snap(s), disk = st.dump();
  st.failAll = true;
  let n = 0; s.onChange(() => n++);
  assert.strictEqual(errOf(s.saveRecord('courses', { id: c.id, credits: 4 })), WRITE);
  assert.strictEqual(errOf(s.setFocus(t.id, 'main')), WRITE);
  assert.strictEqual(errOf(s.removeRecord('courses', c.id)), WRITE);
  assert.strictEqual(errOf(s.toggleHabit('x', '2026-12-15')), 'not-found');
  assert.strictEqual(snap(s), mem); assert.strictEqual(st.dump(), disk); assert.strictEqual(n, 0);
  assert.strictEqual(s.state.courses[0].credits, 3);
  st.failAll = false; // storage recovers: same action now works
  ok(s.saveRecord('courses', { id: c.id, credits: 4 }));
  assert.strictEqual(JSON.parse(st.getItem(KEY)).courses[0].credits, 4);
});

test('write failure: habit toggle and quiz record report the failure', () => {
  const st = flaky(); const s = mk(st);
  const h = ok(s.saveRecord('habits', { title: 'Read' }));
  const co = ok(s.saveRecord('courses', { title: 'C' }));
  const q = ok(s.saveRecord('questions', { title: 'Q?', answer: 'A', courseId: co.id }));
  st.failAll = true; const mem = snap(s);
  assert.strictEqual(errOf(s.toggleHabit(h.id, '2026-12-15')), WRITE);
  assert.strictEqual(errOf(s.recordQuiz(q.id, true)), WRITE);
  assert.strictEqual(snap(s), mem);
});

test('write failure: removeMock returns false and changes nothing', () => {
  const st = flaky(); const s = mk(st);
  const plan = E.store.planImport(s.state, E.store.parseImport(E.mock('2026-12-15'), NOW));
  ok(s.applyImport(plan, false));
  const mem = snap(s), disk = st.dump(); st.failAll = true;
  assert.strictEqual(errOf(s.removeMock()), WRITE);
  assert.strictEqual(snap(s), mem); assert.strictEqual(st.dump(), disk);
});

test('write failure: import fails whole, no partial data, no undo copy left behind', () => {
  const st = flaky(); const s = mk(st);
  ok(s.saveRecord('courses', { title: 'Keep me' }));
  const mem = snap(s), disk = st.dump();
  const plan = E.store.planImport(s.state, E.store.parseImport(E.mock('2026-12-15'), NOW));
  st.failKeys[KEY] = true;                       // main write fails, undo copy write succeeds
  assert.strictEqual(errOf(s.applyImport(plan, false)), WRITE);
  assert.strictEqual(snap(s), mem); assert.strictEqual(st.dump(), disk);
  assert.strictEqual(s.hasUndo(), false, 'failed import must not leave a misleading undo copy');
  st.failKeys[KEY] = false; st.failKeys[PREV] = true; // undo copy cannot be written -> refuse, do not replace data
  assert.strictEqual(errOf(s.applyImport(plan, false)), WRITE);
  assert.strictEqual(snap(s), mem); assert.strictEqual(st.dump(), disk);
});

test('write failure: restore fails whole and keeps previous data and previous undo copy', () => {
  const st = flaky(); const s = mk(st);
  ok(s.saveRecord('courses', { title: 'One' }));
  const backup = E.store.parseImport(s.exportBackup(), NOW);
  ok(s.saveRecord('courses', { title: 'Two' }));
  ok(s.restoreAll(backup));                       // creates a valid undo copy (state with Two)
  const undoBefore = st.getItem(PREV);
  ok(s.saveRecord('courses', { title: 'Three' }));
  const mem = snap(s), disk = st.dump();
  st.failKeys[KEY] = true;
  assert.strictEqual(errOf(s.restoreAll(backup)), WRITE);
  assert.strictEqual(snap(s), mem); assert.strictEqual(st.dump(), disk);
  assert.strictEqual(st.getItem(PREV), undoBefore, 'earlier undo copy is put back');
});

test('write failure: undo refuses and keeps current data and the undo copy', () => {
  const st = flaky(); const s = mk(st);
  ok(s.saveRecord('courses', { title: 'One' }));
  const backup = E.store.parseImport(s.exportBackup(), NOW);
  ok(s.saveRecord('courses', { title: 'Two' }));
  ok(s.restoreAll(backup));
  assert.ok(s.hasUndo());
  const mem = snap(s), disk = st.dump(); let n = 0; s.onChange(() => n++);
  st.failKeys[KEY] = true;
  assert.strictEqual(errOf(s.undoImport()), WRITE);
  assert.strictEqual(snap(s), mem); assert.strictEqual(st.dump(), disk); assert.strictEqual(n, 0);
  assert.ok(s.hasUndo(), 'undo can be retried');
  st.failKeys[KEY] = false;
  ok(s.undoImport());
  assert.deepStrictEqual(s.state.courses.map((c) => c.title).sort(), ['One', 'Two']);
});

test('undo refuses a damaged undo copy and leaves data alone', () => {
  const st = flaky(); const s = mk(st);
  ok(s.saveRecord('courses', { title: 'One' }));
  st.setItem(PREV, '{not json');
  const mem = snap(s);
  assert.strictEqual(errOf(s.undoImport()), 'storage-corrupt');
  assert.strictEqual(snap(s), mem);
});

test('storage that fails every read and write: app starts, shows unavailable, refuses writes', () => {
  const dead = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } };
  const s = mk(dead);
  assert.strictEqual(s.status, 'unavailable');
  assert.strictEqual(errOf(s.saveTask({ title: 'A', system: 'EMS OS' })), WRITE);
  assert.strictEqual(s.state.tasks.length, 0);
  assert.strictEqual(s.hasUndo(), false);
});

test('corrupt saved data is still never overwritten and reports corrupt (not write error)', () => {
  const st = flaky(); st.setItem(KEY, '{broken');
  const s = mk(st);
  assert.strictEqual(s.status, 'corrupt');
  assert.strictEqual(errOf(s.saveRecord('courses', { title: 'X' })), 'storage-corrupt');
  assert.strictEqual(st.getItem(KEY), '{broken');
});

test('normal operations still succeed and persist (no regression)', () => {
  const st = flaky(); const s = mk(st);
  const c = ok(s.saveRecord('courses', { title: 'Micro', credits: 3 }));
  ok(s.saveRecord('courses', { id: c.id, credits: 4 }));
  const s2 = mk(st);
  assert.strictEqual(s2.state.courses[0].credits, 4);
  ok(s2.removeRecord('courses', c.id));
  assert.strictEqual(mk(st).state.courses.length, 0);
  assert.strictEqual(s.status, 'ok');
});

test('user-facing messages exist for the new error (Arabic and English)', () => {
  const v = E.i18n.strings['err.storage-unavailable'];
  assert.ok(Array.isArray(v) && v[0].length > 10 && v[1].length > 10);
});

test('write failure: reset reports the failure and keeps data in memory and storage', () => {
  const st = flaky(); const s = mk(st);
  ok(s.saveRecord('courses', { title: 'Keep' }));
  const mem = snap(s), disk = st.dump();
  st.removeItem = () => { throw new Error('blocked'); };
  assert.strictEqual(errOf(s.reset()), 'storage-unavailable');
  assert.strictEqual(snap(s), mem); assert.strictEqual(st.dump(), disk);
});
