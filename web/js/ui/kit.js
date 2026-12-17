/* Shared UI helpers. Text is always inserted as text nodes, never as markup. */
(function (root) {
  'use strict';
  var E = root.EMS, M = E.model, S = E.schema, doc = root.document;

  var application = E.application.create();
  var tasks = E.application.createTasks(application.repository);
  var projects = E.application.createProjects(application.repository, tasks);
  var decisions = E.application.createDecisions(application.repository);
  var knowledge = E.application.createKnowledge(application.repository);
  var mailbox = E.application.createMailbox(application.repository);
  var recovery = E.application.createRecovery(application.repository, E.store);
  var workspaces = E.application.createWorkspaces(application.repository, E.schema);
  var search = E.application.createSearch({ schema: E.schema, tasks: tasks, knowledge: knowledge, getState: function () { return application.repository.state; }, systems: E.systems.list, getLang: function () { return lang; }, titleOf: function (c, r) { return E.schema.titleOf(E.schema.collections[c], r, function (cc, id) { return application.repository.find(cc, id); }); }, href: function (c, id) { return '#/rec/' + c + '/' + encodeURIComponent(id); } });
  var lang = application.getPreference('ems-lang') === 'en' ? 'en' : 'ar';

  var K = E.ui = {
    storageVolatile: application.storageVolatile, store: application.repository, tasks: tasks, projects: projects, decisions: decisions, knowledge: knowledge, mailbox: mailbox, search: search, recovery: recovery, workspaces: workspaces,
    st: { filter: 'open', query: '', plan: null, restore: null, flash: '', quiz: null, calc: {}, kn: '', persisted: null },
    render: function () {},
    get lang() { return lang; },
    setLang: function (l) { lang = l; application.setPreference('ems-lang', l); }
  };
  K.t = function (k, v) { return E.i18n.t(lang, k, v); };
  /* Message for a failed action. Marks the next flash as an error so it is not shown like a success. */
  K.err = function (code, v) {
    var key = 'err.' + String(code).split(':')[0];
    if (!E.i18n.strings[key]) key = 'err.generic';
    K.st.flashBad = true;
    return K.t(key, v);
  };
  K.L = function (x) { return Array.isArray(x) ? x[lang === 'en' ? 1 : 0] : x[lang]; };
  K.opt = function (v) { return v ? S.optLabel(lang, v) : ''; };
  K.today = function () {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  };
  K.num = function (n, d) { return n === null || n === undefined || n !== n ? '-' : Number(n).toLocaleString('en-US', { maximumFractionDigits: d === undefined ? 2 : d }); };
  K.money = function (n) { return K.num(n) + ' ' + (lang === 'en' ? 'EGP' : 'ج.م'); };

  K.h = function h(tag, attrs) {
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
  };
  var h = K.h;
  K.bdi = function (s) { return h('bdi', null, s); };
  K.section = function (title, body, extra) {
    return h('section', { class: 'block' }, h('div', { class: 'block-head' }, h('h2', null, title), extra || null), body);
  };
  K.empty = function (text) { return h('p', { class: 'empty' }, text); };
  K.badge = function (text, kind) { return h('span', { class: 'badge ' + (kind || '') }, text); };
  K.statusBadge = function (s) {
    var kind = { Active: 'ok', Preparing: 'warn', Done: 'ok', 'In progress': 'info', Approved: 'ok', Completed: 'ok', Paid: 'ok', Lost: 'bad', Rejected: 'bad' }[s] || '';
    if (!s) return K.badge(K.t('status.none'));
    var key = 'status.' + s;
    return K.badge(E.i18n.strings[key] ? K.t(key) : K.opt(s), kind);
  };
  K.labelBadge = function (l) { return K.badge(K.t('label.' + l), l === 'mock' ? 'mock' : l === 'verified' ? 'ok' : 'soft'); };
  K.fieldText = function (v) { return v === true ? K.t('flag') : v; };
  K.a = function (href, cls, children) { return h('a', { href: href, class: cls }, children); };
  K.btnLink = function (href, text, cls) { return h('a', { class: 'btn ' + (cls || ''), href: href }, text); };
  K.fieldLabel = function (fl) { return K.L(fl.l); };

  /* "required:title" -> "Enter this: Title" */
  K.errText = function (e, coll) {
    var p = e.split(':'), code = p[0], f = p[1];
    var msg = E.i18n.strings['err.' + code] ? K.t('err.' + code) : e;
    if (f) {
      var fl = null;
      (coll ? [coll] : S.order).forEach(function (c) { S.collections[c].fields.forEach(function (x) { if (x.k === f && !fl) fl = x; }); });
      var label = fl ? K.fieldLabel(fl) : (E.i18n.strings['f.' + f] ? K.t('f.' + f) : f);
      msg += ' (' + label + ')';
    }
    return msg;
  };
  K.errorBox = function (errors) {
    var box = h('div', { class: 'notice bad', role: 'alert', hidden: true });
    box.show = function (list, coll) {
      box.hidden = false;
      box.replaceChildren.apply(box, list.map(function (e) { return h('p', null, K.errText(e, coll)); }));
      box.scrollIntoView({ block: 'center' });
    };
    return box;
  };
  K.download = function (name, content) {
    var url = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
    var a = h('a', { href: url, download: name });
    doc.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  };
  K.rows = {};      /* per-collection extra badges for list rows */
  K.extras = {};    /* per-collection extra sections on the detail page */
  K.modules = {};   /* per-system page bodies */
})(window);
