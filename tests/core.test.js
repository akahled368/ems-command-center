'use strict';
/* Run: node --test tests/*.test.js  (no packages needed) */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const root = path.join(__dirname, '..');
['core/model', 'core/schema', 'core/store', 'core/calc', 'core/i18n', 'data/systems', 'data/mock'].forEach((f) => require(path.join(root, 'web/js', f + '.js')));
const E = globalThis.EMS;
const M = E.model;
const NOW = '2026-12-14T20:00:00.000Z';

function fresh(storage) { return E.store.createStore(storage || E.store.memoryStorage(), () => NOW); }
const base = { title: 'T', system: 'EMS OS' };

test('status rules: transitions, next action, evidence', () => {
  const s = fresh();
  assert.deepStrictEqual(s.saveTask({ ...base, status: 'In progress' }).errors, ['next-action-required']);
  const t = s.saveTask(base).task;
  assert.deepStrictEqual(s.saveTask({ id: t.id, status: 'Done', evidence: 'x' }).errors, ['bad-transition']);
  s.saveTask({ id: t.id, status: 'In progress', nextAction: 'go' });
  assert.deepStrictEqual(s.saveTask({ id: t.id, status: 'Done' }).errors, ['evidence-required']);
  assert.strictEqual(s.saveTask({ id: t.id, status: 'Done', evidence: 'proof' }).task.status, 'Done');
});

test('invalid input is refused, not silently dropped', () => {
  const s = fresh();
  assert.deepStrictEqual(s.saveTask({ title: ' ', system: '' }).errors, ['title-required', 'system-required']);
  assert.deepStrictEqual(s.saveTask({ ...base, due: '2026-02-30' }).errors, ['bad-date']);
  assert.strictEqual(s.state.tasks.length, 0);
});

test('every change is traceable with before and after', () => {
  const s = fresh();
  const t = s.saveTask(base).task;
  s.saveTask({ id: t.id, title: 'T2' });
  s.saveTask({ id: t.id, title: 'T2' });
  assert.deepStrictEqual(s.state.audit.map((a) => a.action), ['create', 'update']);
  assert.deepStrictEqual(s.state.audit[1].fields, [{ field: 'title', before: 'T', after: 'T2' }]);
});

test('focus: one main, two supporting, never automatic', () => {
  const s = fresh();
  const ids = ['a', 'b', 'c', 'd'].map((n) => s.saveTask({ ...base, title: n, priority: 'P1' }).task.id);
  assert.strictEqual(M.cockpit(s.state.tasks, '2026-12-14').main, null);
  s.setFocus(ids[0], 'main');
  s.setFocus(ids[1], 'main');
  assert.strictEqual(M.cockpit(s.state.tasks, '2026-12-14').main.id, ids[1]);
  assert.strictEqual(s.state.tasks[0].focus, '');
  s.setFocus(ids[0], 'support');
  s.setFocus(ids[2], 'support');
  assert.strictEqual(s.setFocus(ids[3], 'support').error, 'support-full');
});

test('closing a task removes its focus', () => {
  const s = fresh();
  const t = s.saveTask({ ...base, status: 'In progress', nextAction: 'n' }).task;
  s.setFocus(t.id, 'main');
  assert.strictEqual(s.saveTask({ id: t.id, status: 'Done', evidence: 'e' }).task.focus, '');
});

test('cockpit dates: overdue, within 14 days, undated', () => {
  const mk = (due, status) => M.makeTask({ ...base, due, status: status || 'In progress' }, NOW);
  const c = M.cockpit([mk('2026-12-13'), mk('2026-12-14'), mk('2026-12-28'), mk('2026-12-29'), mk(''), mk('2026-01-01', 'Done')], '2026-12-14');
  assert.deepStrictEqual([c.overdue.length, c.upcoming.length, c.noDue.length], [1, 2, 1]);
});

