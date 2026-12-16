'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const root = path.join(__dirname, '..');
['core/model', 'core/schema', 'core/store', 'core/calc', 'core/i18n', 'data/systems', 'data/mock'].forEach((f) => require(path.join(root, 'web/js', f + '.js')));
const E = globalThis.EMS;
const NOW = '2026-12-15T10:00:00.000Z';
const TODAY = '2026-12-15';
const mk = (storage) => E.store.createStore(storage || E.store.memoryStorage(), () => NOW);
const ok = (res) => { assert.ok(!res.errors && !res.error, JSON.stringify(res)); return res.record || res.task || res; };

test('numbers accept Arabic digits and decimal marks; invalid input is refused', () => {
  const s = mk();
  const c = ok(s.saveRecord('courses', { title: 'Micro', credits: '٣', gradePoints: '٣٫٥' }));
  assert.deepStrictEqual([c.credits, c.gradePoints], [3, 3.5]);
  assert.deepStrictEqual(s.saveRecord('courses', { title: 'X', credits: 'abc' }).errors, ['bad-number:credits']);
  assert.deepStrictEqual(s.saveRecord('courses', { title: 'X', credits: '99' }).errors, ['range:credits']);
  assert.deepStrictEqual(s.saveRecord('courses', { title: '' }).errors, ['required:title']);
  assert.strictEqual(s.state.courses.length, 1);
});

test('create, edit and delete with before/after trail', () => {
  const s = mk();
  const c = ok(s.saveRecord('courses', { title: 'Micro', credits: 3 }));
  ok(s.saveRecord('courses', { id: c.id, credits: 4 }));
  ok(s.saveRecord('courses', { id: c.id, credits: 4 }));
  ok(s.removeRecord('courses', c.id));
  assert.deepStrictEqual(s.state.audit.map((a) => a.action), ['create', 'update', 'delete']);
  assert.deepStrictEqual(s.state.audit[1].fields, [{ field: 'credits', before: 3, after: 4 }]);
  assert.strictEqual(s.state.courses.length, 0);
});

test('required links are enforced; a record in use cannot be deleted; optional links are cleared and logged', () => {
  const s = mk();
  assert.deepStrictEqual(s.saveRecord('assessments', { title: 'Q', courseId: 'nope' }).errors, ['bad-ref:courseId']);
  const c = ok(s.saveRecord('courses', { title: 'Micro' }));
  const a = ok(s.saveRecord('assessments', { title: 'Q1', courseId: c.id, score: 5, maxScore: 10 }));
  assert.deepStrictEqual(s.removeRecord('courses', c.id), { error: 'in-use', blockers: ['assessments'] });
  assert.strictEqual(s.state.courses.length, 1);
  assert.deepStrictEqual(s.saveRecord('assessments', { id: a.id, score: 11 }).errors, ['range:score']);
  const p = ok(s.saveRecord('projects', { title: 'P', system: 'EMS BUS' }));
  const t = ok(s.saveTask({ title: 'T', system: 'EMS BUS', projectId: p.id }));
  const d = ok(s.saveRecord('deals', { title: 'D', projectId: p.id, basis: 'Forecast' }));
  ok(s.removeRecord('projects', p.id));
  assert.strictEqual(s.find('tasks', t.id).projectId, '');
  assert.strictEqual(s.find('deals', d.id).projectId, '');
  assert.deepStrictEqual(s.integrity(), []);
  assert.strictEqual(s.state.audit.filter((x) => x.action === 'unlink').length, 2);
});

test('data survives closing and reopening the app (same storage, new store)', () => {
  const mem = E.store.memoryStorage();
  const a = mk(mem);
  ok(a.saveRecord('transactions', { title: 'Sale', kind: 'Income', amount: 100, date: TODAY, basis: 'Actual' }));
  ok(a.saveTask({ title: 'Task', system: 'EMS OS' }));
  const b = mk(mem);
  assert.deepStrictEqual(b.state, a.state);
});

test('older backups (schema 1) load and are upgraded without losing tasks', () => {
  const mem = E.store.memoryStorage();
  mem.setItem(E.store.KEY, JSON.stringify({ schema: 'ems-command-center/1', tasks: [E.model.makeTask({ title: 'Old', system: 'EMS OS' }, NOW)], projects: [], decisions: [], audit: [] }));
  const s = mk(mem);
  assert.strictEqual(s.status, 'ok');
  assert.strictEqual(s.state.tasks[0].title, 'Old');
  assert.deepStrictEqual(s.state.courses, []);
});

