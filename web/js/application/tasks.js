/* Tasks & Execution application boundary. Depends only on the repository port. */
(function (root) {
  'use strict';
  var E = root.EMS = root.EMS || {};

  function createTasks(repository) {
    if (!repository) throw new TypeError('tasks-repository-required');
    ['find', 'saveTask', 'setFocus'].forEach(function (method) {
      if (typeof repository[method] !== 'function') throw new TypeError('tasks-repository-method-required:' + method);
    });
    if (!repository.state || !Array.isArray(repository.state.tasks)) {
      throw new TypeError('tasks-repository-state-required');
    }
    return Object.freeze({
      list: function () { return repository.state.tasks.slice(); },
      find: function (id) { return repository.find('tasks', id); },
      save: function (input) { return repository.saveTask(input); },
      setFocus: function (id, focus) { return repository.setFocus(id, focus); }
    });
  }

  E.application = E.application || {};
  E.application.createTasks = createTasks;
})(typeof window !== 'undefined' ? window : globalThis);