test('import never overwrites unless asked', () => {
  const s = fresh();
  s.saveTask({ ...base, priority: 'P1' });
  const file = JSON.stringify([{ name: 'T', system: 'EMS OS', status: 'Not started', priority: 'P3' }, { name: 'New', system: 'EMS BUS', status: 'Not started', priority: 'P2' }]);
  const plan = () => E.store.planImport(s.state, E.store.parseImport(file, NOW));
  assert.deepStrictEqual([plan().add.length, plan().conflict.length], [1, 1]);
  s.applyImport(plan(), false);
  assert.strictEqual(s.state.tasks[0].priority, 'P1');
  assert.strictEqual(s.state.tasks.length, 2);
  s.applyImport(plan(), true);
  assert.strictEqual(s.state.tasks[0].priority, 'P3');
  assert.strictEqual(s.state.tasks.length, 2);
});

test('backup round trip is identical and re-import adds nothing', () => {
  const s = fresh();
  s.applyImport(E.store.planImport(s.state, E.store.parseImport(E.mock('2026-12-14'), NOW)), false);
  const again = fresh();
  again.applyImport(E.store.planImport(again.state, E.store.parseImport(s.exportBackup(), NOW)), false);
  assert.deepStrictEqual(again.state.tasks, s.state.tasks);
  const plan = E.store.planImport(s.state, E.store.parseImport(s.exportBackup(), NOW));
  assert.deepStrictEqual([plan.add.length, plan.conflict.length], [0, 0]);
});

test('imported focus cannot displace the owner choice', () => {
  const s = fresh();
  const mine = s.saveTask(base).task;
  s.setFocus(mine.id, 'main');
  s.applyImport(E.store.planImport(s.state, E.store.parseImport(E.mock('2026-12-14'), NOW)), false);
  assert.deepStrictEqual(s.state.tasks.filter((t) => t.focus === 'main').map((t) => t.id), [mine.id]);
});

test('bad files are rejected', () => {
  assert.strictEqual(E.store.parseImport('{', NOW).error, 'bad-json');
  assert.strictEqual(E.store.parseImport('{"tasks":[]}', NOW).error, 'unknown-format');
});

test('demo data is labelled mock, removable, and never exported to the Guard', () => {
  const s = fresh();
  const real = s.saveTask(base).task;
  const demo = E.store.parseImport(E.mock('2026-12-14'), NOW);
  Object.values(demo.data).flat().forEach((r) => assert.strictEqual(r.label, 'mock'));
  s.applyImport(E.store.planImport(s.state, demo), false);
  assert.strictEqual(JSON.parse(s.exportGuardTasks()).length, 1);
  s.removeMock();
  assert.deepStrictEqual(s.state.tasks.map((t) => t.id), [real.id]);
});

test('unreadable saved data is preserved, not overwritten', () => {
  const mem = E.store.memoryStorage();
  mem.setItem(E.store.KEY, 'not json');
  const s = fresh(mem);
  assert.strictEqual(s.status, 'corrupt');
  assert.deepStrictEqual(s.saveTask(base).errors, ['storage-corrupt']);
  assert.strictEqual(mem.getItem(E.store.KEY), 'not json');
});

test('a failed save leaves memory and storage unchanged and does not notify listeners', () => {
  const mem = E.store.memoryStorage();
  let fail = false;
  const storage = {
    getItem: mem.getItem.bind(mem),
    setItem(key, value) {
      if (fail && key === E.store.KEY) throw new Error('quota');
      mem.setItem(key, value);
    },
    removeItem: mem.removeItem.bind(mem)
  };
  const s = fresh(storage);
  const task = s.saveTask(base).task;
  const before = JSON.parse(mem.getItem(E.store.KEY));
  let notified = 0;
  s.onChange(() => { notified++; });
  fail = true;
  const res = s.saveTask({ id: task.id, title: 'Not persisted' });
  assert.deepStrictEqual(res.errors, ['storage-unavailable']);
  assert.deepStrictEqual(s.state, before);
  assert.deepStrictEqual(JSON.parse(mem.getItem(E.store.KEY)), before);
  assert.strictEqual(notified, 0);
  assert.strictEqual(s.status, 'unavailable');
});