test('restore replaces everything, shows what is removed, and can be undone once', () => {
  const src = mk();
  ok(src.saveRecord('courses', { title: 'Backup course' }));
  const file = src.exportBackup();
  const s = mk();
  ok(s.saveRecord('courses', { title: 'Current course' }));
  ok(s.saveTask({ title: 'Current task', system: 'EMS OS' }));
  const parsed = E.store.parseImport(file, NOW);
  const plan = E.store.planRestore(s.state, parsed);
  assert.deepStrictEqual(plan.rows.find((r) => r.coll === 'tasks'), { coll: 'tasks', current: 1, incoming: 0, removed: 1 });
  assert.ok(plan.valid);
  ok(s.restoreAll(parsed));
  assert.deepStrictEqual(s.state.courses.map((c) => c.title), ['Backup course']);
  assert.strictEqual(s.state.tasks.length, 0);
  assert.ok(s.hasUndo());
  ok(s.undoImport());
  assert.deepStrictEqual(s.state.courses.map((c) => c.title), ['Current course']);
  assert.strictEqual(s.state.tasks.length, 1);
});

test('undo storage failures preserve the current restore and keep its undo copy', () => {
  const mem = E.store.memoryStorage();
  let failMain = false, failUndoRemoval = false;
  const storage = {
    getItem: mem.getItem.bind(mem),
    setItem(key, value) {
      if (failMain && key === E.store.KEY) throw new Error('quota');
      mem.setItem(key, value);
    },
    removeItem(key) {
      if (failUndoRemoval && key === E.store.PREV) throw new Error('denied');
      mem.removeItem(key);
    }
  };
  const src = mk();
  ok(src.saveRecord('courses', { title: 'Backup course' }));
  const s = mk(storage);
  ok(s.saveRecord('courses', { title: 'Current course' }));
  ok(s.restoreAll(E.store.parseImport(src.exportBackup(), NOW)));
  const current = JSON.parse(mem.getItem(E.store.KEY));
  const undo = mem.getItem(E.store.PREV);
  failMain = true;
  assert.deepStrictEqual(s.undoImport(), { error: 'storage-unavailable' });
  assert.deepStrictEqual(s.state, current);
  assert.deepStrictEqual(JSON.parse(mem.getItem(E.store.KEY)), current);
  assert.strictEqual(mem.getItem(E.store.PREV), undo);
  failMain = false;
  failUndoRemoval = true;
  assert.deepStrictEqual(s.undoImport(), { error: 'storage-unavailable' });
  assert.deepStrictEqual(s.state, current);
  assert.deepStrictEqual(JSON.parse(mem.getItem(E.store.KEY)), current);
  assert.strictEqual(mem.getItem(E.store.PREV), undo);
  failUndoRemoval = false;
  ok(s.undoImport());
  assert.deepStrictEqual(s.state.courses.map((c) => c.title), ['Current course']);
});

test('a failed reset keeps the in-memory data and the saved data', () => {
  const mem = E.store.memoryStorage();
  let failKeyRemoval = false;
  const storage = {
    getItem: mem.getItem.bind(mem),
    setItem: mem.setItem.bind(mem),
    removeItem(key) {
      if (failKeyRemoval && key === E.store.KEY) throw new Error('denied');
      mem.removeItem(key);
    }
  };
  const s = mk(storage);
  ok(s.saveRecord('courses', { title: 'Keep me' }));
  mem.setItem(E.store.PREV, 'older-undo');
  const before = JSON.parse(mem.getItem(E.store.KEY));
  let notified = 0;
  s.onChange(() => { notified++; });
  failKeyRemoval = true;
  assert.deepStrictEqual(s.reset(), { error: 'storage-unavailable' });
  assert.deepStrictEqual(s.state, before);
  assert.deepStrictEqual(JSON.parse(mem.getItem(E.store.KEY)), before);
  assert.strictEqual(mem.getItem(E.store.PREV), 'older-undo');
  assert.strictEqual(notified, 0);
});

test('restore and import refuse files that would break relationships or are the wrong kind', () => {
  const s = mk();
  const broken = JSON.stringify({ schema: E.store.SCHEMA, tasks: [], assessments: [{ title: 'Q', courseId: 'missing', score: 1, maxScore: 2 }] });
  const parsed = E.store.parseImport(broken, NOW);
  assert.strictEqual(E.store.planRestore(s.state, parsed).valid, false);
  assert.strictEqual(s.restoreAll(parsed).error, 'integrity');
  assert.strictEqual(s.applyImport(E.store.planImport(s.state, parsed), false).error, 'integrity');
  assert.strictEqual(s.state.assessments.length, 0);
  const guard = E.store.parseImport('[{"name":"x","system":"EMS OS","status":"Not started","priority":"P1"}]', NOW);
  assert.strictEqual(s.restoreAll(guard).error, 'not-full');
});

