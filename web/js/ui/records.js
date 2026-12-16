/* Generic list, detail and form views for every collection defined in schema.js. */
(function (root) {
  'use strict';
  var E = root.EMS, S = E.schema, K = E.ui, h = K.h, t = K.t, M = E.model;
  var store = K.store;

  function findRecord(c, id) { return c === 'projects' ? K.projects.find(id) : c === 'decisions' ? K.decisions.find(id) : c === 'notes' ? K.knowledge.find(id) : store.find(c, id); }
  function saveRecord(c, input) { return c === 'projects' ? K.projects.save(input) : c === 'decisions' ? K.decisions.save(input) : c === 'notes' ? K.knowledge.save(input) : store.saveRecord(c, input); }
  function removeRecord(c, id) { return c === 'projects' ? K.projects.remove(id) : c === 'decisions' ? K.decisions.remove(id) : c === 'notes' ? K.knowledge.remove(id) : store.removeRecord(c, id); }
  function listRecords(c) { return c === 'projects' ? K.projects.list() : c === 'decisions' ? K.decisions.list() : c === 'notes' ? K.knowledge.list() : store.state[c].slice(); }

  function spec(c) { return S.collections[c]; }
  function href(c, id) { return '#/rec/' + c + '/' + encodeURIComponent(id); }
  K.recHref = href;
  function title(c, r) { return S.titleOf(spec(c), r, function (cc, id) { return findRecord(cc, id); }); }
  K.recTitle = title;

  K.extras = K.extras || {};
  K.extras.decisions = function (record) {
    var transitions = record.status === 'Proposed' ? ['Approved', 'On Hold', 'Rejected'] :
      record.status === 'On Hold' ? ['Proposed', 'Approved', 'Rejected'] : [];
    if (!transitions.length) return null;
    var labels = { Approved: K.lang === 'en' ? 'Approve' : 'اعتماد', 'On Hold': K.lang === 'en' ? 'Put on hold' : 'تعليق', Rejected: K.lang === 'en' ? 'Reject' : 'رفض', Proposed: K.lang === 'en' ? 'Return to proposed' : 'إعادة كمقترح' };
    return K.section(K.lang === 'en' ? 'Decision actions' : 'إجراءات القرار', h('div', { class: 'actions' }, transitions.map(function (status) {
      return h('button', { class: 'btn' + (status === 'Approved' ? ' primary' : status === 'Rejected' ? ' danger' : ''), type: 'button', onclick: function () {
        var result = K.decisions.transition(record.id, status);
        if (result.errors) K.st.flash = result.errors.join(', ');
        else K.st.flash = K.lang === 'en' ? 'Decision status updated.' : 'تم تحديث حالة القرار.';
        K.render();
      } }, labels[status]);
    })));
  };

  K.extras.mailbox = function (record) {
    var transitions = K.mailbox.allowedTransitions(record.status);
    if (!transitions.length) return null;
    var labels = { Triaged: K.lang === 'en' ? 'Triage' : 'فرز', Waiting: K.lang === 'en' ? 'Wait' : 'انتظار', Actioned: K.lang === 'en' ? 'Mark actioned' : 'تم اتخاذ إجراء', Archived: K.lang === 'en' ? 'Archive' : 'أرشفة', Conflict: K.lang === 'en' ? 'Mark conflict' : 'تعارض', New: K.lang === 'en' ? 'Reopen' : 'إعادة فتح' };
    return K.section(K.lang === 'en' ? 'Message workflow' : 'سير عمل الرسالة', h('div', { class: 'actions' }, transitions.map(function (status) {
      return h('button', { class: 'btn' + (status === 'Actioned' ? ' primary' : status === 'Conflict' ? ' danger' : ''), type: 'button', onclick: function () {
        var result = K.mailbox.transition(record.id, status);
        if (result.errors) K.st.flash = result.errors.join(', ');
        else K.st.flash = K.lang === 'en' ? 'Message status updated.' : 'تم تحديث حالة الرسالة.';
        K.render();
      } }, labels[status]);
    })));
  };

  function refTitle(fl, id) { var r = id && findRecord(fl.to, id); return r ? title(fl.to, r) : ''; }

  function meta(c, r) {
    var out = [];
    spec(c).fields.forEach(function (fl) {
      var v = r[fl.k];
      if (!v || v === '') return;
      if (fl.t === 's' && fl.k !== 'confidence') out.push(K.statusBadge(v));
      else if (fl.t === 'd') out.push(K.badge(K.bdi(v)));
      else if (fl.t === 'r' && c !== 'habitlogs') out.push(K.badge(K.bdi(refTitle(fl, v))));
    });
    var extra = K.rows[c] ? K.rows[c](r) : [];
    extra.forEach(function (x) { out.push(K.badge(K.bdi(x))); });
    if (r.label === 'mock' || r.label === 'needs-review') out.push(K.labelBadge(r.label));
    return out;
  }

  K.recRow = function (c, r) {
    return h('li', null, h('a', { class: 'row', href: href(c, r.id) },
      h('span', { class: 'row-title', dir: 'auto' }, title(c, r)), h('span', { class: 'row-meta' }, meta(c, r))));
  };
  K.recList = function (c, records, limit) {
    if (!records.length) return K.empty(t('empty.records'));
    return h('ul', { class: 'list' }, (limit ? records.slice(0, limit) : records).map(function (r) { return K.recRow(c, r); }));
  };
  /* Section for a collection with an add button and a "show all" link. */
  K.collBlock = function (c, records, opts) {
    opts = opts || {};
    var sp = spec(c), q = opts.preset ? '?' + opts.preset : '';
    var body = [K.recList(c, records, opts.limit || 5)];
    if (records.length > (opts.limit || 5) && !opts.noAll) body.push(h('p', null, K.a('#/list/' + c, 'backlink', t('list.all', { n: records.length }))));
    return K.section(K.L(sp.name) + ' (' + records.length + ')', body, K.btnLink('#/add/' + c + q, t('add'), 'small'));
  };

  /* ---------- form ---------- */
  K.recForm = function (c, rec, preset) {
    var sp = spec(c), v = rec || {};
    var errors = K.errorBox();
    var fields = sp.fields.filter(function (fl) {
      return !fl.hidden && !(c === 'mailbox' && fl.k === 'status');
    }).map(function (fl) {
      var val = rec ? rec[fl.k] : (preset && preset[fl.k] !== undefined ? preset[fl.k] : (fl.def || ''));
      var id = 'f-' + fl.k, ctl;
      if (fl.t === 'l') ctl = h('textarea', { name: fl.k, id: id, rows: 3, dir: 'auto' }, val || '');
      else if (fl.t === 'n') ctl = h('input', { name: fl.k, id: id, type: 'text', inputmode: 'decimal', autocomplete: 'off', value: val === null || val === undefined ? '' : val });
      else if (fl.t === 'd') ctl = h('input', { name: fl.k, id: id, type: 'date', value: val || '' });
      else if (fl.t === 's') {
        var opts = fl.opts.map(function (o) { return [o, fl.k === 'system' ? o : K.opt(o)]; });
        if (fl.req || !fl.def) opts.unshift(['', t('choose')]);
        ctl = h('select', { name: fl.k, id: id }, opts.map(function (o) { return h('option', { value: o[0], selected: o[0] === val }, o[1]); }));
      } else if (fl.t === 'r') {
        var targets = (fl.to === 'projects' ? K.projects.list() : store.state[fl.to]).map(function (r) { return [r.id, title(fl.to, r)]; });
        ctl = h('select', { name: fl.k, id: id }, [['', t('none')]].concat(targets).map(function (o) { return h('option', { value: o[0], selected: o[0] === val }, o[1]); }));
      } else ctl = h('input', { name: fl.k, id: id, value: val || '', dir: 'auto', autocomplete: 'off' });
      return h('div', { class: 'field' }, h('label', { for: id }, K.fieldLabel(fl) + (fl.req ? ' *' : '')), ctl,
        fl.hint ? h('small', { class: 'muted' }, K.L(fl.hint)) : null);
    });
    var labelSel = h('select', { name: 'label', id: 'f-label' }, M.LABELS.filter(function (l) { return l !== 'mock' || v.label === 'mock'; })
      .map(function (l) { return h('option', { value: l, selected: l === (v.label || 'owner-reported') }, t('label.' + l)); }));
    var form = h('form', { class: 'panel', novalidate: true, onsubmit: function (ev) {
      ev.preventDefault();
      var data = rec ? { id: rec.id } : {};
      new FormData(form).forEach(function (value, key) { data[key] = value; });
      var res = saveRecord(c, data);
      if (res.errors) { errors.show(res.errors, c); return; }
      K.st.flash = t('saved');
      var target = href(c, res.record.id);
      if (location.hash === target) K.render(); else location.hash = target;
    } }, fields,
      h('details', null, h('summary', null, t('more.options')), h('div', { class: 'field' }, h('label', { for: 'f-label' }, t('f.label')), labelSel)),
      errors,
      h('div', { class: 'actions' }, h('button', { class: 'btn primary', type: 'submit' }, t('save')),
        h('a', { class: 'btn', href: rec ? href(c, rec.id) : '#/list/' + c }, t('cancel'))));
    return form;
  };

  /* ---------- detail ---------- */
  K.deleteButton = function (c, id, backHash) {
    return h('button', { class: 'btn danger', onclick: function () {
      if (!root.confirm(t('delete.confirm'))) return;
      var res = removeRecord(c, id);
      if (res.error) { K.st.flash = res.error === 'in-use' ? t('err.in-use', { x: res.blockers.map(function (b) { return K.L(spec(b).name); }).join('، ') }) : t('err.' + res.error); K.render(); return; }
      K.st.flash = t('deleted');
      if (location.hash === backHash) K.render(); else location.hash = backHash;
    } }, t('delete'));
  };

  K.historyBlock = function (c, id) {
    var items = K.recovery.history({ coll: c, id: id });
    return K.section(t('history'), items.length ? h('ul', { class: 'plain muted small' }, items.map(function (a) {
      return h('li', null, K.bdi(a.at.slice(0, 16).replace('T', ' ')), ' · ', K.bdi(a.action),
        a.fields && a.fields.length ? ' · ' + a.fields.map(function (f) { return E.i18n.strings['f.' + f.field] ? t('f.' + f.field) : f.field; }).join('، ') : '');
    })) : K.empty(t('nohistory')));
  };

  function linkify(value) {
    if (/^https?:\/\/\S+$/.test(value)) return h('a', { href: value, rel: 'noopener noreferrer', target: '_blank' }, K.bdi(value));
    return value;
  }

  K.recView = function (c, id) {
    var rec = findRecord(c, id), sp = spec(c);
    if (!rec) return null;
    var rows = [];
    sp.fields.forEach(function (fl) {
      var v = rec[fl.k];
      if (v === '' || v === null || v === undefined || (fl.hidden && !v)) return;
      var node;
      if (fl.t === 's') node = fl.k === 'system' ? v : K.opt(v);
      else if (fl.t === 'r') { var tr = findRecord(fl.to, v); node = tr ? K.a(href(fl.to, v), '', K.bdi(title(fl.to, tr))) : '-'; }
      else if (fl.t === 'n') node = K.bdi(K.num(v));
      else node = linkify(String(v));
      rows.push([h('dt', null, K.fieldLabel(fl)), h('dd', { dir: 'auto' }, node)]);
    });
    if (rec.source) rows.push([h('dt', null, t('f.source')), h('dd', { dir: 'auto' }, rec.source)]);
    var out = [
      K.a('#/list/' + c, 'backlink', t('back')),
      h('h1', { dir: 'auto' }, title(c, rec)),
      h('p', { class: 'row-meta' }, K.badge(K.L(sp.one)), K.labelBadge(rec.label)),
      h('dl', { class: 'panel' }, rows)
    ];
    if (K.extras[c]) out.push(K.extras[c](rec));
    if (!sp.hidden) out.push(h('div', { class: 'actions' }, K.btnLink('#/rec/' + c + '/' + encodeURIComponent(id) + '/edit', t('edit'), 'primary'),
      K.deleteButton(c, id, '#/list/' + c)));
    out.push(K.historyBlock(c, id));
    return out;
  };

  K.listView = function (c) {
    var sp = spec(c);
    if (!sp || sp.hidden) return null;
    var records = listRecords(c).slice().reverse();
    var body = c === 'mailbox' ? K.mailbox.threads().map(function (thread) {
      var title = thread.threadId
        ? (K.lang === 'en' ? 'Thread: ' : 'محادثة: ') + thread.threadId
        : (K.lang === 'en' ? 'Unthreaded message' : 'رسالة بلا محادثة');
      return h('section', { class: 'panel mailbox-thread' },
        h('h2', { dir: 'auto' }, title),
        h('ul', { class: 'list' }, thread.messages.map(function (message) { return K.recRow('mailbox', message); })));
    }) : [K.recList(c, records)];
    if (c === 'mailbox' && !body.length) body = [K.empty(t('empty.records'))];
    return [h('div', { class: 'block-head' }, h('h1', null, K.L(sp.name)), K.btnLink('#/add/' + c, t('add'), 'primary')), body,
      h('p', null, K.a('#/system/' + sp.sys, 'backlink', t('back')))];
  };

  /* Per-collection row badges. */
  K.rows.transactions = function (r) { return [(r.kind === 'Income' ? '+' : '-') + K.num(r.amount), K.opt(r.basis)]; };
  K.rows.deals = function (r) {
    var f = E.calc.dealFigures(r);
    return [K.opt(r.basis)].concat(f ? [t('margin') + ' ' + K.num(f.margin)] : []);
  };
  K.rows.assessments = function (r) { var p = E.calc.pct(r); return p === null ? [t('not.taken')] : [K.num(r.score) + '/' + K.num(r.maxScore)]; };
  K.rows.studysessions = function (r) { return [K.num(r.minutes) + ' ' + t('min')]; };
  K.rows.courses = function (r) { return r.credits !== null ? [K.num(r.credits) + ' ' + t('credits')] : []; };
  K.rows.inventory = function (r) { return [K.num(r.qty) + ' ' + (r.unit || '')]; };
  K.rows.budgets = function (r) { return [r.month, K.num(r.amount)]; };
  K.rows.skills = function (r) { return [r.evidence ? t('has.evidence') : t('self.rated')]; };
  K.rows.goals = function (r) { return r.progress !== null ? [K.num(r.progress) + '%'] : []; };
  K.rows.notes = function (r) { return r.tags ? [r.tags] : []; };
  K.rows.questions = function (r) { return r.attempts ? [K.num(r.correct) + '/' + K.num(r.attempts)] : []; };
})(window);
