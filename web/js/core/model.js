/* Domain model and rules. No DOM, no storage: testable in Node. */
(function (root) {
  'use strict';
  var E = root.EMS = root.EMS || {};

  var TASK_STATUS = ['Not started', 'In progress', 'Done', 'Archived'];
  var PRIORITY = ['P1', 'P2', 'P3'];
  var PROJECT_STATUS = ['Planning', 'In progress', 'Paused', 'Done'];
  var LABELS = ['verified', 'owner-reported', 'assumption', 'proposal', 'draft', 'mock', 'unverified', 'needs-review'];
  var TRANSITIONS = {
    'Not started': ['In progress', 'Archived'],
    'In progress': ['Done', 'Not started', 'Archived'],
    'Done': ['In progress', 'Archived'],
    'Archived': ['Not started']
  };
  var TASK_FIELDS = ['title', 'system', 'status', 'priority', 'due', 'nextAction', 'acceptance',
    'blocker', 'evidence', 'projectId', 'label', 'source', 'focus'];

  function isDate(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var d = new Date(s + 'T00:00:00Z');
    return !isNaN(d) && d.toISOString().slice(0, 10) === s;
  }

  function newId(prefix) {
    var r = root.crypto && root.crypto.randomUUID ? root.crypto.randomUUID().slice(0, 8)
      : Math.floor(Math.random() * 0xffffffff).toString(16);
    return prefix + '-' + Date.now().toString(36) + '-' + r;
  }

  function str(v) { return typeof v === 'string' ? v.trim() : ''; }

  /* A text field may also be `true`: the source said a value exists but did not export its text. */
  function textOrFlag(v) { return v === true ? true : str(v); }

  function makeTask(input, now) {
    now = now || new Date().toISOString();
    return {
      id: str(input.id) || newId('task'),
      type: 'task',
      title: str(input.title),
      system: str(input.system),
      status: TASK_STATUS.indexOf(input.status) >= 0 ? input.status : 'Not started',
      priority: PRIORITY.indexOf(input.priority) >= 0 ? input.priority : 'P2',
      due: isDate(str(input.due)) ? str(input.due) : '',
      nextAction: textOrFlag(input.nextAction),
      acceptance: textOrFlag(input.acceptance),
      blocker: textOrFlag(input.blocker),
      evidence: textOrFlag(input.evidence),
      projectId: str(input.projectId),
      label: LABELS.indexOf(input.label) >= 0 ? input.label : 'owner-reported',
      source: str(input.source),
      focus: input.focus === 'main' || input.focus === 'support' ? input.focus : '',
      createdAt: str(input.createdAt) || now,
      updatedAt: str(input.updatedAt) || now
    };
  }

  /* Rules for a change the owner makes in the app. Returns error codes (empty = allowed). */
  function validateTask(next, prev) {
    var errors = [];
    if (!next.title) errors.push('title-required');
    if (!next.system) errors.push('system-required');
    var changed = !prev || prev.status !== next.status;
    if (prev && changed && TRANSITIONS[prev.status].indexOf(next.status) < 0) errors.push('bad-transition');
    if (next.status === 'In progress' && !next.nextAction) errors.push('next-action-required');
    if (next.status === 'Done' && !next.evidence) errors.push('evidence-required');
    return errors;
  }

  function isOpen(t) { return t.status === 'Not started' || t.status === 'In progress'; }

  function daysBetween(from, to) {
    return Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000);
  }

  /* The app never picks priorities itself: main and supporting come only from the owner's focus flags. */
  function cockpit(tasks, today) {
    var open = tasks.filter(isOpen);
    var active = open.filter(function (t) { return t.status === 'In progress'; });
    var dated = open.filter(function (t) { return t.due; })
      .sort(function (a, b) { return a.due < b.due ? -1 : a.due > b.due ? 1 : 0; });
    return {
      main: open.filter(function (t) { return t.focus === 'main'; })[0] || null,
      support: open.filter(function (t) { return t.focus === 'support'; }).slice(0, 2),
      active: active,
      blocked: open.filter(function (t) { return !!t.blocker; }),
      nextActions: active.filter(function (t) { return typeof t.nextAction === 'string' && t.nextAction; }),
      overdue: dated.filter(function (t) { return t.due < today; }),
      upcoming: dated.filter(function (t) { var d = daysBetween(today, t.due); return d >= 0 && d <= 14; }),
      noDue: active.filter(function (t) { return !t.due; }),
      p1Active: active.filter(function (t) { return t.priority === 'P1'; }).length,
      openCount: open.length
    };
  }

  /* Returns a new task list with the focus applied. At most 1 main and 2 supporting. */
  function setFocus(tasks, id, focus, now) {
    var target = tasks.filter(function (t) { return t.id === id; })[0];
    if (!target) return { error: 'not-found' };
    if (focus && !isOpen(target)) return { error: 'focus-closed' };
    if (focus === 'support') {
      var others = tasks.filter(function (t) { return t.id !== id && isOpen(t) && t.focus === 'support'; });
      if (others.length >= 2) return { error: 'support-full' };
    }
    var changed = [];
    var out = tasks.map(function (t) {
      var f = t.focus;
      if (t.id === id) f = focus;
      else if (focus === 'main' && t.focus === 'main') f = '';
      if (f === t.focus) return t;
      var copy = Object.assign({}, t, { focus: f, updatedAt: now });
      changed.push({ before: t, after: copy });
      return copy;
    });
    return { tasks: out, changed: changed };
  }

  function normalize(s) {
    return String(s || '').toLowerCase()
      .replace(/[ً-ٰٟـ]/g, '')
      .replace(/[آأإ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي');
  }

  /* docs: [{title, text, ...}] - every query word must appear; title hits rank first. */
  function search(docs, query) {
    var words = normalize(query).split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return docs.map(function (d) {
      var title = normalize(d.title), all = title + ' ' + normalize(d.text);
      if (!words.every(function (w) { return all.indexOf(w) >= 0; })) return null;
      return { doc: d, score: words.filter(function (w) { return title.indexOf(w) >= 0; }).length };
    }).filter(Boolean).sort(function (a, b) { return b.score - a.score; })
      .map(function (x) { return x.doc; });
  }

  E.model = {
    TASK_STATUS: TASK_STATUS, PRIORITY: PRIORITY, PROJECT_STATUS: PROJECT_STATUS, LABELS: LABELS,
    TRANSITIONS: TRANSITIONS, TASK_FIELDS: TASK_FIELDS, isDate: isDate, newId: newId, makeTask: makeTask,
    validateTask: validateTask, isOpen: isOpen, cockpit: cockpit, setFocus: setFocus,
    daysBetween: daysBetween, normalize: normalize, search: search
  };
})(typeof window !== 'undefined' ? window : globalThis);