test('GPA is credit-weighted and the scenario maths is reproducible', () => {
  const g = E.calc.gpa([{ credits: 3, gradePoints: 3 }, { credits: 4, gradePoints: 2 }, { credits: 3, gradePoints: null }]);
  assert.deepStrictEqual([g.gpa, g.credits, g.ungraded], [2.429, 7, 1]);
  const r = E.calc.requiredAverage(3, 60, 15, 3.2, 4);
  assert.deepStrictEqual([r.needed, r.reachable], [4, true]);
  const u = E.calc.requiredAverage(3, 60, 15, 3.5, 4);
  assert.deepStrictEqual([u.needed, u.reachable, u.bestPossible], [5.5, false, 3.2]);
  assert.strictEqual(E.calc.requiredAverage(3, 60, 0, 3.5, 4).error, 'bad-input');
});

test('GPA replacement adjusts quality points without double-counting repeated credits', () => {
  const r = E.calc.requiredAverageWithReplacement(3, 60, [
    { courseId: 'ECO301', credits: 3, oldGradePoints: 1, newGradePoints: 4 }
  ], 15, 3.2, 4);
  assert.deepStrictEqual([r.adjustedGpa, r.adjustedCredits, r.replacementCredits, r.needed, r.reachable], [3.15, 60, 3, 3.4, true]);
  assert.strictEqual(r.bestPossible, 3.32);
  assert.strictEqual(E.calc.requiredAverageWithReplacement(3, 60, [
    { courseId: 'ECO301', credits: 3, oldGradePoints: 1, newGradePoints: 4 },
    { courseId: 'ECO301', credits: 3, oldGradePoints: 1, newGradePoints: 4 }
  ], 15, 3.2, 4).error, 'duplicate-replacement');
  assert.strictEqual(E.calc.requiredAverageWithReplacement(3, 2, [
    { courseId: 'ECO301', credits: 3, oldGradePoints: 1, newGradePoints: 4 }
  ], 15, 3.2, 4).error, 'replacement-credits-exceed-current');
  assert.strictEqual(E.calc.requiredAverageWithReplacement(3, 60, [
    { courseId: 'ECO301', credits: 3, oldGradePoints: 5, newGradePoints: 4 }
  ], 15, 3.2, 4).error, 'bad-replacement');
  assert.strictEqual(E.calc.requiredAverageWithReplacement(3, 60, [], 0, 3.2, 4).needed, null);
});

test('home performance counts recent audit transitions and current workload accurately', () => {
  const tasks = [
    { status: 'In progress', blocker: 'Waiting for input', due: '2026-12-14' },
    { status: 'Not started', blocker: '', due: '' },
    { status: 'Done', blocker: '', due: '' }
  ];
  const audit = [
    { at: '2026-12-15T09:00:00.000Z', action: 'create', coll: 'tasks' },
    { at: '2026-12-13T09:00:00.000Z', action: 'update', coll: 'tasks', fields: [{ field: 'status', before: 'In progress', after: 'Done' }] },
    { at: '2026-12-12T09:00:00.000Z', action: 'update', coll: 'tasks', fields: [{ field: 'status', before: 'Done', after: 'In progress' }] },
    { at: '2026-12-01T09:00:00.000Z', action: 'update', coll: 'tasks', fields: [{ field: 'status', before: 'In progress', after: 'Done' }] },
    { at: 'not-a-date', action: 'create', coll: 'tasks' }
  ];
  const p = E.calc.taskPerformance(tasks, audit, TODAY);
  assert.deepStrictEqual(p, { created7d: 1, started7d: 1, completed7d: 1, reopened7d: 1, open: 2, active: 1, blocked: 1, overdue: 1, doneTotal: 1 });
});

