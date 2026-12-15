/* Views and routing. All text is inserted as text nodes, never as markup. */
(function (root) {
  'use strict';
  var E = root.EMS, M = E.model, doc = root.document;

  var storage;
  try { storage = root.localStorage; storage.getItem('x'); } catch (e) { storage = E.store.memoryStorage(); storage.volatile = true; }
  var store = E.store.createStore(storage);

  var lang = 'ar';
  try { lang = root.localStorage.getItem('ems-lang') === 'en' ? 'en' : 'ar'; } catch (e) { /* default */ }
  var ui = { filter: 'open', query: '', plan: null, flash: '' };

  function t(k, v) { return E.i18n.t(lang, k, v); }
  function L(obj) { return obj[lang]; }
  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function h(tag, attrs) {
    var el = doc.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    });
    Array.prototype.slice.call(arguments, 2).forEach(function add(c) {
      if (Array.isArray(c)) c.forEach(add);
      else if (c !== null && c !== undefined && c !== false) el.appendChild(typeof c === 'object' ? c : doc.createTextNode(String(c)));
    });
    return el;
  }
  function bdi(s) { return h('bdi', null, s); }
  function section(title, body, extra) {
    return h('section', { class: 'block' }, h('div', { class: 'block-head' }, h('h2', null, title), extra || null), body);
  }
  function empty(text) { return h('p', { class: 'empty' }, text); }
  function badge(text, kind) { return h('span', { class: 'badge ' + (kind || '') }, text); }
  function statusBadge(s) {
    var kind = { Active: 'ok', Preparing: 'warn', Done: 'ok', 'In progress': 'info', Approved: 'ok' }[s] || '';
    return badge(s ? t('status.' + s) : t('status.none'), kind);
  }
  function labelBadge(l) { return badge(t('label.' + l), l === 'mock' ? 'mock' : l === 'verified' ? 'ok' : 'soft'); }
  function fieldText(v) { return v === true ? t('flag') : v; }

  function taskRow(task, detail) {
    var late = task.due && M.isOpen(task) && task.due < today();
    return h('li', null, h('a', { class: 'row', href: '#/task/' + encodeURIComponent(task.id) },
      h('span', { class: 'row-title', dir: 'auto' }, task.title),
      detail ? h('span', { class: 'row-detail', dir: 'auto' }, fieldText(detail)) : null,
      h('span', { class: 'row-meta' },
        badge(task.priority, task.priority === 'P1' ? 'p1' : ''), badge(bdi(task.system)), statusBadge(task.status),
        task.due ? badge(bdi(task.due), late ? 'bad' : '') : null, late ? badge(t('due.overdue'), 'bad') : null,
        task.label === 'mock' || task.label === 'needs-review' ? labelBadge(task.label) : null)));
  }
  function taskList(tasks, emptyKey, detail) {
    if (!tasks.length) return empty(t(emptyKey || 'empty.tasks'));
    return h('ul', { class: 'list' }, tasks.map(function (x) { return taskRow(x, detail ? x[detail] : ''); }));
  }
  function projectList(projects) {
    if (!projects.length) return empty(t('empty.projects'));
    return h('ul', { class: 'list' }, projects.map(function (p) {
      var tasks = store.state.tasks.filter(function (x) { return x.projectId === p.id; });
      var next = tasks.filter(function (x) { return M.isOpen(x) && x.nextAction && x.nextAction !== true; })[0];
      return h('li', null, h('div', { class: 'row' }, h('span', { class: 'row-title', dir: 'auto' }, p.title),
        next ? h('span', { class: 'row-detail', dir: 'auto' }, next.nextAction) : null,
        h('span', { class: 'row-meta' }, statusBadge(p.status), p.system ? badge(bdi(p.system)) : null, labelBadge(p.label))));
    }));
  }
  function decisionList(items) {
    if (!items.length) return empty(t('empty.decisions'));
    return h('ul', { class: 'list' }, items.map(function (d) {
      return h('li', null, h('div', { class: 'row' }, h('span', { class: 'row-title', dir: 'auto' }, d.title),
        h('span', { class: 'row-meta' }, d.status ? statusBadge(d.status) : null, d.date ? badge(bdi(d.date)) : null, labelBadge(d.label))));
    }));
  }
  function systemList() {
    return h('ul', { class: 'list systems' }, E.systems.list.map(function (s) {
      return h('li', null, h('a', { class: 'row sys', href: '#/system/' + s.id },
        h('span', { class: 'sys-code' }, bdi(s.code)), h('span', { class: 'sys-name' }, L(s.name)), statusBadge(s.status)));
    }));
  }

  /* ---------- import ---------- */
  function importControl(text) {
    var input = h('input', { type: 'file', accept: '.json,application/json', class: 'visually-hidden', onchange: function () {
      var file = input.files[0];
      if (!file) return;
      file.text().then(function (content) {
        var parsed = E.store.parseImport(content, new Date().toISOString());
        if (parsed.error) { ui.plan = null; ui.flash = t('err.' + parsed.error); }
        else ui.plan = E.store.planImport(store.state, parsed);
        if (location.hash !== '#/more') location.hash = '#/more'; else render();
      });
    } });
    return h('label', { class: 'btn primary file' }, text, input);
  }
  function importPreview() {
    var p = ui.plan;
    function apply(replace) {
      var ok = store.applyImport(p, replace);
      ui.plan = null; ui.flash = ok ? t('import.done') : t('err.storage-corrupt'); render();
    }
    return section(t('import.preview'), h('div', { class: 'panel' },
      h('ul', { class: 'plain' }, h('li', null, t('import.add', { n: p.add.length })), h('li', null, t('import.same', { n: p.same.length })),
        h('li', null, t('import.conflict', { n: p.conflict.length })), p.invalid ? h('li', null, t('import.invalid', { n: p.invalid })) : null),
      p.conflict.length ? h('ul', { class: 'plain muted' }, p.conflict.slice(0, 20).map(function (c) { return h('li', { dir: 'auto' }, c.current.title); })) : null,
      h('div', { class: 'actions' },
        h('button', { class: 'btn primary', onclick: function () { apply(false); } }, t('import.keep')),
        p.conflict.length ? h('button', { class: 'btn', onclick: function () { apply(true); } }, t('import.replace')) : null,
        h('button', { class: 'btn', onclick: function () { ui.plan = null; render(); } }, t('cancel')))));
  }
  function download(name, content) {
    var url = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
    var a = h('a', { href: url, download: name });
    doc.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  /* ---------- views ---------- */
  function home() {
    var s = store.state, c = M.cockpit(s.tasks, today());
    var hasData = s.tasks.length || s.projects.length || s.decisions.length;
    var out = [h('h1', null, t('home.title')), h('p', { class: 'muted' }, bdi(today()), ' · ', t('mode'))];
    if (!hasData) {
      out.push(h('div', { class: 'panel start' }, h('h2', null, t('start.title')), h('p', null, t('start.body')),
        h('div', { class: 'actions' }, importControl(t('start.import')),
          h('a', { class: 'btn', href: '#/new' }, t('tasks.new')),
          h('button', { class: 'btn', onclick: function () {
            store.applyImport(E.store.planImport(store.state, E.store.parseImport(E.mock(today()), new Date().toISOString())), false);
          } }, t('start.demo')))));
    } else {
      out.push(h('div', { class: 'focus' },
        h('h2', null, t('home.main')),
        c.main ? h('ul', { class: 'list main' }, taskRow(c.main, c.main.nextAction)) : empty(t('home.nomain')),
        c.support.length ? [h('h3', null, t('home.support')), h('ul', { class: 'list' }, c.support.map(function (x) { return taskRow(x, x.nextAction); }))] : null));
      if (c.p1Active > 3) out.push(h('p', { class: 'notice warn' }, t('home.p1warn', { n: c.p1Active })));
      out.push(section(t('home.blocked'), taskList(c.blocked, 'empty.blocked', 'blocker')));
      out.push(section(t('home.deadlines'), [
        c.overdue.length || c.upcoming.length ? h('ul', { class: 'list' }, c.overdue.concat(c.upcoming).map(function (x) { return taskRow(x); })) : empty(t('home.nodeadlines')),
        c.noDue.length ? h('p', { class: 'muted' }, t('home.nodue', { n: c.noDue.length })) : null]));
      out.push(section(t('home.next'), taskList(c.nextActions, 'empty.next', 'nextAction')));
      out.push(section(t('home.active'), taskList(c.active)));
      out.push(section(t('home.projects'), projectList(s.projects.filter(function (p) { return p.status !== 'Done'; }))));
      out.push(section(t('home.decisions'), decisionList(s.decisions.slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; }).slice(0, 5))));
    }
    out.push(section(t('home.systems'), [systemList(), h('p', { class: 'muted small' }, t('systems.asof', { d: E.systems.AS_OF }))]));
    out.push(section(t('home.performance'), empty(t('home.noperf'))));
    return out;
  }

  function systemsView() {
    return [h('h1', null, t('systems.title')), h('p', { class: 'muted' }, t('systems.asof', { d: E.systems.AS_OF })), systemList()];
  }

  function systemView(id) {
    var s = E.systems.list.filter(function (x) { return x.id === id; })[0];
    if (!s) return notFound();
    function mine(x) { var m = E.systems.forTaskSystem(x.system); return !!m && m.id === s.id; }
    var tasks = store.state.tasks.filter(mine);
    return [
      h('p', { class: 'sys-code' }, bdi(s.code)), h('h1', null, L(s.name)), h('p', null, statusBadge(s.status)), h('p', null, L(s.purpose)),
      s.note ? h('p', { class: 'notice' }, L(s.note)) : null,
      h('p', { class: 'muted' }, t('module.works')),
      section(t('tasks.title'), taskList(tasks.filter(M.isOpen)), h('a', { class: 'btn small', href: '#/new/' + s.id }, t('tasks.new'))),
      section(t('home.projects'), projectList(store.state.projects.filter(mine))),
      section(t('home.decisions'), decisionList(store.state.decisions.filter(mine))),
      section(t('module.planned'), h('ul', { class: 'planned' }, s.planned.map(function (p) { return h('li', null, p[lang === 'en' ? 1 : 0]); })))
    ];
  }

  function tasksView() {
    var filters = {
      open: M.isOpen, blocked: function (x) { return M.isOpen(x) && !!x.blocker; },
      done: function (x) { return x.status === 'Done'; }, all: function () { return true; }
    };
    var order = { P1: 0, P2: 1, P3: 2 };
    var list = store.state.tasks.filter(filters[ui.filter]).sort(function (a, b) { return order[a.priority] - order[b.priority]; });
    return [
      h('div', { class: 'block-head' }, h('h1', null, t('tasks.title')), h('a', { class: 'btn primary', href: '#/new' }, t('tasks.new'))),
      h('div', { class: 'chips', role: 'group' }, Object.keys(filters).map(function (k) {
        return h('button', { class: 'chip', 'aria-pressed': String(ui.filter === k), onclick: function () { ui.filter = k; render(); } }, t('filter.' + k));
      })),
      taskList(list)
    ];
  }

  function select(name, options, value) {
    return h('select', { name: name, id: 'f-' + name }, options.map(function (o) {
      return h('option', { value: o[0], selected: o[0] === value }, o[1]);
    }));
  }
  function control(name, el) { return h('div', { class: 'field' }, h('label', { for: 'f-' + name }, t('f.' + name)), el); }

  function taskForm(task, preset) {
    var v = task || { title: '', system: preset || '', status: 'Not started', priority: 'P2', due: '', label: 'owner-reported', projectId: '' };
    var errors = h('div', { class: 'notice bad', role: 'alert', hidden: true });
    var statuses = task ? [task.status].concat(M.TRANSITIONS[task.status]) : ['Not started', 'In progress'];
    function textArea(name) {
      var flag = v[name] === true;
      return control(name, h('textarea', { name: name, id: 'f-' + name, rows: 2, dir: 'auto', placeholder: flag ? t('flag') : null }, flag ? '' : v[name] || ''));
    }
    var form = h('form', { class: 'panel', novalidate: true, onsubmit: function (ev) {
      ev.preventDefault();
      var data = task ? { id: task.id } : {};
      new FormData(form).forEach(function (value, key) { data[key] = value; });
      /* An untouched blank box keeps a "recorded in source" flag instead of erasing it. */
      ['nextAction', 'acceptance', 'blocker', 'evidence'].forEach(function (k) {
        if (task && task[k] === true && !data[k].trim()) data[k] = true;
      });
      var res = store.saveTask(data);
      if (res.errors) {
        errors.hidden = false;
        errors.replaceChildren.apply(errors, res.errors.map(function (e) { return h('p', null, t('err.' + e)); }));
        errors.scrollIntoView({ block: 'center' });
        return;
      }
      ui.flash = t('saved');
      var target = '#/task/' + encodeURIComponent(res.task.id);
      if (location.hash === target) render(); else location.hash = target;
    } },
      control('title', h('input', { name: 'title', id: 'f-title', value: v.title, dir: 'auto', autocomplete: 'off' })),
      h('div', { class: 'grid' },
        control('system', select('system', [['', t('none')]].concat(E.systems.taskOptions.map(function (o) { return [o, o]; })), v.system)),
        control('status', select('status', statuses.map(function (s) { return [s, t('status.' + s)]; }), v.status)),
        control('priority', select('priority', M.PRIORITY.map(function (p) { return [p, p]; }), v.priority)),
        control('due', h('input', { type: 'date', name: 'due', id: 'f-due', value: v.due }))),
      textArea('nextAction'), textArea('blocker'), textArea('acceptance'), textArea('evidence'),
      control('projectId', select('projectId', [['', t('none')]].concat(store.state.projects.map(function (p) { return [p.id, p.title]; })), v.projectId)),
      control('label', select('label', M.LABELS.filter(function (l) { return l !== 'mock' || v.label === 'mock'; }).map(function (l) { return [l, t('label.' + l)]; }), v.label)),
      errors,
      h('div', { class: 'actions' }, h('button', { class: 'btn primary', type: 'submit' }, t('save')),
        h('a', { class: 'btn', href: task ? '#/task/' + encodeURIComponent(task.id) : '#/tasks' }, t('cancel'))));
    return form;
  }

  function findTask(id) { return store.state.tasks.filter(function (x) { return x.id === id; })[0]; }

  function taskView(id) {
    var task = findTask(id);
    if (!task) return notFound();
    var project = store.state.projects.filter(function (p) { return p.id === task.projectId; })[0];
    function focusBtn(value, key) {
      return h('button', { class: 'btn' + (task.focus === value && value ? ' on' : ''), onclick: function () {
        var res = store.setFocus(task.id, value);
        if (res.error) { ui.flash = t('err.' + res.error); render(); }
      } }, t(key));
    }
    var rows = ['nextAction', 'blocker', 'acceptance', 'evidence', 'due', 'source'].filter(function (k) { return task[k]; })
      .map(function (k) { return [h('dt', null, t('f.' + k)), h('dd', { dir: 'auto' }, linkify(fieldText(task[k])))]; });
    if (project) rows.push([h('dt', null, t('f.projectId')), h('dd', { dir: 'auto' }, project.title)]);
    var history = store.state.audit.filter(function (a) { return a.id === task.id; }).slice().reverse();
    return [
      h('a', { class: 'backlink', href: '#/tasks' }, t('back')),
      h('h1', { dir: 'auto' }, task.title),
      h('p', { class: 'row-meta' }, badge(task.priority, task.priority === 'P1' ? 'p1' : ''), badge(bdi(task.system)), statusBadge(task.status), labelBadge(task.label)),
      M.isOpen(task) ? h('div', { class: 'actions' }, focusBtn('main', 'focus.main'), focusBtn('support', 'focus.support'), task.focus ? focusBtn('', 'focus.clear') : null) : null,
      h('dl', { class: 'panel' }, rows),
      h('div', { class: 'actions' }, h('a', { class: 'btn primary', href: '#/edit/' + encodeURIComponent(task.id) }, t('edit'))),
      section(t('history'), history.length ? h('ul', { class: 'plain muted small' }, history.map(function (a) {
        return h('li', null, bdi(a.at.slice(0, 16).replace('T', ' ')), ' · ', bdi(a.action),
          a.fields && a.fields.length ? ' · ' + a.fields.map(function (f) { return t('f.' + f.field); }).join('، ') : '');
      })) : empty(t('nohistory')))
    ];
  }
  function linkify(value) {
    if (/^https:\/\/\S+$/.test(value)) return h('a', { href: value, rel: 'noopener noreferrer', target: '_blank' }, bdi(value));
    return value;
  }

  function searchDocs() {
    var s = store.state;
    return s.tasks.map(function (x) {
      return { kind: 'task', title: x.title, href: '#/task/' + encodeURIComponent(x.id),
        text: [x.system, x.nextAction, x.blocker, x.acceptance].filter(function (v) { return typeof v === 'string'; }).join(' ') };
    }).concat(s.projects.map(function (p) {
      var sys = E.systems.forTaskSystem(p.system);
      return { kind: 'project', title: p.title, text: p.system, href: sys ? '#/system/' + sys.id : '#/' };
    }), s.decisions.map(function (d) {
      var sys = E.systems.forTaskSystem(d.system);
      return { kind: 'decision', title: d.title, text: d.system, href: sys ? '#/system/' + sys.id : '#/' };
    }), E.systems.list.map(function (x) {
      return { kind: 'system', title: x.name[lang], href: '#/system/' + x.id,
        text: [x.code, x.name.ar, x.name.en, x.purpose.ar, x.purpose.en].join(' ') };
    }));
  }
  function searchView() {
    var results = h('div', { 'aria-live': 'polite' });
    function run() {
      var found = M.search(searchDocs(), ui.query);
      results.replaceChildren(!ui.query.trim() ? empty(t('search.hint')) : !found.length ? empty(t('search.none')) :
        h('ul', { class: 'list' }, found.slice(0, 50).map(function (d) {
          return h('li', null, h('a', { class: 'row', href: d.href }, h('span', { class: 'row-title', dir: 'auto' }, d.title),
            h('span', { class: 'row-meta' }, badge(t('kind.' + d.kind)))));
        })));
    }
    var input = h('input', { type: 'search', class: 'search', dir: 'auto', value: ui.query, placeholder: t('search.placeholder'),
      'aria-label': t('nav.search'), oninput: function () { ui.query = input.value; run(); } });
    run();
    return [h('h1', null, t('nav.search')), input, results];
  }

  function moreView() {
    var corrupt = store.status === 'corrupt';
    return [
      h('h1', null, t('nav.more')),
      ui.plan ? importPreview() : null,
      section(t('more.data'), h('div', { class: 'panel' }, h('p', { class: 'muted' }, t('more.where')),
        h('div', { class: 'stack' },
          corrupt ? h('button', { class: 'btn', onclick: function () { download('ems-raw.json', store.raw()); } }, t('more.raw')) : [
            importControl(t('more.import')),
            h('button', { class: 'btn', onclick: function () { download('ems-backup-' + today() + '.json', store.exportBackup()); } }, t('more.backup')),
            h('button', { class: 'btn', onclick: function () { download('tasks.json', store.exportGuardTasks()); } }, t('more.guard'))],
          h('button', { class: 'btn danger', onclick: function () { if (root.confirm(t('more.reset.confirm'))) store.reset(); } }, t('more.reset'))))),
      section(t('more.about'), h('p', null, t('more.about.body')))
    ];
  }

  function notFound() { return [h('h1', null, t('notfound')), h('a', { class: 'btn', href: '#/' }, t('nav.home'))]; }

  /* ---------- shell ---------- */
  var NAV = [['home', '#/', 'M3 11l9-8 9 8v10h-6v-6H9v6H3z'], ['systems', '#/systems', 'M4 4h7v7H4zm9 0h7v7h-7zM4 13h7v7H4zm9 0h7v7h-7z'],
    ['tasks', '#/tasks', 'M4 5h2v2H4zm4 0h12v2H8zM4 11h2v2H4zm4 0h12v2H8zM4 17h2v2H4zm4 0h12v2H8z'],
    ['search', '#/search', 'M10 3a7 7 0 015.6 11.2l5 5-1.4 1.4-5-5A7 7 0 1110 3zm0 2a5 5 0 100 10 5 5 0 000-10z'],
    ['more', '#/more', 'M5 10a2 2 0 110 4 2 2 0 010-4zm7 0a2 2 0 110 4 2 2 0 010-4zm7 0a2 2 0 110 4 2 2 0 010-4z']];

  function icon(path) {
    var ns = 'http://www.w3.org/2000/svg', svg = doc.createElementNS(ns, 'svg'), p = doc.createElementNS(ns, 'path');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); p.setAttribute('d', path); svg.appendChild(p);
    return svg;
  }

  var lastHash = null;
  function render() {
    var parts = (location.hash.replace(/^#\/?/, '')).split('/'), page = parts[0], arg = '';
    try { arg = decodeURIComponent(parts[1] || ''); } catch (e) { page = 'missing'; }
    var view, active = 'home';
    if (!page) view = home();
    else if (page === 'systems') { view = systemsView(); active = 'systems'; }
    else if (page === 'system') { view = systemView(arg); active = 'systems'; }
    else if (page === 'tasks') { view = tasksView(); active = 'tasks'; }
    else if (page === 'task') { view = taskView(arg); active = 'tasks'; }
    else if (page === 'edit') { active = 'tasks'; view = findTask(arg) ? [h('h1', null, t('edit')), taskForm(findTask(arg))] : notFound(); }
    else if (page === 'new') {
      active = 'tasks';
      var sys = E.systems.list.filter(function (x) { return x.id === arg; })[0];
      var preset = sys ? (sys.id === 'health' ? 'EMS HUM' : sys.code) : '';
      view = [h('h1', null, t('tasks.new')), taskForm(null, preset)];
    }
    else if (page === 'search') { view = searchView(); active = 'search'; }
    else if (page === 'more') { view = moreView(); active = 'more'; }
    else view = notFound();

    doc.documentElement.lang = lang;
    doc.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    doc.title = t('app');

    var banners = [];
    if (storage.volatile || store.status === 'unavailable') banners.push(h('p', { class: 'notice bad' }, t('warn.unavailable')));
    if (store.status === 'corrupt') banners.push(h('p', { class: 'notice bad' }, t('warn.corrupt')));
    if (store.state.tasks.concat(store.state.projects, store.state.decisions).some(function (x) { return x.label === 'mock'; })) {
      banners.push(h('p', { class: 'notice mock' }, t('demo.banner'), ' ', h('button', { class: 'btn small', onclick: store.removeMock }, t('demo.remove'))));
    }
    if (ui.flash) { banners.push(h('p', { class: 'notice flash', role: 'status' }, ui.flash)); ui.flash = ''; }

    var app = doc.getElementById('app');
    app.replaceChildren(
      h('a', { class: 'skip', href: '#main', onclick: function (e) { e.preventDefault(); doc.getElementById('main').focus(); } }, t('skip')),
      h('header', { class: 'top' },
        h('a', { class: 'brand', href: '#/' }, h('strong', null, 'EMS'), h('span', null, t('app').replace('EMS', '').trim())),
        h('button', { class: 'btn small', onclick: function () {
          lang = lang === 'ar' ? 'en' : 'ar';
          try { root.localStorage.setItem('ems-lang', lang); } catch (e) { /* session only */ }
          render();
        } }, t('lang.switch'))),
      h('nav', { class: 'tabs', 'aria-label': t('app') }, NAV.map(function (n) {
        return h('a', { href: n[1], 'aria-current': active === n[0] ? 'page' : null }, icon(n[2]), h('span', null, t('nav.' + n[0])));
      })),
      h('main', { id: 'main', tabindex: '-1' }, banners, view)
    );
    if (lastHash !== location.hash) { root.scrollTo(0, 0); lastHash = location.hash; }
  }

  store.onChange(render);
  root.addEventListener('hashchange', function () { if (location.hash !== '#/more') ui.plan = null; render(); });
  root.addEventListener('storage', function (e) {
    if (e.key === E.store.KEY || e.key === null) {
      store.load();
      /* Do not wipe a form the owner is typing in. */
      if (!doc.querySelector('form')) render();
    }
  });
  render();

  if ('serviceWorker' in root.navigator && /^https?:$/.test(location.protocol) && doc.querySelector('link[rel="manifest"]')) {
    root.navigator.serviceWorker.register('sw.js').catch(function () { /* offline cache is optional */ });
  }
})(window);
