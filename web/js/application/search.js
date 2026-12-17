/* Privacy-aware search document index over existing local application services. No persisted index. */
(function (root) {
  'use strict';
  var E = root.EMS = root.EMS || {};
  function createSearch(deps) {
    deps = deps || {};
    var schema = deps.schema, tasks = deps.tasks, knowledge = deps.knowledge;
    if (!schema || !Array.isArray(schema.order) || !schema.collections) throw new TypeError('search-schema-required');
    if (!tasks || typeof tasks.list !== 'function') throw new TypeError('search-task-service-required');
    if (!knowledge || typeof knowledge.list !== 'function') throw new TypeError('search-knowledge-service-required');
    if (typeof deps.titleOf !== 'function' || typeof deps.href !== 'function') throw new TypeError('search-navigation-required');
    function documents() {
      var state = typeof deps.getState === 'function' ? deps.getState() : {};
      var docs = tasks.list().map(function (x) {
        return { kind: 'task', title: x.title, href: '#/task/' + encodeURIComponent(x.id),
          text: [x.system, x.nextAction, x.blocker, x.acceptance, x.evidence].filter(function (v) { return typeof v === 'string'; }).join(' ') };
      });
      schema.order.forEach(function (coll) {
        var spec = schema.collections[coll];
        if (!spec || spec.private || spec.hidden) return;
        var rows = coll === 'notes' ? knowledge.list() : (Array.isArray(state[coll]) ? state[coll] : []);
        rows.forEach(function (record) {
          docs.push({ kind: coll, title: deps.titleOf(coll, record), href: deps.href(coll, record.id),
            text: spec.fields.filter(function (field) { return field.t === 't' || field.t === 'l' || field.t === 's'; })
              .map(function (field) { return record[field.k]; }).join(' ') });
        });
      });
      var activeLang = typeof deps.getLang === 'function' ? deps.getLang() : (deps.lang || 'ar');
      (deps.systems || []).forEach(function (system) {
        docs.push({ kind: 'system', title: system.name[activeLang], href: '#/system/' + system.id,
          text: [system.code, system.name.ar, system.name.en, system.purpose.ar, system.purpose.en].join(' ') });
      });
      return docs;
    }
    return Object.freeze({ documents: documents });
  }
  E.application = E.application || {};
  E.application.createSearch = createSearch;
})(typeof window !== 'undefined' ? window : globalThis);