test('failed import and restore writes do not replace data or the prior undo snapshot', () => {
  const mem = E.store.memoryStorage();
  let fail = false, failUndoSnapshot = false;
  const storage = {
    getItem: mem.getItem.bind(mem),
    setItem(key, value) {
      if (failUndoSnapshot && key === E.store.PREV) throw new Error('quota');
      if (fail && key === E.store.KEY) throw new Error('quota');
      mem.setItem(key, value);
    },
    removeItem: mem.removeItem.bind(mem)
  };
  const s = fresh(storage);
  s.saveTask(base);
  mem.setItem(E.store.PREV, 'older-undo');
  const before = JSON.parse(mem.getItem(E.store.KEY));
  let notified = 0;
  s.onChange(() => { notified++; });
  const incoming = E.store.parseImport(JSON.stringify([{ name: 'New', system: 'EMS BUS' }]), NOW);
  failUndoSnapshot = true;
  assert.deepStrictEqual(s.applyImport(E.store.planImport(s.state, incoming), false), { error: 'storage-unavailable' });
  failUndoSnapshot = false;
  fail = true;
  assert.deepStrictEqual(s.applyImport(E.store.planImport(s.state, incoming), false), { error: 'storage-unavailable' });
  assert.deepStrictEqual(s.restoreAll(E.store.parseImport(JSON.stringify({
    schema: E.store.SCHEMA, tasks: [], audit: []
  }), NOW)), { error: 'storage-unavailable' });
  assert.deepStrictEqual(s.state, before);
  assert.deepStrictEqual(JSON.parse(mem.getItem(E.store.KEY)), before);
  assert.strictEqual(mem.getItem(E.store.PREV), 'older-undo');
  assert.strictEqual(notified, 0);
});

test('raw backup reads fail explicitly when storage cannot be read', () => {
  const s = fresh({ getItem: () => { throw new Error('denied'); }, setItem: () => {}, removeItem: () => {} });
  assert.strictEqual(s.status, 'unavailable');
  assert.strictEqual(s.raw(), null);
});

test('search handles Arabic spelling variants', () => {
  const docs = [{ title: 'مراجعة الإقتصاد الجزئيّ', text: '' }, { title: 'x', text: 'خطة المانجو' }];
  assert.strictEqual(M.search(docs, 'الاقتصاد الجزئي').length, 1);
  assert.strictEqual(M.search(docs, 'خطه').length, 1);
  assert.strictEqual(M.search(docs, '   ').length, 0);
});

test('every string has Arabic and English, and every literal key used by the UI exists', () => {
  for (const [k, v] of Object.entries(E.i18n.strings)) assert.ok(v.length === 2 && v[0] && v[1], k);
  const src = ['kit', 'records', 'modules', 'app'].map((f) => fs.readFileSync(path.join(root, 'web/js/ui/' + f + '.js'), 'utf8')).join('\n');
  const used = [...src.matchAll(/\bt\('([\w.\- ]+)'[,)]/g)].map((m) => m[1]);
  assert.ok(used.length > 150);
  used.forEach((k) => assert.ok(E.i18n.strings[k], 'missing ' + k));
});

test('canonical HUM is registered as Preparing and unregistered modules are not promoted', () => {
  E.systems.list.filter((s) => ['fin', 'knowledge', 'games'].includes(s.id))
    .forEach((s) => assert.strictEqual(s.status, null));
  assert.strictEqual(E.systems.list.some((s) => s.id === 'health'), false);
  const hum = E.systems.forTaskSystem('EMS HUM');
  assert.strictEqual(hum.id, 'human');
  assert.strictEqual(hum.code, 'EMS HUM');
  assert.strictEqual(hum.status, 'Preparing');
  assert.strictEqual(E.systems.forTaskSystem('EMS HUMAN').id, 'human');
});

