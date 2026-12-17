/* Read-only specialist workspace projections over the existing local repository. Not an auth boundary. */
(function (root) {
  'use strict';
  var E = root.EMS = root.EMS || {};
  function copy(value) { return JSON.parse(JSON.stringify(value)); }
  function createWorkspaces(repository, schema) {
    if (!repository || !repository.state) throw new TypeError('workspaces-repository-required');
    if (!schema || !schema.collections || !Array.isArray(schema.order)) throw new TypeError('workspaces-schema-required');
    function known(collection) {
      if (collection === 'tasks') return true;
      return !!schema.collections[collection];
    }
    function list(collection) {
      if (!known(collection)) throw new TypeError('unknown-workspace-collection:' + collection);
      var rows = repository.state[collection];
      if (!Array.isArray(rows)) throw new TypeError('workspace-collection-unavailable:' + collection);
      return copy(rows);
    }
    function collectionsFor(systemId) {
      return schema.order.filter(function (collection) {
        return schema.collections[collection].sys === systemId;
      }).map(function (collection) {
        var spec = schema.collections[collection];
        return { key: collection, name: copy(spec.name), one: copy(spec.one), private: !!spec.private, hidden: !!spec.hidden };
      });
    }
    return Object.freeze({
      list: list,
      collectionsFor: collectionsFor,
      listTasks: function (systemId) {
        if (typeof repository.listTasks !== 'function') throw new TypeError('workspace-task-query-required');
        return repository.listTasks().filter(function (task) { return !systemId || task.system === systemId; }).map(copy);
      }
    });
  }
  E.application = E.application || {};
  E.application.createWorkspaces = createWorkspaces;
})(typeof window !== 'undefined' ? window : globalThis);
