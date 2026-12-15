/* On-device persistence, audit trail, import and export. */
(function (root) {
  'use strict';
  var E = root.EMS = root.EMS || {};
  var M = E.model;
  var KEY = 'ems-command-center';
  var SCHEMA = 'ems-command-center/1';

  function empty() { return { schema: SCHEMA, tasks: [], projects: [], decisions: [], audit: [] }; }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function str(v) { return typeof v === 'string' ? v.trim() : ''; }

  function makeProject(p, now) {
    return {
      id: str(p.id) || M.newId('proj'), type: 'project', title: str(p.title), system: str(p.system),
      status: M.PROJECT_STATUS.indexOf(p.status) >= 0 ? p.status : 'Planning',
      label: M.LABELS.indexOf(p.label) >= 0 ? p.label : 'owner-reported', source: str(p.source),
      createdAt: str(p.createdAt) || now, updatedAt: str(p.updatedAt) || now
    };
  }

  function makeDecision(d, now) {
    return {
      id: str(d.id) || M.newId('dec'), type: 'decision', title: str(d.title), system: str(d.system),
      status: str(d.status), date: M.isDate(str(d.date)) ? str(d.date) : '',
      label: M.LABELS.indexOf(d.label) >= 0 ? d.label : 'owner-reported', source: str(d.source),
      createdAt: str(d.createdAt) || now, updatedAt: str(d.updatedAt) || now
    };
  }

  /* Accepts a full backup, or the Handoff Guard tasks.json array. */
  function parseImport(text, now) {
    var data;
    try { data = JSON.parse(text); } catch (e) { return { error: 'bad-json' }; }
    var rows, projects = [], decisions = [], audit = [];
    if (Array.isArray(data)) {
      rows = data.map(function (r) {
        r = r || {};
        return {
          title: r.name, system: r.system, status: r.status, priority: r.priority, due: r.due,
          nextAction: r.next_action === true ? true : r.next_action || '',
          blocker: r.blocker === true ? true : r.blocker || '',
          evidence: r.evidence === true ? true : r.evidence || '',
          label: 'needs-review', source: 'tasks.json import'
        };
      });
    } else if (data && data.schema === SCHEMA && Array.isArray(data.tasks)) {
      rows = data.tasks;
      projects = Array.isArray(data.projects) ? data.projects : [];
      decisions = Array.isArray(data.decisions) ? data.decisions : [];
      audit = Array.isArray(data.audit) ? data.audit : [];
    } else {
      return { error: 'unknown-format' };
    }
    var invalid = 0;
    function keep(x) { if (!x.title) invalid++; return !!x.title; }
    var out = {
      tasks: rows.map(function (r) { return M.makeTask(r || {}, now); }).filter(keep),
      projects: projects.map(function (p) { return makeProject(p || {}, now); }).filter(keep),
      decisions: decisions.map(function (d) { return makeDecision(d || {}, now); }).filter(keep),
      audit: audit
    };
    out.invalid = invalid;
    return out;
  }

  var IGNORE = { id: 1, createdAt: 1, updatedAt: 1 };
  function sameContent(a, b) {
    return Object.keys(a).every(function (k) { return IGNORE[k] || a[k] === b[k]; });
  }

  /* Matches by id, then by title. Never changes anything: returns what would happen. */
  function planImport(state, incoming) {
    var plan = { add: [], same: [], conflict: [], invalid: incoming.invalid || 0 };
    ['tasks', 'projects', 'decisions'].forEach(function (coll) {
      var byId = {}, byTitle = {}, used = {};
      state[coll].forEach(function (x) { byId[x.id] = x; byTitle[M.normalize(x.title)] = x; });
      incoming[coll].forEach(function (inc) {
        var cur = byId[inc.id] || byTitle[M.normalize(inc.title)];
        if (!cur || used[cur.id]) { plan.add.push({ coll: coll, record: inc }); return; }
        used[cur.id] = true;
        (sameContent(cur, inc) ? plan.same : plan.conflict).push({ coll: coll, record: inc, current: cur });
      });
    });
    return plan;
  }

  function createStore(storage, clock) {
    clock = clock || function () { return new Date().toISOString(); };
    var state = empty(), status = 'ok', listeners = [];

    function load() {
      state = empty(); status = 'ok';
      var raw;
      try { raw = storage.getItem(KEY); } catch (e) { status = 'unavailable'; return; }
      if (!raw) return;
      try {
        var d = JSON.parse(raw);
        if (d.schema !== SCHEMA || !Array.isArray(d.tasks)) throw new Error('schema');
        state = Object.assign(empty(), d);
      } catch (e) { status = 'corrupt'; }
    }

    /* Unreadable saved data is never overwritten; writes are refused until the owner resets. */
    function commit(next) {
      if (status === 'corrupt') return false;
      try { storage.setItem(KEY, JSON.stringify(next)); status = 'ok'; }
      catch (e) { status = 'unavailable'; }
      state = next;
      listeners.forEach(function (f) { f(); });
      return true;
    }

    function log(next, action, id, fields) {
      next.audit.push({ at: clock(), action: action, id: id, fields: fields || [] });
    }

    function diff(a, b) {
      return M.TASK_FIELDS.filter(function (k) { return a[k] !== b[k]; })
        .map(function (k) { return { field: k, before: a[k], after: b[k] }; });
    }

    var api = {
      load: load,
      get state() { return state; },
      get status() { return status; },
      onChange: function (f) { listeners.push(f); },
      raw: function () { try { return storage.getItem(KEY) || ''; } catch (e) { return ''; } },

      saveTask: function (input) {
        var now = clock(), next = clone(state);
        var i = next.tasks.map(function (t) { return t.id; }).indexOf(input.id);
        var prev = i >= 0 ? next.tasks[i] : null;
        var task = M.makeTask(Object.assign({}, prev || {}, input, { updatedAt: now }), now);
        if (!M.isOpen(task)) task.focus = '';
        var errors = M.validateTask(task, prev);
        if (input.due && !M.isDate(input.due)) errors.push('bad-date');
        if (errors.length) return { errors: errors };
        var changes = prev ? diff(prev, task) : [];
        if (prev && !changes.length) return { task: prev };
        if (prev) next.tasks[i] = task; else next.tasks.push(task);
        log(next, prev ? 'task.update' : 'task.create', task.id, changes);
        if (!commit(next)) return { errors: ['storage-corrupt'] };
        return { task: task };
      },

      setFocus: function (id, focus) {
        var res = M.setFocus(state.tasks, id, focus, clock());
        if (res.error) return res;
        var next = clone(state);
        next.tasks = res.tasks;
        res.changed.forEach(function (c) { log(next, 'task.focus', c.after.id, diff(c.before, c.after)); });
        return commit(next) ? {} : { error: 'storage-corrupt' };
      },

      applyImport: function (plan, replaceConflicts) {
        var next = clone(state);
        plan.add.forEach(function (a) {
          var rec = clone(a.record);
          if (next[a.coll].some(function (x) { return x.id === rec.id; })) rec.id = M.newId(a.coll);
          /* Focus from a file must not displace what is already chosen here. */
          if (rec.focus) {
            var taken = next.tasks.filter(function (t) { return M.isOpen(t) && t.focus === rec.focus; }).length;
            if (!M.isOpen(rec) || taken >= (rec.focus === 'main' ? 1 : 2)) rec.focus = '';
          }
          next[a.coll].push(rec);
          log(next, 'import.add', rec.id);
        });
        if (replaceConflicts) {
          plan.conflict.forEach(function (c) {
            var i = next[c.coll].map(function (x) { return x.id; }).indexOf(c.current.id);
            var rec = Object.assign({}, c.record, { id: c.current.id, createdAt: c.current.createdAt, updatedAt: clock() });
            if (c.coll === 'tasks') rec.focus = c.current.focus && M.isOpen(rec) ? c.current.focus : '';
            next[c.coll][i] = rec;
            log(next, 'import.replace', rec.id, c.coll === 'tasks' ? diff(c.current, rec) : []);
          });
        }
        return commit(next);
      },

      removeMock: function () {
        var next = clone(state);
        ['tasks', 'projects', 'decisions'].forEach(function (coll) {
          next[coll] = next[coll].filter(function (x) {
            if (x.label !== 'mock') return true;
            log(next, 'mock.remove', x.id); return false;
          });
        });
        return commit(next);
      },

      exportBackup: function () { return JSON.stringify(state, null, 2); },

      /* Same shape the Handoff Guard reads. Demo records are left out. */
      exportGuardTasks: function () {
        return JSON.stringify(state.tasks.filter(function (t) { return t.label !== 'mock'; }).map(function (t) {
          return {
            name: t.title, system: t.system, status: t.status, priority: t.priority, due: t.due,
            next_action: !!t.nextAction, blocker: !!t.blocker, evidence: !!t.evidence
          };
        }), null, 2);
      },

      reset: function () {
        try { storage.removeItem(KEY); } catch (e) { /* stays unavailable */ }
        status = 'ok'; state = empty();
        listeners.forEach(function (f) { f(); });
      }
    };
    load();
    return api;
  }

  function memoryStorage() {
    var m = {};
    return {
      getItem: function (k) { return k in m ? m[k] : null; },
      setItem: function (k, v) { m[k] = String(v); },
      removeItem: function (k) { delete m[k]; }
    };
  }

  E.store = { createStore: createStore, memoryStorage: memoryStorage, parseImport: parseImport,
    planImport: planImport, KEY: KEY, SCHEMA: SCHEMA };
})(typeof window !== 'undefined' ? window : globalThis);
