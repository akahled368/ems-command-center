'use strict';
/* Persistence recovery paths not covered elsewhere: a failed rollback, saved data that is
   temporarily unreadable at start-up, recovery once storage works again, and unreadable raw backups. */
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const root = path.join(__dirname, '..');
['core/model', 'core/schema', 'core/store', 'core/calc', 'core/i18n', 'data/systems', 'data/mock'].forEach((f) => require(path.join(root, 'web/js', f + '.js')));
const E = globalThis.EMS;
const NOW = '2026-12-17T10:00:00.000Z';
const KEY = E.store.KEY, PREV = E.store.PREV;
const mk = (storage) => E.store.createStore(storage, () => NOW);

/* Storage whose reads and writes can be switched off per operation and per key. */
function controllable() {
  const m = {}; const o = { failRead: false, failWrite: false, failRemove: false, failWriteKeys: {}, failWritesAfter: Infinity, writes: 0 };
  o.getItem = (k) => { if (o.failRead) throw new Error('read blocked'); return k in m ? m[k] : null; };
  o.setItem = (k, v) => {
    o.writes++;
    if (o.failWrite || o.failWriteKeys[k] || o.writes > o.failWritesAfter) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }
    m[k] = String(v);
  };
  o.removeItem = (k) => { if (o.failRemove) throw new Error('remove blocked'); delete m[k]; };
  o.peek = (k) => (k in m ? m[k] : null);
  return o;
}
const errOf = (r) => (r && r.errors ? r.errors[0] : r && r.error);

test('undo whose rollback also fails: memory follows what is really saved, listeners are told, never reported as success', () => {
  const st = controllable(); const s = mk(st);
  s.saveTask({ title: 'Before', system: 'EMS OS' });
  const plan = E.store.planImport(s.state, E.store.parseImport(JSON.stringify([{ name: 'Imported', system: 'EMS OS', status: 'Todo', priority: 'P2' }]), NOW));
  assert.ok(!s.applyImport(plan, false).error);
  assert.strictEqual(s.state.tasks.length, 2);
  assert.ok(s.hasUndo());
  const undoCopy = st.peek(PREV);
  let notified = 0; s.onChange(() => { notified++; });
  /* Restoring the undo copy succeeds, clearing it fails, and so does putting the old data back. */
  st.failRemove = true;
  const realSet = st.setItem; let n = 0;
  st.setItem = (k, v) => { n++; if (n > 1) throw new Error('quota'); return realSet(k, v); };
  const res = s.undoImport();
  assert.strictEqual(res.error, 'storage-unavailable');
  assert.strictEqual(s.status, 'unavailable');
  assert.strictEqual(st.peek(KEY), undoCopy, 'storage now holds the undo copy');
  assert.strictEqual(JSON.stringify(s.state.tasks.map((t) => t.title)), JSON.stringify(['Before']), 'memory matches storage');
  assert.ok(notified >= 1, 'the screen must be told that the data changed');
});

test('saved data that cannot be read at start-up is never overwritten once writes work again', () => {
  const st = controllable();
  const first = mk(st);
  first.saveTask({ title: 'Precious', system: 'EMS OS' });
  const saved = st.peek(KEY);
  st.failRead = true;
  const s = mk(st);
  assert.strictEqual(s.status, 'unavailable');
  assert.strictEqual(s.state.tasks.length, 0);
  st.failRead = false; /* reads recover, the open screen still shows the empty start-up state */
  const res = s.saveTask({ title: 'Replacement', system: 'EMS OS' });
  assert.strictEqual(errOf(res), 'storage-unavailable', 'a save built on unread data must be refused');
  assert.strictEqual(st.peek(KEY), saved, 'saved data is untouched');
  /* After the refusal the store re-reads, so the next save is based on the real data. */
  assert.strictEqual(s.state.tasks.length, 1);
  assert.ok(!errOf(s.saveTask({ title: 'Second', system: 'EMS OS' })));
  assert.strictEqual(JSON.parse(st.peek(KEY)).tasks.length, 2);
});

test('recovery after storage comes back: status returns to ok, saves persist and the undo copy stays valid', () => {
  const st = controllable(); const s = mk(st);
  s.saveTask({ title: 'One', system: 'EMS OS' });
  st.failWrite = true;
  assert.strictEqual(errOf(s.saveTask({ title: 'Two', system: 'EMS OS' })), 'storage-unavailable');
  assert.strictEqual(s.status, 'unavailable');
  assert.strictEqual(s.state.tasks.length, 1);
  st.failWrite = false;
  assert.ok(!errOf(s.saveTask({ title: 'Two', system: 'EMS OS' })));
  assert.strictEqual(s.status, 'ok');
  const reloaded = mk(st);
  assert.strictEqual(reloaded.status, 'ok');
  assert.deepStrictEqual(reloaded.state.tasks.map((t) => t.title).sort(), ['One', 'Two']);
});

test('failed import after the undo copy was written removes the new copy and restores the old one', () => {
  const st = controllable(); const s = mk(st);
  s.saveTask({ title: 'Keep', system: 'EMS OS' });
  const parsed = E.store.parseImport(JSON.stringify([{ name: 'Incoming', system: 'EMS OS', status: 'Todo', priority: 'P2' }]), NOW);
  assert.ok(!s.applyImport(E.store.planImport(s.state, parsed), false).error);
  const oldUndo = st.peek(PREV);
  const dataBefore = st.peek(KEY);
  const next = E.store.planImport(s.state, E.store.parseImport(JSON.stringify([{ name: 'Another', system: 'EMS OS', status: 'Todo', priority: 'P2' }]), NOW));
  st.failWriteKeys[KEY] = true; /* the undo copy write works, the main write fails */
  assert.strictEqual(errOf(s.applyImport(next, false)), 'storage-unavailable');
  assert.strictEqual(st.peek(PREV), oldUndo, 'previous undo copy restored');
  assert.strictEqual(st.peek(KEY), dataBefore);
  assert.strictEqual(s.state.tasks.length, 2);
});

test('raw backup read: unreadable storage reports null instead of an empty backup', () => {
  const st = controllable(); const s = mk(st);
  s.saveTask({ title: 'X', system: 'EMS OS' });
  assert.ok(s.raw().length > 10);
  st.failRead = true;
  assert.strictEqual(s.raw(), null);
  assert.strictEqual(s.bytes(), 0);
  assert.strictEqual(s.hasUndo(), false);
  assert.strictEqual(errOf(s.undoImport()), 'storage-unavailable');
});
