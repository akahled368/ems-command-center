/* Projects & Portfolio application boundary. Depends on repository and Tasks ports. */
(function (root) {
  'use strict';
  var E = root.EMS = root.EMS || {};

  function createProjects(repository, tasks) {
    if (!repository) throw new TypeError('projects-repository-required');
    if (!tasks) throw new TypeError('projects-tasks-service-required');
    ['listProjects', 'find', 'saveRecord', 'removeRecord'].forEach(function (method) {
      if (typeof repository[method] !== 'function') throw new TypeError('projects-repository-method-required:' + method);
    });
    if (typeof tasks.list !== 'function') throw new TypeError('projects-tasks-service-method-required:list');
    return Object.freeze({
      list: function () { return repository.listProjects(); },
      find: function (id) { return repository.find('projects', id); },
      save: function (input) { return repository.saveRecord('projects', input); },
      remove: function (id) { return repository.removeRecord('projects', id); },
      tasksFor: function (projectId) {
        return tasks.list().filter(function (task) { return task.projectId === projectId; });
      }
    });
  }

  E.application = E.application || {};
  E.application.createProjects = createProjects;
})(typeof window !== 'undefined' ? window : globalThis);
