/* Shell, router and the core views: home, tasks, search, more. */
(function (root) {
  'use strict';
  var E = root.EMS, M = E.model, S = E.schema, K = E.ui, doc = root.document;
  var h = K.h, t = K.t, store = K.store, st = K.st;
  var C = E.calc;

  /* Local metric renderer for the home performance panel. */
  function stat(label, value) {
    return h('div', { class: 'stat' },
      h('span', { class: 'stat-l' }, label),
      h('strong', { class: 'stat-v' }, value));
  }

  /* ---------- tasks ---------- */
  function taskRow(task, detail) {
    var late = task.due && M.isOpen(task) && task.due < K.today();
    return h('li', null, h('a', { class: 'row', href: '#/task/' + encodeURIComponent(task.id) },
      h('span', { class: 'row-title', dir: 'auto' }, task.title),
      detail ? h('span', { class: 'row-detail', dir: 'auto' }, K.fieldText(detail)) : null,
      h('span', { class: 'row-meta' },
        K.badge(task.priority, task.priority === 'P1' ? 'p1' : ''), K.badge(K.bdi(task.system)), K.statusBadge(task.status),
        task.due ? K.badge(K.bdi(task.due), late ? 'bad' : '') : null, late ? K.badge(t('due.overdue'), 'bad') : null,
        task.label === 'mock' || task.label === 'needs-review' ? K.labelBadge(task.label) : null)));
  }
  function taskList(tasks, emptyKey, detail) {
    if (!tasks.length) return K.empty(t(emptyKey || 'empty.tasks'));
    return h('ul', { class: 'list' }, tasks.map(function (x) { return taskRow(x, detail ? x[detail] : ''); }));
  }
  K.recListTasks = function (tasks) { return taskList(tasks); };

  function importControl(text, mode, primary) {
    var input = h('input', { type: 'file', accept: '.json,application/json', class: 'visually-hidden', onchange: function () {
      var file = input.files[0];
      if (!file) return;
      file.text().then(function (content) {
        var parsed = K.recovery.parseImport(content, new Date().toISOString());
        st.plan = null; st.restore = null;
        if (parsed.error) st.flash = K.err(parsed.error);
        else if (mode === 'restore') {
          if (!parsed.full) st.flash = K.err('not-full');
          else st.restore = { parsed: parsed, plan: K.recovery.planRestore(parsed) };
        } else st.plan = K.recovery.planImport(parsed);
        if (location.hash !== '#/more') location.hash = '#/more'; else K.render();
      }, function () {
        st.plan = null; st.restore = null; st.flash = K.err('file-read');
        if (location.hash !== '#/more') location.hash = '#/more'; else K.render();
      });
    } });
    return h('label', { class: 'btn file' + (primary ? ' primary' : ''), 'data-mode': mode }, text, input);
  }

  function importPreview() {
    var p = st.plan;
    function apply(replace) {
      var res = K.recovery.applyImport(p, replace);
      st.plan = null; st.flash = res.error ? K.err(res.error) : t('import.done'); K.render();
    }
    var per = {};
    p.add.forEach(function (a) { per[a.coll] = (per[a.coll] || 0) + 1; });
    return K.section(t('import.preview'), h('div', { class: 'panel' },
      h('ul', { class: 'plain' }, h('li', null, t('import.add', { n: p.add.length })), h('li', null, t('import.same', { n: p.same.length })),
        h('li', null, t('import.conflict', { n: p.conflict.length })), p.invalid ? h('li', null, t('import.invalid', { n: p.invalid })) : null),
      Object.keys(per).length ? h('p', { class: 'muted small' }, Object.keys(per).map(function (c) { return (c === 'tasks' ? t('tasks.title') : K.L(S.collections[c].name)) + ': ' + per[c]; }).join(' · ')) : null,
      p.conflict.length ? h('ul', { class: 'plain muted' }, p.conflict.slice(0, 20).map(function (c) { return h('li', { dir: 'auto' }, c.current.title || c.coll); })) : null,
      h('div', { class: 'actions' },
        h('button', { class: 'btn primary', onclick: function () { apply(false); } }, t('import.keep')),
        p.conflict.length ? h('button', { class: 'btn', onclick: function () { apply(true); } }, t('import.replace')) : null,
        h('button', { class: 'btn', onclick: function () { st.plan = null; K.render(); } }, t('cancel')))));
  }
  function restorePreview() {
    var r = st.restore;
    return K.section(t('restore.preview'), h('div', { class: 'panel' }, h('p', { class: 'notice warn' }, t('restore.warn')),
      h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' }, h('thead', null, h('tr', null, [t('restore.what'), t('restore.current'), t('restore.incoming'), t('restore.removed')].map(function (x) { return h('th', { scope: 'col' }, x); }))),
        h('tbody', null, r.plan.rows.map(function (x) {
          return h('tr', null, h('td', null, x.coll === 'tasks' ? t('tasks.title') : K.L(S.collections[x.coll].name)), h('td', null, String(x.current)), h('td', null, String(x.incoming)), h('td', { class: x.removed ? 'over' : '' }, String(x.removed)));
        })))),
      !r.plan.valid ? h('p', { class: 'notice bad' }, t('err.integrity')) : null,
      h('div', { class: 'actions' },
        r.plan.valid ? h('button', { class: 'btn danger', onclick: function () {
          if (!root.confirm(t('restore.confirm'))) return;
          var res = K.recovery.restoreAll(r.parsed);
          st.restore = null; st.flash = res.error ? K.err(res.error) : t('restore.done'); K.render();
        } }, t('restore.apply')) : null,
        h('button', { class: 'btn', onclick: function () { st.restore = null; K.render(); } }, t('cancel')))));
  }

  /* ---------- home ---------- */
  function home() {
    var s = store.state, taskItems = K.tasks.list(), today = K.today(), c = M.cockpit(taskItems, today);
    var visible = S.order.filter(function (k) { return !S.collections[k].private && !S.collections[k].hidden; });
    var hasData = taskItems.length || visible.some(function (k) { return s[k].length; });
    var openCount = taskItems.filter(M.isOpen).length;
    var out = [];
    var next = c.main || c.nextActions[0] || null;
    function tile(label, value, filter, tone) {
      return h('a', { class: 'hm-tile' + (tone && value ? ' ' + tone : ''), href: '#/tasks', onclick: function () { st.filter = filter; } },
        h('span', { class: 'hm-tile-l' }, label), h('strong', { class: 'hm-tile-v' }, String(value)));
    }
    out.push(h('header', { class: 'hm-top' },
      h('div', null, h('span', { class: 'hm-kicker' }, 'EMS · ECONOMIC MINDSET SYSTEM'), h('h1', null, t('home.title'))),
      h('div', { class: 'hm-meta' }, h('span', { class: 'hm-date' }, K.bdi(today)), K.badge(t('mode'), 'soft'))));
    out.push(h('div', { class: 'hm-actions' },
      h('a', { class: 'btn primary', href: '#/new' }, t('tasks.new')),
      h('a', { class: 'btn', href: '#/tasks' }, t('home.alltasks')),
      S.collections.projects ? h('a', { class: 'btn', href: '#/add/projects' }, t('home.newproject')) : null));
    if (next) {
      out.push(h('a', { class: 'hm-next', href: '#/task/' + encodeURIComponent(next.id) },
        h('span', { class: 'hm-label' }, t('home.step')),
        h('strong', { class: 'hm-next-title' }, next.title),
        next.nextAction ? h('span', { class: 'hm-next-action' }, next.nextAction) : null,
        h('span', { class: 'hm-chips' }, next.system ? K.badge(next.system) : null, next.priority ? K.badge(next.priority, next.priority === 'P1' ? 'bad' : '') : null,
          next.due ? K.badge(K.bdi(next.due), c.overdue.indexOf(next) >= 0 ? 'bad' : 'soft') : null)));
    }
    out.push(h('section', { class: 'hm-stats', 'aria-label': t('home.metrics') },
      tile(t('home.m.open'), openCount, 'open'), tile(t('home.m.p1'), c.p1Active, 'p1', 'warn'),
      tile(t('home.m.blocked'), c.blocked.length, 'blocked', 'warn'), tile(t('home.m.overdue'), c.overdue.length, 'overdue', 'bad')));
    var registered = E.systems.list.filter(function (x) { return x.registered; });
    var systemsBlock = K.section(t('home.systems'), [
      h('div', { class: 'hm-sys' }, registered.map(function (x) {
        return h('a', { class: 'hm-sys-item', href: '#/system/' + x.id },
          h('span', { class: 'sys-code' }, K.bdi(x.code)), K.statusBadge(x.status), h('span', { class: 'hm-sys-name' }, K.L(x.name)));
      })),
      h('p', { class: 'muted small' }, K.a('#/systems', '', t('home.systemsall')), ' · ', t('systems.asof', { d: E.systems.AS_OF }))
    ]);
    if (!hasData && !s.habits.length && !s.goals.length && !s.skills.length) {
      out.push(h('div', { class: 'panel start' }, h('h2', null, t('start.title')), h('p', null, t('start.body')),
        h('div', { class: 'actions' }, importControl(t('start.import'), 'import', true), h('a', { class: 'btn', href: '#/new' }, t('tasks.new')),
          h('button', { class: 'btn', onclick: function () {
            var res = store.applyImport(E.store.planImport(store.state, E.store.parseImport(E.mock(today), new Date().toISOString())), false);
            if (res.error) { st.flash = K.err(res.error); K.render(); }
          } }, t('start.demo')))));
      out.push(systemsBlock);
    } else {
      var left = [], right = [];
      left.push(h('div', { class: 'focus' }, h('h2', null, t('home.main')),
        c.main ? h('ul', { class: 'list main' }, taskRow(c.main, c.main.nextAction)) : K.empty(t('home.nomain')),
        c.support.length ? [h('h3', null, t('home.support')), h('ul', { class: 'list' }, c.support.map(function (x) { return taskRow(x, x.nextAction); }))] : null));
      if (c.p1Active > 3) left.push(h('p', { class: 'notice warn' }, t('home.p1warn', { n: c.p1Active })));
      left.push(K.section(t('home.blocked'), taskList(c.blocked, 'empty.blocked', 'blocker')));
      var exams = C.calcSet(s.assessments).rows.filter(function (a) { return C.pct(a) === null && a.date && M.daysBetween(today, a.date) >= 0 && M.daysBetween(today, a.date) <= 14; })
        .sort(function (a, b) { return a.date < b.date ? -1 : 1; });
      var dated = c.overdue.concat(c.upcoming);
      left.push(K.section(t('home.deadlines'), [
        dated.length || exams.length ? h('ul', { class: 'list' }, dated.map(function (x) { return taskRow(x); }), exams.map(function (a) { return K.recRow('assessments', a); })) : K.empty(t('home.nodeadlines')),
        c.noDue.length ? h('p', { class: 'muted' }, t('home.nodue', { n: c.noDue.length })) : null]));
      left.push(K.section(t('home.next'), taskList(c.nextActions, 'empty.next', 'nextAction')));
      right.push(K.projectBlock(''));
      right.push(K.section(t('home.active'), taskList(c.active)));
      right.push(systemsBlock);
      right.push(K.section(t('home.decisions'), K.recList('decisions', s.decisions.slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; }), 5)));
      out.push(h('div', { class: 'hm-grid' }, h('div', { class: 'hm-col' }, left), h('div', { class: 'hm-col' }, right)));
    }
    var performance = C.taskPerformance(taskItems, s.audit || [], today);
    out.push(K.section(t('home.performance'), h('div', { class: 'stats' },
      stat(K.lang === 'en' ? 'Completed · 7 days' : 'أُنجزت · ٧ أيام', String(performance.completed7d)),
      stat(K.lang === 'en' ? 'Started · 7 days' : 'بدأت · ٧ أيام', String(performance.started7d)),
      stat(K.lang === 'en' ? 'Created · 7 days' : 'أُضيفت · ٧ أيام', String(performance.created7d)),
      stat(K.lang === 'en' ? 'Open tasks' : 'مهام مفتوحة', String(performance.open)),
      stat(K.lang === 'en' ? 'Blocked' : 'متعطلة', String(performance.blocked)),
      stat(K.lang === 'en' ? 'Overdue' : 'متأخرة', String(performance.overdue)))));
    return h('div', { class: 'dashboard' }, out);
  }

  function systemCard(s) {
    var status = s.registered ? K.statusBadge(s.status) : K.statusBadge(s.stage);
    return h('a', { class: 'system-card', href: '#/system/' + s.id },
      h('span', { class: 'system-card-head' }, h('span', { class: 'sys-code' }, K.bdi(s.code)), status),
      h('strong', { class: 'sys-name' }, K.L(s.name)),
      h('span', { class: 'system-card-purpose' }, K.L(s.purpose)),
      h('span', { class: 'system-card-open' }, t('systems.open.' + s.opens)));
  }
  function systemList() {
    var all = E.systems.list;
    return [
      h('h2', { class: 'sys-group' }, t('systems.registered')),
      h('div', { class: 'systems-grid' }, all.filter(function (x) { return x.registered; }).map(systemCard)),
      h('h2', { class: 'sys-group' }, t('systems.others')),
      h('div', { class: 'systems-grid' }, all.filter(function (x) { return !x.registered; }).map(systemCard))];
  }
  function systemsView() {
    return [h('h1', null, t('systems.title')), h('p', { class: 'muted' }, t('systems.asof', { d: E.systems.AS_OF }))].concat(systemList());
  }
  function systemView(id) {
    var s = E.systems.list.filter(function (x) { return x.id === id; })[0];
    if (!s) return notFound();
    var body = (K.modules[id] || function () { return K.modules.default(s.code); })();
    return [h('p', { class: 'sys-code' }, K.bdi(s.code)), h('h1', null, K.L(s.name)), h('p', null, K.statusBadge(s.registered ? s.status : s.stage)), h('p', null, K.L(s.purpose)),
      s.note ? h('p', { class: 'notice' }, K.L(s.note)) : null, body,
      K.section(t('module.planned'), h('ul', { class: 'planned' }, s.planned.map(function (p) { return h('li', null, p[K.lang === 'en' ? 1 : 0]); })))];
  }

  function tasksView() {
    var filters = { open: M.isOpen, p1: function (x) { return M.isOpen(x) && x.priority === 'P1'; },
      blocked: function (x) { return M.isOpen(x) && !!x.blocker; }, overdue: function (x) { return M.isOpen(x) && !!x.due && x.due < K.today(); },
      done: function (x) { return x.status === 'Done'; }, all: function () { return true; } };
    var order = { P1: 0, P2: 1, P3: 2 };
    var list = K.tasks.list().filter(filters[st.filter]).sort(function (a, b) { return order[a.priority] - order[b.priority]; });
    return [
      h('div', { class: 'block-head' }, h('h1', null, t('tasks.title')), h('a', { class: 'btn primary', href: '#/new' }, t('tasks.new'))),
      h('div', { class: 'chips', role: 'group' }, Object.keys(filters).map(function (k) {
        return h('button', { class: 'chip', 'aria-pressed': String(st.filter === k), onclick: function () { st.filter = k; K.render(); } }, t('filter.' + k));
      })),
      taskList(list),
      h('p', { class: 'row-meta' }, K.btnLink('#/list/projects', t('home.projects')), K.btnLink('#/list/decisions', K.L(S.collections.decisions.name)))
    ];
  }

  function select(name, options, value) {
    return h('select', { name: name, id: 'f-' + name }, options.map(function (o) { return h('option', { value: o[0], selected: o[0] === value }, o[1]); }));
  }
  function control(name, el) { return h('div', { class: 'field' }, h('label', { for: 'f-' + name }, t('f.' + name)), el); }

  function taskForm(task, preset) {
    preset = preset || {};
    var v = task || { title: '', system: preset.system || '', status: 'Not started', priority: 'P2', due: '', label: 'owner-reported', projectId: preset.projectId || '' };
    var errors = K.errorBox();
    var statuses = task ? [task.status].concat(M.TRANSITIONS[task.status]) : ['Not started', 'In progress'];
    function textArea(name) {
      var flag = v[name] === true;
      return control(name, h('textarea', { name: name, id: 'f-' + name, rows: 2, dir: 'auto', placeholder: flag ? t('flag') : null }, flag ? '' : v[name] || ''));
    }
    var form = h('form', { class: 'panel', novalidate: true, onsubmit: function (ev) {
      ev.preventDefault();
      var data = task ? { id: task.id } : {};
      new FormData(form).forEach(function (value, key) { data[key] = value; });
      ['nextAction', 'acceptance', 'blocker', 'evidence'].forEach(function (k) { if (task && task[k] === true && !data[k].trim()) data[k] = true; });
      var res = K.tasks.save(data);
      if (res.errors) { errors.show(res.errors); return; }
      st.flash = t('saved');
      var target = '#/task/' + encodeURIComponent(res.task.id);
      if (location.hash === target) K.render(); else location.hash = target;
    } },
      control('title', h('input', { name: 'title', id: 'f-title', value: v.title, dir: 'auto', autocomplete: 'off' })),
      h('div', { class: 'grid' },
        control('system', select('system', [['', t('none')]].concat(E.systems.taskOptions.map(function (o) { return [o, o]; })), v.system)),
        control('status', select('status', statuses.map(function (x) { return [x, t('status.' + x)]; }), v.status)),
        control('priority', select('priority', M.PRIORITY.map(function (p) { return [p, p]; }), v.priority)),
        control('due', h('input', { type: 'date', name: 'due', id: 'f-due', value: v.due }))),
      textArea('nextAction'), textArea('blocker'), textArea('acceptance'), textArea('evidence'),
      control('projectId', select('projectId', [['', t('none')]].concat(K.projects.list().map(function (p) { return [p.id, p.title]; })), v.projectId)),
      control('label', select('label', M.LABELS.filter(function (l) { return l !== 'mock' || v.label === 'mock'; }).map(function (l) { return [l, t('label.' + l)]; }), v.label)),
      errors,
      h('div', { class: 'actions' }, h('button', { class: 'btn primary', type: 'submit' }, t('save')),
        h('a', { class: 'btn', href: task ? '#/task/' + encodeURIComponent(task.id) : '#/tasks' }, t('cancel'))));
    return form;
  }

  function findTask(id) { return K.tasks.find(id); }
  function linkify(value) {
    if (/^https?:\/\/\S+$/.test(value)) return h('a', { href: value, rel: 'noopener noreferrer', target: '_blank' }, K.bdi(value));
    return value;
  }
  function taskView(id) {
    var task = findTask(id);
    if (!task) return notFound();
    var project = K.projects.find(task.projectId);
    function focusBtn(value, key) {
      return h('button', { class: 'btn' + (task.focus === value && value ? ' on' : ''), onclick: function () {
        var res = K.tasks.setFocus(task.id, value);
        if (res.error) { st.flash = K.err(res.error); K.render(); }
      } }, t(key));
    }
    var rows = ['nextAction', 'blocker', 'acceptance', 'evidence', 'due', 'source'].filter(function (k) { return task[k]; })
      .map(function (k) { return [h('dt', null, t('f.' + k)), h('dd', { dir: 'auto' }, linkify(K.fieldText(task[k])))]; });
    if (project) rows.push([h('dt', null, t('f.projectId')), h('dd', { dir: 'auto' }, K.a(K.recHref('projects', project.id), '', project.title))]);
    return [
      h('a', { class: 'backlink', href: '#/tasks' }, t('back')),
      h('h1', { dir: 'auto' }, task.title),
      h('p', { class: 'row-meta' }, K.badge(task.priority, task.priority === 'P1' ? 'p1' : ''), K.badge(K.bdi(task.system)), K.statusBadge(task.status), K.labelBadge(task.label)),
      M.isOpen(task) ? h('div', { class: 'actions' }, focusBtn('main', 'focus.main'), focusBtn('support', 'focus.support'), task.focus ? focusBtn('', 'focus.clear') : null) : null,
      h('dl', { class: 'panel' }, rows),
      h('div', { class: 'actions' }, h('a', { class: 'btn primary', href: '#/edit/' + encodeURIComponent(task.id) }, t('edit')), K.deleteButton('tasks', task.id, '#/tasks')),
      K.historyBlock('tasks', task.id)
    ];
  }

  /* ---------- search ---------- */
  function searchDocs() { return K.search.documents(); }
  function kindLabel(k) { return k === 'task' || k === 'system' ? t('kind.' + k) : K.L(S.collections[k].one); }
  function searchView() {
    var results = h('div', { 'aria-live': 'polite' });
    function run() {
      var found = M.search(searchDocs(), st.query);
      results.replaceChildren(!st.query.trim() ? K.empty(t('search.hint')) : !found.length ? K.empty(t('search.none')) :
        h('ul', { class: 'list' }, found.slice(0, 50).map(function (d) {
          return h('li', null, h('a', { class: 'row', href: d.href }, h('span', { class: 'row-title', dir: 'auto' }, d.title), h('span', { class: 'row-meta' }, K.badge(kindLabel(d.kind)))));
        })));
    }
    var input = h('input', { type: 'search', class: 'search', dir: 'auto', value: st.query, placeholder: t('search.placeholder'),
      'aria-label': t('nav.search'), oninput: function () { st.query = input.value; run(); } });
    run();
    return [h('h1', null, t('nav.search')), input, results, h('p', { class: 'muted small' }, t('search.private'))];
  }

  /* ---------- more ---------- */
  function moreView() {
    var corrupt = K.recovery.status() === 'corrupt', s = store.state;
    var counts = E.store.COLLS.filter(function (c) { return s[c].length; }).map(function (c) {
      return (c === 'tasks' ? t('tasks.title') : K.L(S.collections[c].name)) + ': ' + s[c].length;
    });
    var bad = K.recovery.integrity();
    return [
      h('h1', null, t('nav.more')),
      st.restore ? restorePreview() : null, st.plan ? importPreview() : null,
      K.section(t('more.data'), h('div', { class: 'panel' }, h('p', null, t('more.where')),
        h('p', { class: 'muted small' }, t('more.size', { n: Math.round(K.recovery.bytes() / 1024) }), ' · ',
          st.persisted === null ? t('more.persist.unknown') : st.persisted ? t('more.persist.yes') : t('more.persist.no')),
        counts.length ? h('p', { class: 'muted small' }, counts.join(' · ')) : K.empty(t('more.nodata')),
        h('p', { class: bad.length ? 'notice bad' : 'muted small' }, bad.length ? t('more.integrity.bad', { n: bad.length }) : t('more.integrity.ok')))),
      K.section(t('more.backup.title'), h('div', { class: 'panel' }, h('p', { class: 'muted' }, t('more.backup.body')), h('div', { class: 'stack' },
        corrupt ? h('button', { class: 'btn', onclick: function () {
          var raw = K.recovery.raw();
          if (raw === null) { st.flash = K.err('storage-unavailable'); K.render(); return; }
          K.download('ems-raw.json', raw);
        } }, t('more.raw')) : [
          h('button', { class: 'btn primary', onclick: function () { K.download('ems-backup-' + K.today() + '.json', K.recovery.exportBackup()); } }, t('more.backup')),
          importControl(t('more.restore'), 'restore'), importControl(t('more.import'), 'import'),
          h('button', { class: 'btn', onclick: function () { K.download('tasks.json', store.exportGuardTasks()); } }, t('more.guard')),
          K.recovery.hasUndo() ? h('button', { class: 'btn', onclick: function () {
            if (!root.confirm(t('undo.confirm'))) return;
            var r = K.recovery.undoImport(); st.flash = r.error ? K.err(r.error) : t('undo.done'); K.render();
          } }, t('undo')) : null]))),
      h('p', null, h('a', { class: 'btn', href: '#/review' }, t('more.review'))),
      section2(corrupt),
      K.section(t('more.about'), h('p', null, t('more.about.body')))
    ];
  }
  function section2(corrupt) {
    return K.section(t('more.danger'), h('div', { class: 'panel' }, h('button', { class: 'btn danger', onclick: function () {
      if (root.confirm(t('more.reset.confirm'))) {
        var res = store.reset();
        if (res.error) { st.flash = K.err(res.error); K.render(); }
      }
    } }, t('more.reset'))));
  }

  function notFound() { return [h('h1', null, t('notfound')), h('a', { class: 'btn', href: '#/' }, t('nav.home'))]; }

  /* ---------- shell and router ---------- */
  var NAV = [['home', '#/', 'M3 11l9-8 9 8v10h-6v-6H9v6H3z'], ['systems', '#/systems', 'M4 4h7v7H4zm9 0h7v7h-7zM4 13h7v7H4zm9 0h7v7h-7z'],
    ['tasks', '#/tasks', 'M4 5h2v2H4zm4 0h12v2H8zM4 11h2v2H4zm4 0h12v2H8zM4 17h2v2H4zm4 0h12v2H8z'],
    ['search', '#/search', 'M10 3a7 7 0 015.6 11.2l5 5-1.4 1.4-5-5A7 7 0 1110 3zm0 2a5 5 0 100 10 5 5 0 000-10z'],
    ['archive', '#/archive', 'M3 4h18v4H3zm2 6h14v10H5zm4 2v2h6v-2z'],
    ['more', '#/more', 'M5 10a2 2 0 110 4 2 2 0 010-4zm7 0a2 2 0 110 4 2 2 0 010-4zm7 0a2 2 0 110 4 2 2 0 010-4z']];
  function icon(path) {
    var ns = 'http://www.w3.org/2000/svg', svg = doc.createElementNS(ns, 'svg'), p = doc.createElementNS(ns, 'path');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); p.setAttribute('d', path); svg.appendChild(p);
    return svg;
  }

  function parseHash() {
    var raw = location.hash.replace(/^#\/?/, ''), q = raw.indexOf('?'), query = {};
    if (q >= 0) { new URLSearchParams(raw.slice(q + 1)).forEach(function (v, k) { query[k] = v; }); raw = raw.slice(0, q); }
    var parts;
    try { parts = raw.split('/').map(decodeURIComponent); } catch (e) { parts = ['missing']; }
    return { parts: parts, query: query };
  }
  function validColl(c) { return S.collections[c] && !S.collections[c].hidden ? c : null; }

  var lastHash = null;
  function render() {
    var r = parseHash(), p = r.parts, page = p[0], view = null, active = 'home';
    if (!page) view = home();
    else if (page === 'systems') { view = systemsView(); active = 'systems'; }
    else if (page === 'system') { view = systemView(p[1]); active = 'systems'; }
    else if (page === 'tasks') { view = tasksView(); active = 'tasks'; }
    else if (page === 'task') { view = taskView(p[1]); active = 'tasks'; }
    else if (page === 'edit') { active = 'tasks'; view = findTask(p[1]) ? [h('h1', null, t('edit')), taskForm(findTask(p[1]))] : notFound(); }
    else if (page === 'new') { active = 'tasks'; view = [h('h1', null, t('tasks.new')), taskForm(null, r.query)]; }
    else if (page === 'list') { active = 'systems'; view = validColl(p[1]) ? K.listView(p[1]) : null; }
    else if (page === 'add') {
      active = 'systems';
      var c = validColl(p[1]);
      view = c ? [h('h1', null, t('add') + ': ' + K.L(S.collections[c].one)), K.recForm(c, null, r.query)] : null;
    } else if (page === 'rec') {
      active = 'systems';
      var cc = validColl(p[1]), rec = cc && store.find(cc, p[2]);
      if (rec && p[3] === 'edit') view = [h('h1', null, t('edit')), K.recForm(cc, rec)];
      else if (rec) view = K.recView(cc, p[2]);
    } else if (page === 'quiz') { active = 'systems'; view = K.quizView(p[1] || 'all'); }
    else if (page === 'review') { active = 'more'; view = K.packageReviewView(); }
    else if (page === 'archive') { active = 'archive'; view = K.archiveReviewView(p.slice(1)); }
    else if (page === 'search') { view = searchView(); active = 'search'; }
    else if (page === 'more') { view = moreView(); active = 'more'; }
    if (!view) view = notFound();

    doc.documentElement.lang = K.lang;
    doc.documentElement.dir = K.lang === 'ar' ? 'rtl' : 'ltr';
    doc.title = t('app');

    var banners = [];
    if (K.storageVolatile || store.status === 'unavailable') banners.push(h('p', { class: 'notice bad' }, t('warn.unavailable')));
    if (K.recovery.status() === 'corrupt') banners.push(h('p', { class: 'notice bad' }, t('warn.corrupt')));
    var anyMock = E.store.COLLS.some(function (c) { return store.state[c].some(function (x) { return x.label === 'mock'; }); });
    if (anyMock) banners.push(h('p', { class: 'notice mock' }, t('demo.banner'), ' ', h('button', { class: 'btn small', onclick: function () {
      var res = store.removeMock();
      if (res.error) { st.flash = K.err(res.error); render(); }
    } }, t('demo.remove'))));
    if (st.flash) { banners.push(h('p', st.flashBad ? { class: 'notice bad flash', role: 'alert' } : { class: 'notice flash', role: 'status' }, st.flashBad ? [h('strong', null, t('flash.notsaved') + ' '), st.flash] : st.flash)); st.flash = ''; st.flashBad = false; }

    doc.getElementById('app').replaceChildren(
      h('a', { class: 'skip', href: '#main', onclick: function (e) { e.preventDefault(); doc.getElementById('main').focus(); } }, t('skip')),
      h('header', { class: 'top' },
        h('a', { class: 'brand', href: '#/' }, h('strong', null, 'EMS'), h('span', null, t('app').replace('EMS', '').trim())),
        h('button', { class: 'btn small', onclick: function () { K.setLang(K.lang === 'ar' ? 'en' : 'ar'); render(); } }, t('lang.switch'))),
      h('nav', { class: 'tabs', 'aria-label': t('app') }, NAV.map(function (n) {
        return h('a', { href: n[1], 'aria-current': active === n[0] ? 'page' : null }, icon(n[2]), h('span', null, t('nav.' + n[0])));
      })),
      h('main', { id: 'main', tabindex: '-1' }, banners, view));
    if (lastHash !== location.hash) { root.scrollTo(0, 0); lastHash = location.hash; }
    /* A change that was not saved must be seen even when the button that caused it is far down the page. */
    var failure = doc.querySelector('.notice.flash[role=alert]');
    if (failure) { failure.setAttribute('tabindex', '-1'); if (failure.scrollIntoView) failure.scrollIntoView({ block: 'center' }); failure.focus({ preventScroll: true }); }
  }
  K.render = render;

  store.onChange(render);
  root.addEventListener('hashchange', function () {
    if (location.hash !== '#/more') { st.plan = null; st.restore = null; }
    if (location.hash.indexOf('#/quiz') !== 0) st.quiz = null;
    render();
  });
  root.addEventListener('storage', function (e) {
    if (e.key === E.store.KEY || e.key === null) { store.load(); if (!doc.querySelector('form')) render(); }
  });
  render();

  /* Ask the browser to keep this site's data. Not guaranteed; the result is shown on the More page. */
  try {
    if (root.navigator.storage && root.navigator.storage.persist) {
      root.navigator.storage.persist().then(function (ok) { st.persisted = !!ok; if (location.hash === '#/more') render(); });
    }
  } catch (e) { /* unsupported */ }

  if ('serviceWorker' in root.navigator && /^https?:$/.test(location.protocol) && doc.querySelector('link[rel="manifest"]')) {
    root.navigator.serviceWorker.register('sw.js').catch(function () { /* offline cache is optional */ });
  }
})(window);
