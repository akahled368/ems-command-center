/* Specialist workspaces. Every figure here is computed from records the owner entered. */
(function (root) {
  'use strict';
  var E = root.EMS, K = E.ui, h = K.h, t = K.t, M = E.model, C = E.calc, S = E.schema;
  var store = K.store;

  function st(c) { return K.workspaces.list(c); }
  function sys(code) { return function (x) { return x.system === code; }; }
  function demoNote(set) { return set.demo ? h('p', { class: 'notice mock' }, t('demo.calc')) : null; }
  function table(head, rows) {
    return h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' }, h('thead', null, h('tr', null, head.map(function (x) { return h('th', { scope: 'col' }, x); }))),
      h('tbody', null, rows.map(function (r) { return h('tr', null, r.map(function (c) { return h('td', null, c); })); }))));
  }
  function stat(label, value, sub) {
    return h('div', { class: 'stat' }, h('span', { class: 'stat-l' }, label), h('strong', { class: 'stat-v' }, K.bdi(value)), sub ? h('span', { class: 'muted small' }, sub) : null);
  }
  function taskBlock(code, id) {
    var mine = K.tasks.list().filter(function (x) { return x.system === code && M.isOpen(x); });
    return K.section(t('tasks.title') + ' (' + mine.length + ')', K.recListTasks(mine), K.btnLink('#/new?system=' + encodeURIComponent(code), t('tasks.new'), 'small'));
  }
  function basisBadge(b) { return K.badge(K.opt(b), b === 'Actual' ? 'ok' : 'warn'); }

  /* ---------------- ACA ---------------- */
  function calculator(g) {
    var c = K.st.calc;
    if (c.cur === undefined && g.gpa !== null) { c.cur = g.gpa; c.cred = g.credits; }
    if (c.scale === undefined) c.scale = 4;
    var out = h('div', { class: 'notice', 'aria-live': 'polite' }, t('calc.hint'));
    function field(k, label) {
      return h('div', { class: 'field' }, h('label', { for: 'c-' + k }, label),
        h('input', { id: 'c-' + k, type: 'text', inputmode: 'decimal', value: c[k] === undefined ? '' : c[k], oninput: function (e) { c[k] = e.target.value; } }));
    }
    function run() {
      var v = function (k) { var x = S.normDigits(c[k] === undefined ? '' : c[k]); return x === '' ? NaN : Number(x); };
      var replacements = [], raw = String(c.replacements || '').trim();
      if (raw) {
        var seen = {};
        var lines = raw.split(/\\r?\\n/);
        for (var i = 0; i < lines.length; i++) {
          var parts = lines[i].split(',').map(function (x) { return S.normDigits(x.trim()); });
          if (parts.length !== 4 || !parts[0] || parts.slice(1).some(function (x) { return x === '' || !isFinite(Number(x)); })) {
            out.className = 'notice bad'; out.textContent = K.lang === 'en' ? 'Invalid repeat row. Use: course code, credits, old grade points, new grade points.' : 'سطر الإعادة غير صحيح. استخدم: كود المادة، الساعات، نقاط الدرجة القديمة، نقاط الدرجة الجديدة.'; return;
          }
          var courseKey = parts[0].toLocaleLowerCase();
          if (seen[courseKey]) { out.className = 'notice bad'; out.textContent = K.lang === 'en' ? 'A course appears more than once in the repeat list.' : 'المادة مكررة في قائمة الإعادات.'; return; }
          seen[courseKey] = true;
          replacements.push({ courseId: parts[0], credits: Number(parts[1]), oldGradePoints: Number(parts[2]), newGradePoints: Number(parts[3]) });
        }
      }
      var r = replacements.length
        ? C.requiredAverageWithReplacement(v('cur'), v('cred'), replacements, v('add'), v('target'), v('scale'))
        : C.requiredAverage(v('cur'), v('cred'), v('add'), v('target'), v('scale'));
      if (r.error || !(v('scale') > 0) || v('target') > v('scale')) {
        out.className = 'notice bad';
        out.textContent = r.error === 'replacement-credits-exceed-current'
          ? (K.lang === 'en' ? 'Repeated-course credits cannot exceed current completed credits.' : 'ساعات المواد المعادة لا يمكن أن تتجاوز الساعات الحالية المحتسبة.')
          : t('calc.bad'); return;
      }
      out.className = 'notice';
      var prefix = replacements.length ? (K.lang === 'en' ? 'After replacement: GPA ' : 'بعد استبدال الدرجات: المعدل ') + K.num(r.adjustedGpa, 3) + '. ' : '';
      out.textContent = prefix + (r.alreadyMet ? t('calc.met') : r.reachable ? t('calc.need', { n: K.num(r.needed, 3), s: K.num(v('scale')) })
        : t('calc.unreachable', { n: K.num(r.needed, 3), b: K.num(r.bestPossible, 3), s: K.num(v('scale')) }));
    }
    return h('div', { class: 'panel' }, h('h3', null, t('calc.title')), h('p', { class: 'muted small' }, t('calc.scale.note')),
      h('div', { class: 'grid' }, field('cur', t('calc.cur')), field('cred', t('calc.cred')), field('add', t('calc.add')), field('target', t('calc.target')), field('scale', t('calc.scale'))),
      h('div', { class: 'field' }, h('label', { for: 'c-replacements' }, K.lang === 'en' ? 'Repeated courses (one per line)' : 'المواد المعادة (مادة في كل سطر)'),
        h('textarea', { id: 'c-replacements', rows: 3, dir: 'auto', placeholder: K.lang === 'en' ? 'ECO301, 3, 0, 3.0' : 'ECO301, 3, 0, 3.0', oninput: function (e) { c.replacements = e.target.value; } }, c.replacements || ''),
        h('small', { class: 'muted' }, K.lang === 'en' ? 'Format: course code, credits, old grade points, expected new grade points. Repeated credits replace the old grade; they are not added again.' : 'الصيغة: كود المادة، الساعات، نقاط الدرجة القديمة، نقاط الدرجة الجديدة. ساعات الإعادة تستبدل الدرجة القديمة ولا تُضاف مرة ثانية.' )),
      h('div', { class: 'actions' }, h('button', { class: 'btn primary', type: 'button', onclick: run }, t('calc.run'))), out);
  }

  K.modules.aca = function () {
    var today = K.today();
    var cs = C.calcSet(st('courses')), as = C.calcSet(st('assessments'));
    var ses = C.calcSet(st('studysessions')), qs = C.calcSet(st('questions'));
    var g = C.gpa(cs.rows);
    var sums = C.courseSummaries(cs.rows, as.rows, ses.rows, qs.rows, today);
    var pr = C.studyPriorities(sums).filter(function (p) { return p.reasons.length; });
    var upcoming = as.rows.filter(function (a) { return C.pct(a) === null && a.date && a.date >= today; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    var out = [demoNote(cs)];
    out.push(K.section(t('aca.gpa'), [
      h('div', { class: 'stats' }, stat('GPA', g.gpa === null ? '-' : K.num(g.gpa, 3), t('gpa.basis', { c: K.num(g.credits), n: g.courses })),
        stat(t('aca.ungraded'), String(g.ungraded))),
      h('p', { class: 'muted small' }, t('gpa.note')), calculator(g)]));
    out.push(K.section(t('aca.priorities'), pr.length ? h('ul', { class: 'list' }, pr.map(function (p) {
      var s = p.s;
      return h('li', null, h('a', { class: 'row', href: K.recHref('courses', s.course.id) }, h('span', { class: 'row-title', dir: 'auto' }, s.course.title),
        h('span', { class: 'row-detail' }, p.reasons.map(function (r) { return t('why.' + r); }).join(' · ')),
        h('span', { class: 'row-meta' }, s.avgPct !== null ? K.badge(t('avg') + ' ' + K.num(s.avgPct) + '%') : null,
          s.next ? K.badge(K.bdi(s.next.date) + ' · ' + t('in.days', { n: s.daysToNext })) : null,
          s.quizPct !== null ? K.badge(t('quiz.rate') + ' ' + s.quizPct + '%') : null)));
    })) : K.empty(t('aca.nopriorities'))));
    out.push(K.section(t('aca.upcoming'), upcoming.length ? K.recList('assessments', upcoming, 8) : K.empty(t('aca.noupcoming'))));
    out.push(K.section(t('quiz.title'), h('div', { class: 'actions' }, K.btnLink('#/quiz/all', t('quiz.start'), 'primary'), K.btnLink('#/add/questions', t('add')))));
    ['courses', 'assessments', 'studysessions', 'questions', 'materials'].forEach(function (c) { out.push(K.collBlock(c, st(c).slice().reverse())); });
    out.push(taskBlock('EMS ACA'));
    return out;
  };

  K.quizView = function (arg) {
    var q = K.st.quiz;
    if (!q || q.course !== arg) {
      var pool = C.calcSet(st('questions')).rows;
      q = K.st.quiz = { course: arg, ids: C.quizQueue(pool, arg === 'all' ? '' : arg, 10).map(function (x) { return x.id; }), i: 0, shown: false, right: 0, wrong: 0 };
    }
    var back = arg === 'all' ? '#/system/aca' : K.recHref('courses', arg);
    var head = [K.a(back, 'backlink', t('back')), h('h1', null, t('quiz.title'))];
    if (!q.ids.length) return head.concat(K.empty(t('quiz.none')), K.btnLink('#/add/questions' + (arg === 'all' ? '' : '?courseId=' + arg), t('add'), 'primary'));
    if (q.i >= q.ids.length) {
      return head.concat(h('div', { class: 'panel' }, h('h2', null, t('quiz.done')), h('p', null, t('quiz.score', { r: q.right, n: q.ids.length })),
        h('div', { class: 'actions' }, h('button', { class: 'btn primary', onclick: function () { K.st.quiz = null; K.render(); } }, t('quiz.again')), K.btnLink(back, t('back')))));
    }
    var rec = store.find('questions', q.ids[q.i]);
    if (!rec) { q.i++; return K.quizView(arg); }
    function mark(ok) { q.i++; q.shown = false; if (ok) q.right++; else q.wrong++; var r = store.recordQuiz(rec.id, ok); if (r.errors && r.errors.length) K.st.flash = t('err.' + r.errors[0]); K.render(); }
    return head.concat(h('p', { class: 'muted' }, t('quiz.progress', { i: q.i + 1, n: q.ids.length })),
      h('div', { class: 'panel' }, h('p', { class: 'quiz-q', dir: 'auto' }, rec.title),
        q.shown ? h('div', null, h('p', { class: 'quiz-a', dir: 'auto' }, rec.answer),
          h('div', { class: 'actions' }, h('button', { class: 'btn primary', onclick: function () { mark(true); } }, t('quiz.knew')),
            h('button', { class: 'btn', onclick: function () { mark(false); } }, t('quiz.missed'))))
          : h('div', { class: 'actions' }, h('button', { class: 'btn primary', onclick: function () { q.shown = true; K.render(); } }, t('quiz.show')))));
  };

  /* ---------------- BUS ---------------- */
  K.modules.bus = function () {
    var deals = C.calcSet(st('deals')), inv = C.calcSet(st('inventory'));
    var totals = C.dealTotals(deals.rows);
    var stages = {};
    deals.rows.forEach(function (d) { stages[d.stage] = (stages[d.stage] || 0) + 1; });
    var out = [demoNote(deals)];
    var basisKeys = ['Actual', 'Forecast', 'Assumption'].filter(function (b) { return totals[b]; });
    out.push(K.section(t('bus.margins'), [
      basisKeys.length ? basisKeys.map(function (b) {
        var x = totals[b];
        return h('div', { class: 'panel' }, h('div', { class: 'row-meta' }, basisBadge(b), K.badge(t('deals.n', { n: x.count }))),
          h('div', { class: 'stats' }, stat(t('revenue'), K.money(x.revenue)), stat(t('cost'), K.money(x.cost)), stat(t('margin'), K.money(x.margin))));
      }) : K.empty(t('bus.nofigures')),
      h('p', { class: 'muted small' }, t('bus.basis.note'))]));
    out.push(K.section(t('bus.stages'), Object.keys(stages).length ? h('div', { class: 'row-meta' }, Object.keys(stages).map(function (k) { return K.badge(K.opt(k) + ': ' + stages[k]); })) : K.empty(t('empty.records'))));
    var iv = C.inventoryValue(inv.rows);
    out.push(K.section(t('inv.title'), h('div', { class: 'stats' }, stat(t('inv.value'), K.money(iv.value), iv.unpriced ? t('inv.unpriced', { n: iv.unpriced }) : ''), stat(t('inv.items'), String(inv.rows.length)))));
    out.push(K.collBlock('projects', K.projects.list().filter(sys('EMS BUS')), { preset: 'system=' + encodeURIComponent('EMS BUS') }));
    ['deals', 'parties', 'activities', 'inventory'].forEach(function (c) { out.push(K.collBlock(c, st(c).slice().reverse())); });
    out.push(taskBlock('EMS BUS'));
    return out;
  };

  /* ---------------- FIN ---------------- */
  K.modules.fin = function () {
    var tx = C.calcSet(st('transactions')), bu = C.calcSet(st('budgets'));
    var sum = C.finSummary(tx.rows), out = [demoNote(tx), h('p', { class: 'notice' }, t('fin.note'))];
    var keys = ['Actual', 'Forecast', 'Assumption'].filter(function (b) { return sum[b]; });
    out.push(K.section(t('fin.summary'), keys.length ? keys.map(function (b) {
      return h('div', { class: 'panel' }, h('div', { class: 'row-meta' }, basisBadge(b), K.badge(t('tx.n', { n: sum[b].count }))),
        h('div', { class: 'stats' }, stat(t('income'), K.money(sum[b].income)), stat(t('expense'), K.money(sum[b].expense)), stat(t('net'), K.money(sum[b].net))));
    }) : K.empty(t('fin.nodata'))));
    var cf = C.cashFlow(tx.rows);
    out.push(K.section(t('fin.cashflow'), cf.length ? [table([t('month'), t('net'), t('cumulative')], cf.map(function (r) { return [K.bdi(r.month), K.bdi(K.num(r.net)), K.bdi(K.num(r.cumulative))]; })),
      h('p', { class: 'muted small' }, t('fin.cashflow.note'))] : K.empty(t('fin.nocash'))));
    var cats = sum.Actual ? Object.keys(sum.Actual.categories).map(function (k) { return [k, sum.Actual.categories[k]]; }).sort(function (a, b) { return b[1] - a[1]; }) : [];
    out.push(K.section(t('fin.categories'), cats.length ? table([t('category'), t('expense')], cats.map(function (c) { return [c[0], K.bdi(K.num(c[1]))]; })) : K.empty(t('fin.nocats'))));
    var bs = C.budgetStatus(bu.rows, tx.rows);
    out.push(K.section(t('fin.budgets'), bs.length ? table([t('category'), t('month'), t('limit'), t('spent'), t('left')], bs.map(function (b) {
      return [b.budget.title, K.bdi(b.budget.month), K.bdi(K.num(b.budget.amount)), K.bdi(K.num(b.spent)),
        h('span', { class: b.over ? 'over' : '' }, K.bdi(K.num(b.left)), b.over ? ' ' + t('over') : '')];
    })) : K.empty(t('fin.nobudgets'))));
    ['transactions', 'budgets'].forEach(function (c) { out.push(K.collBlock(c, st(c).slice().sort(function (a, b) { return (b.date || '') < (a.date || '') ? -1 : 1; }))); });
    out.push(taskBlock('EMS FIN'));
    return out;
  };

  /* ---------------- HUM ---------------- */
  K.modules.human = function () {
    var today = K.today(), habits = st('habits').filter(function (x) { return x.status === 'Active'; });
    var out = [h('p', { class: 'notice' }, t('hum.privacy'))];
    out.push(K.section(t('hum.today'), habits.length ? h('ul', { class: 'list' }, habits.map(function (x) {
      var s = C.habitStats(x, st('habitlogs'), today);
      return h('li', null, h('div', { class: 'row habit' }, h('a', { href: K.recHref('habits', x.id), class: 'row-title', dir: 'auto' }, x.title),
        h('span', { class: 'row-meta' }, K.badge(t('hab.week', { n: s.last7 })), K.badge(t('hab.streak', { n: s.streak }))),
        h('button', { class: 'btn' + (s.doneToday ? ' on' : ''), 'aria-pressed': String(s.doneToday), onclick: function () { var r = store.toggleHabit(x.id, today); var e = r.error || (r.errors && r.errors[0]); if (e) K.st.flash = t('err.' + e); K.render(); } },
          s.doneToday ? t('hab.done') : t('hab.mark'))));
    })) : K.empty(t('hum.nohabits'))));
    ['habits', 'goals', 'skills'].forEach(function (c) { out.push(K.collBlock(c, st(c).slice().reverse())); });
    out.push(taskBlock('EMS HUM'));
    return out;
  };

  /* ---------------- KNOWLEDGE / INT ---------------- */
  function noteFilter(kinds) {
    var kn = K.st.kn;
    var list = K.knowledge.list().slice().reverse().filter(function (n) { return (!kinds || kinds.indexOf(n.kind) >= 0) && (!kn || n.kind === kn); });
    return [kinds ? null : h('div', { class: 'chips', role: 'group' }, [''].concat(['Note', 'Idea', 'Research', 'Source', 'Lesson']).map(function (k) {
      return h('button', { class: 'chip', 'aria-pressed': String(kn === k), onclick: function () { K.st.kn = k; K.render(); } }, k ? K.opt(k) : t('filter.all'));
    })), K.recList('notes', list, 30)];
  }
  K.modules.knowledge = function () {
    return [K.section(t('nav.search'), h('p', null, K.btnLink('#/search', t('kn.search'), 'primary'))),
      K.section(K.L(S.collections.notes.name) + ' (' + K.knowledge.list().length + ')', noteFilter(), K.btnLink('#/add/notes', t('add'), 'small'))];
  };
  K.modules.int = function () {
    var research = K.knowledge.list().filter(function (n) { return n.kind === 'Research' || n.kind === 'Source'; });
    var missing = research.filter(function (n) { return !n.source || !n.sourceDate; });
    return [h('p', { class: 'muted' }, t('int.note')),
      missing.length ? h('p', { class: 'notice warn' }, t('int.missing', { n: missing.length })) : null,
      K.section(t('int.items') + ' (' + research.length + ')', noteFilter(['Research', 'Source']), K.btnLink('#/add/notes?kind=Research', t('add'), 'small')),
      taskBlock('EMS INT')];
  };

  /* ---------------- OS / default ---------------- */
  function projectBlock(code) {
    var ps = code ? K.projects.list().filter(sys(code)) : K.projects.list();
    return K.section(K.L(S.collections.projects.name) + ' (' + ps.length + ')', ps.length ? h('ul', { class: 'list' }, ps.map(function (p) {
      var linked = K.projects.tasksFor(p.id).filter(M.isOpen);
      var step = p.nextAction || (linked.filter(function (x) { return typeof x.nextAction === 'string' && x.nextAction; })[0] || {}).nextAction;
      return h('li', null, h('a', { class: 'row', href: K.recHref('projects', p.id) }, h('span', { class: 'row-title', dir: 'auto' }, p.title),
        step ? h('span', { class: 'row-detail', dir: 'auto' }, t('next') + ': ' + step) : h('span', { class: 'row-detail' }, t('proj.nonext')),
        h('span', { class: 'row-meta' }, K.statusBadge(p.status), K.badge(t('tasks.open', { n: linked.length })), p.label === 'mock' ? K.labelBadge('mock') : null)));
    })) : K.empty(t('empty.projects')), K.btnLink('#/add/projects' + (code ? '?system=' + encodeURIComponent(code) : ''), t('add'), 'small'));
  }
  K.projectBlock = projectBlock;
  K.modules.os = function () {
    var today = K.today(), c = M.cockpit(K.tasks.list(), today), dups = C.duplicateTasks(K.tasks.list());
    var noNext = K.tasks.list().filter(function (x) { return x.status === 'In progress' && !x.nextAction; });
    var issues = [];
    if (c.p1Active > 3) issues.push(t('os.p1', { n: c.p1Active }));
    if (c.overdue.length) issues.push(t('os.overdue', { n: c.overdue.length }));
    if (noNext.length) issues.push(t('os.nonext', { n: noNext.length }));
    if (c.noDue.length) issues.push(t('os.nodue', { n: c.noDue.length }));
    var out = [K.section(t('os.conflicts'), [issues.length ? h('ul', { class: 'plain' }, issues.map(function (x) { return h('li', null, x); })) : K.empty(t('os.clean')),
      dups.length ? [h('h3', null, t('os.dups')), h('ul', { class: 'list' }, dups.map(function (p) {
        return h('li', null, h('div', { class: 'row' }, K.a('#/task/' + encodeURIComponent(p[0].id), '', p[0].title), K.a('#/task/' + encodeURIComponent(p[1].id), '', p[1].title)));
      }))] : null, h('p', { class: 'muted small' }, t('os.rule'))])];
    out.push(K.section(t('os.lifecycle'), h('p', { class: 'muted' }, t('os.lifecycle.body'))));
    out.push(projectBlock(''));
    var inbox = K.mailbox.list();
    var conflicts = K.mailbox.duplicateGroups();
    out.push(K.section(K.L(S.collections.mailbox.name) + ' (' + inbox.length + ')', [
      conflicts.length ? h('p', { class: 'notice warn' }, (K.lang === 'en' ? 'Duplicate message-ID conflicts: ' : 'تعارضات معرّفات الرسائل: ') + conflicts.length) : null,
      K.recList('mailbox', inbox.slice().reverse(), 8),
      h('div', { class: 'actions' }, K.btnLink('#/add/mailbox', K.lang === 'en' ? 'Add message / handoff' : 'إضافة رسالة / تسليم', 'small'), K.btnLink('#/list/mailbox', K.lang === 'en' ? 'Open mailbox' : 'فتح صندوق الرسائل', 'small'))
    ]));
    out.push(K.collBlock('decisions', st('decisions').slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; })));
    out.push(taskBlock('EMS OS'));
    return out;
  };
  K.modules.default = function (code) {
    if (E.systems.taskOptions.indexOf(code) < 0) return [K.empty(t('module.unbuilt'))];
    return [code ? taskBlock(code) : null, projectBlock(code),
      K.collBlock('decisions', st('decisions').filter(sys(code)), { preset: 'system=' + encodeURIComponent(code) })];
  };

  /* ---------------- detail-page extras ---------------- */
  K.extras.projects = function (p) {
    var linked = K.projects.tasksFor(p.id);
    var pf = C.projectFinance(p.id, st('transactions'), st('deals'));
    var fin = ['Actual', 'Forecast', 'Assumption'].filter(function (b) { return pf.tx[b]; });
    var deals = st('deals').filter(function (d) { return d.projectId === p.id; });
    return [K.section(t('tasks.title') + ' (' + linked.length + ')', K.recListTasks(linked), K.btnLink('#/new?projectId=' + encodeURIComponent(p.id) + '&system=' + encodeURIComponent(p.system), t('tasks.new'), 'small')),
      fin.length ? K.section(t('fin.summary'), fin.map(function (b) {
        return h('div', { class: 'panel' }, h('div', { class: 'row-meta' }, basisBadge(b)),
          h('div', { class: 'stats' }, stat(t('income'), K.money(pf.tx[b].income)), stat(t('expense'), K.money(pf.tx[b].expense)), stat(t('net'), K.money(pf.tx[b].net))));
      })) : null,
      deals.length ? K.collBlock('deals', deals, { preset: 'projectId=' + encodeURIComponent(p.id) }) : null,
      K.collBlock('notes', K.knowledge.list().filter(function (n) { return n.projectId === p.id; }), { preset: 'projectId=' + encodeURIComponent(p.id) })];
  };
  K.extras.courses = function (c) {
    var sm = C.courseSummaries([c], st('assessments'), st('studysessions'), st('questions'), K.today())[0];
    var by = function (coll) { return st(coll).filter(function (x) { return x.courseId === c.id; }); };
    var pre = 'courseId=' + encodeURIComponent(c.id);
    return [K.section(t('aca.progress'), h('div', { class: 'stats' }, stat(t('avg'), sm.avgPct === null ? '-' : K.num(sm.avgPct) + '%', t('assess.taken', { n: sm.takenCount })),
      stat(t('study.14'), K.num(sm.minutes14) + ' ' + t('min')), stat(t('quiz.rate'), sm.quizPct === null ? '-' : sm.quizPct + '%', t('questions.n', { n: sm.questionCount })))),
      sm.lowConfidence.length ? h('p', { class: 'notice warn' }, t('weak.topics') + ': ' + sm.lowConfidence.join('، ')) : null,
      K.section(t('quiz.title'), K.btnLink('#/quiz/' + encodeURIComponent(c.id), t('quiz.start'), 'primary')),
      K.collBlock('assessments', by('assessments'), { preset: pre }), K.collBlock('studysessions', by('studysessions'), { preset: pre }),
      K.collBlock('questions', by('questions'), { preset: pre }), K.collBlock('materials', by('materials'), { preset: pre }),
      K.collBlock('notes', K.knowledge.list().filter(function (n) { return n.courseId === c.id; }), { preset: pre })];
  };
  K.extras.parties = function (p) {
    var pre = 'partyId=' + encodeURIComponent(p.id);
    return [K.collBlock('deals', st('deals').filter(function (d) { return d.partyId === p.id; }), { preset: pre }),
      K.collBlock('activities', st('activities').filter(function (d) { return d.partyId === p.id; }), { preset: pre })];
  };
  K.extras.deals = function (d) {
    var f = C.dealFigures(d);
    return f ? K.section(t('bus.margins'), [h('div', { class: 'row-meta' }, basisBadge(d.basis)),
      h('div', { class: 'stats' }, stat(t('revenue'), K.money(f.revenue)), stat(t('cost'), K.money(f.cost)), stat(t('margin'), K.money(f.margin), f.marginPct === null ? '' : f.marginPct + '%'))]) : h('p', { class: 'muted' }, t('deal.nofigures'));
  };
  K.extras.assessments = function (a) {
    var p = C.pct(a);
    return p === null ? null : h('p', { class: 'stats' }, stat(t('score.pct'), K.num(C.round(p, 1)) + '%'));
  };
  K.extras.habits = function (x) {
    var s = C.habitStats(x, st('habitlogs'), K.today());
    return h('div', { class: 'stats' }, stat(t('hab.week.l'), String(s.last7) + '/7'), stat(t('hab.streak.l'), String(s.streak)), stat(t('hab.total'), String(s.total)));
  };
})(window);
