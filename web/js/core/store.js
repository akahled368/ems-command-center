/* On-device persistence, audit trail, import, restore and export. No DOM. */
(function (root) {
  'use strict';
  var E = root.EMS = root.EMS || {};
  var M = E.model, S = E.schema;
  var KEY = 'ems-command-center';
  var PREV = KEY + '-prev';
  var SCHEMA = 'ems-command-center/2';
  var OLD_SCHEMAS = ['ems-command-center/1'];
  var COLLS = ['tasks'].concat(S.order);
  var TITLE_MATCH = { tasks: 1, projects: 1, decisions: 1, courses: 1, parties: 1, habits: 1, goals: 1, skills: 1 };

  function empty() {
    var s = { schema: SCHEMA, audit: [] };
    COLLS.forEach(function (c) { s[c] = []; });
    return s;
  }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function str(v) { return typeof v === 'string' ? v.trim() : ''; }
  function build(coll, input, now) { return coll === 'tasks' ? M.makeTask(input, now) : S.coerce(S.collections[coll], input, now); }
  function hasTitle(coll, r) { return coll === 'tasks' ? !!r.title : (S.collections[coll].noTitle ? true : !!r.title); }

  /* Refs that point nowhere. Empty when every relationship is consistent. */
  function integrity(state) {
    var bad = [];
    function ids(c) { var o = {}; (state[c] || []).forEach(function (r) { o[r.id] = 1; }); return o; }
    var cache = {};
    function has(c, id) { cache[c] = cache[c] || ids(c); return !!cache[c][id]; }
    state.tasks.forEach(function (t) { if (t.projectId && !has('projects', t.projectId)) bad.push({ coll: 'tasks', id: t.id, field: 'projectId' }); });
    S.order.forEach(function (c) {
      S.collections[c].fields.forEach(function (fl) {
        if (fl.t !== 'r') return;
        (state[c] || []).forEach(function (r) { if (r[fl.k] && !has(fl.to, r[fl.k])) bad.push({ coll: c, id: r.id, field: fl.k }); });
      });
    });
    return bad;
  }

  /* Accepts a full backup (current or previous schema), or the Handoff Guard tasks.json array. */
  function parseImport(text, now) {
    var data;
    try { data = JSON.parse(text); } catch (e) { return { error: 'bad-json' }; }
    var rows = {}, audit = [], full = false;
    if (Array.isArray(data)) {
      rows.tasks = data.map(function (r) {
        r = r || {};
        return { title: r.name, system: r.system, status: r.status, priority: r.priority, due: r.due,
          nextAction: r.next_action === true ? true : r.next_action || '', blocker: r.blocker === true ? true : r.blocker || '',
          evidence: r.evidence === true ? true : r.evidence || '', label: 'needs-review', source: 'tasks.json import' };
      });
    } else if (data && (data.schema === SCHEMA || OLD_SCHEMAS.indexOf(data.schema) >= 0) && Array.isArray(data.tasks)) {
      full = true;
      COLLS.forEach(function (c) { rows[c] = Array.isArray(data[c]) ? data[c] : []; });
      audit = Array.isArray(data.audit) ? data.audit : [];
    } else return { error: 'unknown-format' };
    var invalid = 0, out = { data: {}, audit: audit, full: full };
    COLLS.forEach(function (c) {
      out.data[c] = (rows[c] || []).map(function (r) { return build(c, r || {}, now); })
        .filter(function (x) { var ok = hasTitle(c, x); if (!ok) invalid++; return ok; });
    });
    out.invalid = invalid;
    return out;
  }

  var IGNORE = { id: 1, createdAt: 1, updatedAt: 1 };
  function sameContent(a, b) {
    return Object.keys(a).every(function (k) { return IGNORE[k] || a[k] === b[k] || (a[k] !== a[k] && b[k] !== b[k]); });
  }
  function matchKey(coll, r) {
    if (coll === 'habitlogs') return r.habitId + '|' + r.date;
    return TITLE_MATCH[coll] ? M.normalize(r.title) : null;
  }

  /* Reports what an import would do. Changes nothing. */
  function planImport(state, incoming) {
    var plan = { add: [], same: [], conflict: [], invalid: incoming.invalid || 0 };
    COLLS.forEach(function (coll) {
      var byId = {}, byKey = {}, used = {};
      state[coll].forEach(function (x) { byId[x.id] = x; var k = matchKey(coll, x); if (k) byKey[k] = x; });
      (incoming.data[coll] || []).forEach(function (inc) {
        var k = matchKey(coll, inc);
        var cur = byId[inc.id] || (k ? byKey[k] : null);
        if (!cur || used[cur.id]) { plan.add.push({ coll: coll, record: inc }); return; }
        used[cur.id] = true;
        (sameContent(cur, inc) ? plan.same : plan.conflict).push({ coll: coll, record: inc, current: cur });
      });
    });
    return plan;
  }
  /* What replacing everything with a full backup would do. */
  function planRestore(state, incoming) {
    var rows = [];
    COLLS.forEach(function (c) {
      var inIds = {};
      incoming.data[c].forEach(function (r) { inIds[r.id] = 1; });
      var removed = state[c].filter(function (r) { return !inIds[r.id]; }).length;
      if (state[c].length || incoming.data[c].length) rows.push({ coll: c, current: state[c].length, incoming: incoming.data[c].length, removed: removed });
    });
    return { rows: rows, valid: incoming.full && !integrity(Object.assign(empty(), incoming.data)).length, full: incoming.full };
  }

  function createStore(storage, clock) {
    clock = clock || function () { return new Date().toISOString(); };
    var state = empty(), status = 'ok', listeners = [], readable = true;

    function load() {
      state = empty(); status = 'ok'; readable = true;
      var raw;
      try { raw = storage.getItem(KEY); } catch (e) { status = 'unavailable'; readable = false; return; }
      if (!raw) return;
      try {
        var d = JSON.parse(raw);
        if ((d.schema !== SCHEMA && OLD_SCHEMAS.indexOf(d.schema) < 0) || !Array.isArray(d.tasks)) throw new Error('schema');
        state = Object.assign(empty(), d, { schema: SCHEMA });
        COLLS.forEach(function (c) { if (!Array.isArray(state[c])) state[c] = []; });
      } catch (e) { status = 'corrupt'; }
    }
    /* Unreadable saved data is never overwritten; writes are refused until the owner resets. */
    function commit(next, keepPrevious) {
      if (status === 'corrupt') return { error: 'storage-corrupt' };
      /* Saved data that could not be read at start-up may still exist. A change built on the empty
         start-up state must never replace it, so re-read first and ask for the change to be repeated. */
      if (!readable) {
        load();
        if (readable) listeners.forEach(function (f) { f(); });
        return { error: status === 'corrupt' ? 'storage-corrupt' : 'storage-unavailable' };
      }
      var serialized;
      try { serialized = JSON.stringify(next); } catch (e) { status = 'unavailable'; return { error: 'storage-unavailable' }; }
      var previousUndo = null, hadUndo = false;
      if (keepPrevious) {
        try {
          var current = storage.getItem(KEY);
          previousUndo = storage.getItem(PREV);
          hadUndo = previousUndo !== null;
          storage.setItem(PREV, current === null ? JSON.stringify(empty()) : current);
        } catch (e) {
          status = 'unavailable';
          return { error: 'storage-unavailable' };
        }
      }
      try {
        storage.setItem(KEY, serialized);
      } catch (e) {
        if (keepPrevious) {
          try {
            if (hadUndo) storage.setItem(PREV, previousUndo);
            else storage.removeItem(PREV);
          } catch (rollbackError) { /* keep the original write failure as the reported result */ }
        }
        status = 'unavailable';
        return { error: 'storage-unavailable' };
      }
      status = 'ok';
      state = next;
      listeners.forEach(function (f) { f(); });
      return {};
    }
    function log(next, action, coll, rec, fields) {
      next.audit.push({ at: clock(), action: action, coll: coll, id: rec.id, title: rec.title || '', fields: fields || [] });
    }
    function fieldKeys(coll) { return coll === 'tasks' ? M.TASK_FIELDS : S.collections[coll].fields.concat([{ k: 'label' }, { k: 'source' }]).map(function (x) { return x.k; }); }
    function diff(coll, a, b) {
      return fieldKeys(coll).filter(function (k) { return a[k] !== b[k] && !(a[k] !== a[k] && b[k] !== b[k]); })
        .map(function (k) { return { field: k, before: a[k], after: b[k] }; });
    }
    function exists(coll, id) { return state[coll].some(function (r) { return r.id === id; }); }
    function find(coll, id) { return state[coll].filter(function (r) { return r.id === id; })[0] || null; }

    var api = {
      load: load,
      get state() { return state; },
      get status() { return status; },
      onChange: function (f) { listeners.push(f); },
      find: find,
      raw: function () { try { return storage.getItem(KEY) || ''; } catch (e) { return null; } },
      bytes: function () { var raw = api.raw(); return raw === null ? 0 : raw.length; },
      integrity: function () { return integrity(state); },

      saveTask: function (input) {
        var now = clock(), next = clone(state);
        var i = next.tasks.map(function (t) { return t.id; }).indexOf(input.id);
        var prev = i >= 0 ? next.tasks[i] : null;
        var task = M.makeTask(Object.assign({}, prev || {}, input, { updatedAt: now }), now);
        if (!M.isOpen(task)) task.focus = '';
        var errors = M.validateTask(task, prev);
        if (input.due && !M.isDate(input.due)) errors.push('bad-date');
        if (task.projectId && !exists('projects', task.projectId)) errors.push('bad-ref:projectId');
        if (errors.length) return { errors: errors };
        var changes = prev ? diff('tasks', prev, task) : [];
        if (prev && !changes.length) return { task: prev };
        if (prev) next.tasks[i] = task; else next.tasks.push(task);
        log(next, prev ? 'update' : 'create', 'tasks', task, changes);
        var saved = commit(next);
        if (saved.error) return { errors: [saved.error] };
        return { task: task };
      },

      saveRecord: function (coll, input) {
        var spec = S.collections[coll], now = clock(), next = clone(state);
        if (!spec) return { errors: ['unknown-collection'] };
        var i = next[coll].map(function (r) { return r.id; }).indexOf(input.id);
        var prev = i >= 0 ? next[coll][i] : null;
        var rec = build(coll, Object.assign({}, prev || {}, input, { updatedAt: now }), now);
        var errors = S.validate(spec, rec, exists);
        if (errors.length) return { errors: errors };
        var changes = prev ? diff(coll, prev, rec) : [];
        if (prev && !changes.length) return { record: prev };
        if (prev) next[coll][i] = rec; else next[coll].push(rec);
        log(next, prev ? 'update' : 'create', coll, rec, changes);
        var saved = commit(next);
        if (saved.error) return { errors: [saved.error] };
        return { record: rec };
      },

      /* Refuses when another record requires this one; otherwise clears optional links and logs each. */
      removeRecord: function (coll, id) {
        var rec = find(coll, id);
        if (!rec) return { error: 'not-found' };
        var next = clone(state), blockers = [], clears = [], cascades = [];
        S.order.forEach(function (c) {
          S.collections[c].fields.forEach(function (fl) {
            if (fl.t !== 'r' || fl.to !== coll) return;
            next[c].filter(function (r) { return r[fl.k] === id; }).forEach(function (r) {
              if (S.collections[c].cascade || c === 'habitlogs') cascades.push([c, r]);
              else if (fl.req) blockers.push(c);
              else clears.push([c, fl.k, r]);
            });
          });
        });
        if (coll === 'projects') next.tasks.filter(function (t) { return t.projectId === id; }).forEach(function (t) { clears.push(['tasks', 'projectId', t]); });
        if (blockers.length) return { error: 'in-use', blockers: blockers.filter(function (b, i) { return blockers.indexOf(b) === i; }) };
        var now = clock();
        clears.forEach(function (c) { c[2][c[1]] = ''; c[2].updatedAt = now; log(next, 'unlink', c[0], c[2], [{ field: c[1], before: id, after: '' }]); });
        cascades.forEach(function (c) { next[c[0]] = next[c[0]].filter(function (r) { return r.id !== c[1].id; }); });
        next[coll] = next[coll].filter(function (r) { return r.id !== id; });
        log(next, 'delete', coll, rec, []);
        return commit(next);
      },

      setFocus: function (id, focus) {
        var res = M.setFocus(state.tasks, id, focus, clock());
        if (res.error) return res;
        var next = clone(state);
        next.tasks = res.tasks;
        res.changed.forEach(function (c) { log(next, 'focus', 'tasks', c.after, diff('tasks', c.before, c.after)); });
        return commit(next);
      },

      toggleHabit: function (habitId, date) {
        var habit = find('habits', habitId);
        if (!habit || !M.isDate(date)) return { error: 'not-found' };
        var existing = state.habitlogs.filter(function (l) { return l.habitId === habitId && l.date === date; })[0];
        if (existing) return api.removeRecord('habitlogs', existing.id);
        return api.saveRecord('habitlogs', { habitId: habitId, date: date });
      },

      recordQuiz: function (questionId, correct) {
        var q = find('questions', questionId);
        if (!q) return { error: 'not-found' };
        return api.saveRecord('questions', { id: q.id, attempts: (q.attempts || 0) + 1, correct: (q.correct || 0) + (correct ? 1 : 0) });
      },

      /* Adds new records; replaces differing ones only when asked. Refused if it would break relationships. */
      applyImport: function (plan, replaceConflicts) {
        var next = clone(state), now = clock();
        plan.add.forEach(function (a) {
          var rec = clone(a.record);
          if (a.coll === 'tasks' && rec.focus) {
            var taken = next.tasks.filter(function (t) { return M.isOpen(t) && t.focus === rec.focus; }).length;
            if (!M.isOpen(rec) || taken >= (rec.focus === 'main' ? 1 : 2)) rec.focus = '';
          }
          next[a.coll].push(rec);
          log(next, 'import.add', a.coll, rec);
        });
        if (replaceConflicts) {
          plan.conflict.forEach(function (c) {
            var i = next[c.coll].map(function (x) { return x.id; }).indexOf(c.current.id);
            var rec = Object.assign({}, c.record, { id: c.current.id, createdAt: c.current.createdAt, updatedAt: now });
            if (c.coll === 'tasks') rec.focus = c.current.focus && M.isOpen(rec) ? c.current.focus : '';
            next[c.coll][i] = rec;
            log(next, 'import.replace', c.coll, rec, diff(c.coll, c.current, rec));
          });
        }
        if (integrity(next).length) return { error: 'integrity' };
        return commit(next, true);
      },

      /* Replaces everything with a full backup. The previous data is kept for one undo. */
      restoreAll: function (incoming) {
        if (!incoming.full) return { error: 'not-full' };
        var next = empty();
        COLLS.forEach(function (c) { next[c] = clone(incoming.data[c]); });
        next.audit = clone(incoming.audit || []);
        if (integrity(next).length) return { error: 'integrity' };
        next.audit.push({ at: clock(), action: 'restore', coll: '', id: '', title: '', fields: [] });
        return commit(next, true);
      },
      hasUndo: function () { try { return !!storage.getItem(PREV); } catch (e) { return false; } },
      undoImport: function () {
        var prev, current;
        try { prev = storage.getItem(PREV); current = storage.getItem(KEY); } catch (e) { status = 'unavailable'; return { error: 'storage-unavailable' }; }
        if (!prev) return { error: 'none' };

        /* Validate the complete undo snapshot before it can replace the current saved data. */
        try {
          var snapshot = JSON.parse(prev);
          if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot) ||
              (snapshot.schema !== SCHEMA && OLD_SCHEMAS.indexOf(snapshot.schema) < 0) ||
              !Array.isArray(snapshot.tasks) || !Array.isArray(snapshot.audit) || snapshot.audit.some(function (entry) { return !entry || typeof entry !== 'object' || Array.isArray(entry); })) throw new Error('shape');
          var candidate = Object.assign(empty(), snapshot, { schema: SCHEMA });
          COLLS.forEach(function (coll) {
            if (!Array.isArray(snapshot[coll])) throw new Error('collection');
            snapshot[coll].forEach(function (row) {
              if (!row || typeof row !== 'object' || Array.isArray(row) ||
                  typeof row.id !== 'string' || !row.id.trim() ||
                  typeof row.createdAt !== 'string' || typeof row.updatedAt !== 'string' || typeof row.source !== 'string' || M.LABELS.indexOf(row.label) < 0) throw new Error('row');
              if (coll === 'tasks') {
                if (row.type !== 'task' || typeof row.title !== 'string' || !row.title.trim() ||
                    typeof row.system !== 'string' || !row.system.trim() ||
                    M.TASK_STATUS.indexOf(row.status) < 0 || M.PRIORITY.indexOf(row.priority) < 0 ||
                    M.LABELS.indexOf(row.label) < 0 ||
                    (row.due !== '' && !M.isDate(row.due)) ||
                    ['nextAction', 'acceptance', 'blocker', 'evidence'].some(function (key) {
                      return typeof row[key] !== 'string' && row[key] !== true;
                    }) ||
                    typeof row.projectId !== 'string' ||
                    ['focus'].some(function (key) { return ['','main','support'].indexOf(row[key]) < 0; })) throw new Error('task');
                return;
              }
              var spec = S.collections[coll];
              if (!spec || row.type !== coll) throw new Error('type');
              spec.fields.forEach(function (field) {
                var value = row[field.k];
                if (field.t === 'n' && value !== null && (typeof value !== 'number' || !isFinite(value))) throw new Error('number');
                if (field.t === 'd' && (typeof value !== 'string' || (value !== '' && !M.isDate(value)))) throw new Error('date');
                if ((field.t === 's' || field.t === 'r' || field.t === 't' || field.t === 'l') && typeof value !== 'string') throw new Error('text');
                if (field.t === 's' && field.opts.indexOf(value) < 0 && value !== '' && !field.req) throw new Error('option');
                if (field.t === 's' && field.opts.indexOf(value) < 0) throw new Error('option');
              });
              if (S.validate(spec, row, function (target, id) {
                return (candidate[target] || []).some(function (item) { return item && item.id === id; });
              }).length) throw new Error('record');
            });
          });
          if (integrity(candidate).length) throw new Error('integrity');
        } catch (e) {
          return { error: 'storage-corrupt' };
        }

        try {
          storage.setItem(KEY, prev);
          storage.removeItem(PREV);
        } catch (e) {
          try {
            if (current === null) storage.removeItem(KEY);
            else storage.setItem(KEY, current);
          } catch (rollbackError) {
            /* Storage holds the undo copy but could not be cleaned up: follow what is really saved. */
            var shown = JSON.stringify(state);
            load();
            if (JSON.stringify(state) !== shown) listeners.forEach(function (f) { f(); });
          }
          status = 'unavailable';
          return { error: 'storage-unavailable' };
        }
        status = 'ok'; load(); listeners.forEach(function (f) { f(); });
        return {};
      },

      removeMock: function () {
        var next = clone(state);
        COLLS.forEach(function (coll) {
          next[coll] = next[coll].filter(function (x) {
            if (x.label !== 'mock') return true;
            log(next, 'mock.remove', coll, x); return false;
          });
        });
        if (integrity(next).length) return { error: 'integrity' };
        return commit(next);
      },

      exportBackup: function () { return JSON.stringify(state, null, 2); },
      /* Same shape the Handoff Guard reads. Demo records are left out. */
      exportGuardTasks: function () {
        return JSON.stringify(state.tasks.filter(function (t) { return t.label !== 'mock'; }).map(function (t) {
          return { name: t.title, system: t.system, status: t.status, priority: t.priority, due: t.due,
            next_action: !!t.nextAction, blocker: !!t.blocker, evidence: !!t.evidence };
        }), null, 2);
      },
      reset: function () {
        var current, previous;
        try { current = storage.getItem(KEY); previous = storage.getItem(PREV); } catch (e) {
          status = 'unavailable';
          return { error: 'storage-unavailable' };
        }
        try {
          storage.removeItem(PREV);
          storage.removeItem(KEY);
        } catch (e) {
          try {
            if (previous !== null) storage.setItem(PREV, previous);
            if (current !== null) storage.setItem(KEY, current);
          } catch (rollbackError) { /* keep the original reset failure as the reported result */ }
          status = 'unavailable';
          return { error: 'storage-unavailable' };
        }
        status = 'ok'; state = empty();
        listeners.forEach(function (f) { f(); });
        return {};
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

  E.store = { createStore: createStore, memoryStorage: memoryStorage, parseImport: parseImport, planImport: planImport,
    planRestore: planRestore, integrity: integrity, KEY: KEY, PREV: PREV, SCHEMA: SCHEMA, COLLS: COLLS };
})(typeof window !== 'undefined' ? window : globalThis);