test('app files referenced by the page and service worker exist; no external requests', () => {
  const web = path.join(root, 'web');
  const html = fs.readFileSync(path.join(web, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(web, 'sw.js'), 'utf8');
  const refs = [...html.matchAll(/(?:src|href)="([^"#]+)"/g)].map((m) => m[1]);
  const cached = [...sw.match(/var FILES = \[([\s\S]*?)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  [...refs, ...cached].forEach((f) => assert.ok(fs.existsSync(path.join(web, f)), f));
  refs.filter((f) => /\.(js|css)$/.test(f)).forEach((f) => assert.ok(cached.includes(f), 'not cached: ' + f));
  refs.forEach((f) => assert.ok(!/^https?:/.test(f)));
  fs.readdirSync(path.join(web, 'js/ui')).forEach((f) => {
    assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|eval\(|fetch\(|XMLHttpRequest|document\.write/.test(fs.readFileSync(path.join(web, 'js/ui', f), 'utf8')), f);
  });
});

test('Handoff Guard reads the exported tasks.json and agrees on the counts', () => {
  const s = fresh();
  const add = (o) => s.saveTask({ system: 'EMS OS', ...o });
  ['a', 'b', 'c', 'd'].forEach((n) => add({ title: 'alpha ' + n + n + n, status: 'In progress', priority: 'P1', nextAction: 'n' }));
  add({ title: 'late', priority: 'P2', due: '2026-12-01' });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ems-'));
  const file = path.join(dir, 'tasks.json');
  fs.writeFileSync(file, s.exportGuardTasks());
  const out = JSON.parse(execFileSync('python3', ['ems_audit.py', 'tasks', file, '--today', '2026-12-14', '--json'],
    { cwd: root, env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } }).toString());
  const c = M.cockpit(s.state.tasks, '2026-12-14');
  assert.strictEqual(out.summary.p1_in_progress, c.p1Active);
  assert.strictEqual(out.findings.filter((f) => f.code === 'T05').length, c.overdue.length);
  assert.strictEqual(out.findings.filter((f) => f.code === 'T04').length, c.noDue.length);
  fs.rmSync(dir, { recursive: true });
});

test('systems directory: exactly the 7 registry systems are registered; others are modules or planned, never Active/Preparing', () => {
  const reg = E.systems.list.filter((s) => s.registered).map((s) => s.code).sort();
  assert.deepStrictEqual(reg, ['EMS ACA', 'EMS ALL', 'EMS BUS', 'EMS HUM', 'EMS INT', 'EMS NBL', 'EMS OS']);
  E.systems.list.filter((s) => !s.registered).forEach((s) => {
    assert.ok(['Module', 'Planned'].includes(s.stage), s.id);
    assert.strictEqual(s.status, null);
  });
  assert.strictEqual(E.systems.list.find((s) => s.id === 'games').opens, 'status');
  ['Active', 'Preparing'].forEach((v) => assert.ok(E.systems.list.some((s) => s.status === v)));
  assert.strictEqual(E.systems.list.filter((s) => s.id === 'human').length, 1);
});

test('GPA replacement adjusts quality points without adding repeated credits twice', () => {
  const r = E.calc.requiredAverageWithReplacement(1.34, 84, [
    { courseId: 'ECO404', credits: 3, oldGradePoints: 0, newGradePoints: 3 }
  ], 60, 2.7, 4);
  assert.strictEqual(r.adjustedCredits, 84);
  assert.strictEqual(r.replacementCredits, 3);
  assert.strictEqual(r.adjustedGpa, 1.447);
  assert.strictEqual(r.needed, 4.454);
  assert.strictEqual(r.reachable, false);
  assert.strictEqual(r.bestPossible, 2.511);
});

test('GPA replacement rejects duplicate courses and excess repeated credits', () => {
  const duplicate = E.calc.requiredAverageWithReplacement(1.5, 60, [
    { courseId: 'ECO301', credits: 3, oldGradePoints: 0, newGradePoints: 3 },
    { courseId: 'eco301', credits: 3, oldGradePoints: 0, newGradePoints: 3 }
  ], 60, 2.5, 4);
  assert.strictEqual(duplicate.error, 'duplicate-replacement');
  const excess = E.calc.requiredAverageWithReplacement(1.5, 3, [
    { courseId: 'ECO301', credits: 4, oldGradePoints: 0, newGradePoints: 3 }
  ], 60, 2.5, 4);
  assert.strictEqual(excess.error, 'replacement-credits-exceed-current');
});

test('ACA repeated-course input splits Windows and Unix newline rows', () => {
  const source = fs.readFileSync(path.join(root, 'web/js/ui/modules.js'), 'utf8');
  assert.match(source, /var lines = raw\.split\(\/\\r\?\\n\/\);/);
});