test('study priorities explain themselves and rank deterministically', () => {
  const s = mk();
  const c1 = ok(s.saveRecord('courses', { title: 'Soon' })), c2 = ok(s.saveRecord('courses', { title: 'Quiet' }));
  ok(s.saveRecord('assessments', { title: 'Mid', courseId: c1.id, date: '2026-12-20', maxScore: 30 }));
  ok(s.saveRecord('assessments', { title: 'Q', courseId: c1.id, date: '2026-12-01', score: 4, maxScore: 10 }));
  ok(s.saveRecord('studysessions', { title: 'Ch2', courseId: c1.id, date: '2026-12-14', minutes: 30, confidence: '1' }));
  const sums = E.calc.courseSummaries(s.state.courses, s.state.assessments, s.state.studysessions, s.state.questions, TODAY);
  const pr = E.calc.studyPriorities(sums);
  assert.strictEqual(pr[0].s.course.id, c1.id);
  assert.deepStrictEqual(pr[0].reasons, ['exam-soon', 'low-average', 'low-confidence']);
  assert.strictEqual(pr[0].s.daysToNext, 5);
  assert.strictEqual(pr[0].s.avgPct, 40);
  assert.deepStrictEqual(pr[1].reasons, []);
  assert.strictEqual(pr[1].s.course.id, c2.id);
});

test('quiz results are stored and push weak questions to the front', () => {
  const s = mk();
  const c = ok(s.saveRecord('courses', { title: 'C' }));
  const q1 = ok(s.saveRecord('questions', { title: 'Q1', answer: 'A', courseId: c.id }));
  const q2 = ok(s.saveRecord('questions', { title: 'Q2', answer: 'A', courseId: c.id }));
  ok(s.recordQuiz(q1.id, true)); ok(s.recordQuiz(q2.id, false));
  assert.deepStrictEqual([s.find('questions', q1.id).attempts, s.find('questions', q1.id).correct], [1, 1]);
  assert.deepStrictEqual(E.calc.quizQueue(s.state.questions, c.id).map((q) => q.title), ['Q2', 'Q1']);
});

test('business margins never mix actual, forecast and assumption; lost deals are excluded', () => {
  const base = { qty: 10, unitCost: 5, unitPrice: 8 };
  const d = (basis, stage, extra) => ({ basis, stage, ...base, ...extra });
  const t = E.calc.dealTotals([d('Actual', 'Paid'), d('Forecast', 'Lead'), d('Forecast', 'Lead'), d('Actual', 'Lost'), d('Assumption', 'Lead', { unitCost: null })]);
  assert.deepStrictEqual(t.Actual, { revenue: 80, cost: 50, margin: 30, count: 1 });
  assert.deepStrictEqual(t.Forecast, { revenue: 160, cost: 100, margin: 60, count: 2 });
  assert.strictEqual(t.Assumption, undefined);
  assert.strictEqual(E.calc.dealFigures({ qty: 10, unitCost: 5, unitPrice: null }), null);
  assert.deepStrictEqual(E.calc.inventoryValue([{ qty: 2, unitCost: 10 }, { qty: 5, unitCost: null }]), { value: 20, unpriced: 1 });
});

test('finance keeps bases apart; cash flow uses actual only; budgets compare actual spend', () => {
  const s = mk();
  const tx = (o) => ok(s.saveRecord('transactions', o));
  tx({ title: 'Sale', kind: 'Income', amount: 1000, date: '2026-11-05', basis: 'Actual' });
  tx({ title: 'Truck', kind: 'Expense', amount: 300, date: '2026-11-06', basis: 'Actual', category: 'Transport' });
  tx({ title: 'Truck 2', kind: 'Expense', amount: 200, date: '2026-12-02', basis: 'Actual', category: 'transport' });
  tx({ title: 'Plan', kind: 'Income', amount: 9999, date: '2026-12-03', basis: 'Forecast' });
  assert.deepStrictEqual(s.saveRecord('transactions', { title: 'x', kind: 'Income', amount: 1, date: TODAY }).errors, ['required:basis']);
  const sum = E.calc.finSummary(s.state.transactions);
  assert.deepStrictEqual([sum.Actual.income, sum.Actual.expense, sum.Actual.net, sum.Forecast.income], [1000, 500, 500, 9999]);
  assert.deepStrictEqual(E.calc.cashFlow(s.state.transactions), [{ month: '2026-11', net: 700, cumulative: 700 }, { month: '2026-12', net: -200, cumulative: 500 }]);
  const b = ok(s.saveRecord('budgets', { title: 'Transport', month: '2026-11', amount: 250 }));
  assert.deepStrictEqual(s.saveRecord('budgets', { title: 'T', month: '2026-13', amount: 1 }).errors, ['bad-month']);
  const st = E.calc.budgetStatus([b], s.state.transactions)[0];
  assert.deepStrictEqual([st.spent, st.left, st.over], [300, -50, true]);
});

