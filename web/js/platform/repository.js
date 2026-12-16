/* Stable persistence port. The legacy store remains the adapter in Stage 1. */
(function (root) {
  'use strict';
  var E = root.EMS = root.EMS || {};
  var METHODS = [
    'load','onChange','find','raw','bytes','integrity','saveTask','saveRecord',
    'removeRecord','setFocus','toggleHabit','recordQuiz','applyImport','restoreAll',
    'hasUndo','undoImport','removeMock','exportBackup','exportGuardTasks','reset'
  ];
  function createRepository(adapter) {
    if (!adapter) throw new TypeError('repository-adapter-required');
    METHODS.forEach(function (name) {
      if (typeof adapter[name] !== 'function') throw new TypeError('repository-method-required:' + name);
    });
    var port = {};
    METHODS.forEach(function (name) {
      port[name] = function () { return adapter[name].apply(adapter, arguments); };
    });
    port.listTasks = function () {
      if (!adapter.state || !Array.isArray(adapter.state.tasks)) throw new TypeError('repository-task-collection-required');
      return adapter.state.tasks.slice();
    };
    port.listProjects = function () {
      if (!adapter.state || !Array.isArray(adapter.state.projects)) throw new TypeError('repository-project-collection-required');
      return adapter.state.projects.slice();
    };
    port.listDecisions = function () {
      if (!adapter.state || !Array.isArray(adapter.state.decisions)) throw new TypeError('repository-decision-collection-required');
      return adapter.state.decisions.slice();
    };
    port.listNotes = function () {
      if (!adapter.state || !Array.isArray(adapter.state.notes)) throw new TypeError('repository-note-collection-required');
      return adapter.state.notes.slice();
    };
    port.listMailbox = function () {
      if (!adapter.state || !Array.isArray(adapter.state.mailbox)) throw new TypeError('repository-mailbox-collection-required');
      return adapter.state.mailbox.slice();
    };
    Object.defineProperties(port, {
      state: { enumerable: true, get: function () { return adapter.state; } },
      status: { enumerable: true, get: function () { return adapter.status; } }
    });
    return Object.freeze(port);
  }
  E.platform = E.platform || {};
  E.platform.createRepository = createRepository;
  E.platform.REPOSITORY_METHODS = METHODS.slice();
})(typeof window !== 'undefined' ? window : globalThis);