test('demo figures are used only when no real data exists, and are flagged', () => {
  const real = { label: 'owner-reported' }, demo = { label: 'mock' };
  assert.deepStrictEqual(E.calc.calcSet([demo]), { rows: [demo], demo: true });
  assert.deepStrictEqual(E.calc.calcSet([demo, real]), { rows: [real], demo: false });
  assert.deepStrictEqual(E.calc.calcSet([]), { rows: [], demo: false });
});

test('demo data covers many modules, is all mock, consistent, removable and leaves real data intact', () => {
  const s = mk();
  const real = ok(s.saveRecord('courses', { title: 'Real course' }));
  const demo = E.store.parseImport(E.mock(TODAY), NOW);
  Object.values(demo.data).flat().forEach((r) => assert.strictEqual(r.label, 'mock'));
  assert.ok(Object.values(demo.data).filter((a) => a.length).length >= 9);
  ok(s.applyImport(E.store.planImport(s.state, demo), false));
  assert.deepStrictEqual(s.integrity(), []);
  assert.ok(s.removeMock());
  assert.deepStrictEqual(s.state.courses.map((c) => c.id), [real.id]);
  assert.strictEqual(s.state.deals.length, 0);
});

test('habits: toggling is reversible, stats are right, deleting a habit removes its log', () => {
  const s = mk();
  const h = ok(s.saveRecord('habits', { title: 'Read' }));
  ['2026-12-13', '2026-12-14', '2026-12-15'].forEach((d) => ok(s.toggleHabit(h.id, d)));
  assert.deepStrictEqual(E.calc.habitStats(h, s.state.habitlogs, TODAY), { doneToday: true, last7: 3, streak: 3, total: 3 });
  ok(s.toggleHabit(h.id, TODAY));
  assert.deepStrictEqual([E.calc.habitStats(h, s.state.habitlogs, TODAY).doneToday, E.calc.habitStats(h, s.state.habitlogs, TODAY).streak], [false, 2]);
  ok(s.removeRecord('habits', h.id));
  assert.strictEqual(s.state.habitlogs.length, 0);
  assert.deepStrictEqual(s.integrity(), []);
});

test('private modules are flagged private and hidden from export to the Guard', () => {
  ['habits', 'habitlogs', 'goals', 'skills'].forEach((c) => assert.ok(E.schema.collections[c].private, c));
  const s = mk();
  ok(s.saveRecord('goals', { title: 'Personal goal' }));
  assert.ok(!s.exportGuardTasks().includes('Personal goal'));
});

test('duplicate-task rule agrees with the Handoff Guard on English titles and also reads Arabic', () => {
  const names = ['Prepare supplier price comparison', 'Supplier price comparison prepare', 'Write exam summary', 'Review lecture notes', 'Review lecture notes again'];
  const s = mk();
  names.forEach((n) => ok(s.saveTask({ title: n, system: 'EMS OS', status: 'In progress', nextAction: 'x', due: '2026-12-30', priority: 'P2' })));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ems-'));
  fs.writeFileSync(path.join(dir, 't.json'), s.exportGuardTasks());
  const out = JSON.parse(execFileSync('python3', ['ems_audit.py', 'tasks', path.join(dir, 't.json'), '--today', TODAY, '--json'], { cwd: root, env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } }).toString());
  fs.rmSync(dir, { recursive: true });
  assert.strictEqual(E.calc.duplicateTasks(s.state.tasks).length, out.findings.filter((f) => f.code === 'T08').length);
  const ar = [E.model.makeTask({ title: 'مقارنة أسعار الموردين', system: 'EMS BUS' }, NOW), E.model.makeTask({ title: 'مقارنة أسعار الموردين الجدد', system: 'EMS BUS' }, NOW)];
  assert.strictEqual(E.calc.duplicateTasks(ar).length, 1);
});

test('schema labels are bilingual and every option has a display label', () => {
  Object.values(E.schema.collections).forEach((sp) => {
    assert.ok(sp.name[0] && sp.name[1] && sp.one[0] && sp.one[1]);
    sp.fields.forEach((f) => {
      assert.ok(f.l[0] && f.l[1], sp.key + '.' + f.k);
      if (f.t === 's' && f.k !== 'system') f.opts.forEach((o) => assert.ok(E.schema.OPT[o] && E.schema.OPT[o][0] && E.schema.OPT[o][1], o));
      if (f.hint) assert.ok(f.hint[0] && f.hint[1]);
    });
  });
});
