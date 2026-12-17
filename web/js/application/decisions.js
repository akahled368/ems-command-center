/* Decisions & Governance application boundary. Uses existing records and audit persistence. */
(function (root) {
  'use strict';
  var E = root.EMS = root.EMS || {};
  var TRANSITIONS = {
    Proposed: ['Approved', 'On Hold', 'Rejected'],
    'On Hold': ['Proposed', 'Approved', 'Rejected'],
    Approved: [],
    Rejected: []
  };

  function createDecisions(repository) {
    if (!repository) throw new TypeError('decisions-repository-required');
    ['listDecisions', 'find', 'saveRecord', 'removeRecord'].forEach(function (method) {
      if (typeof repository[method] !== 'function') throw new TypeError('decisions-repository-method-required:' + method);
    });
    function find(id) { return repository.find('decisions', id); }
    function save(input) {
      var current = input.id ? find(input.id) : null;
      var nextStatus = input.status || (current ? current.status : 'Proposed');
      if (!current && nextStatus !== 'Proposed') return { errors: ['invalid-initial-decision-status'] };
      if (current && nextStatus !== current.status &&
          (!TRANSITIONS[current.status] || TRANSITIONS[current.status].indexOf(nextStatus) < 0)) {
        return { errors: ['invalid-decision-transition:' + current.status + ':' + nextStatus] };
      }
      return repository.saveRecord('decisions', input);
    }
    return Object.freeze({
      list: function () { return repository.listDecisions(); },
      find: find,
      save: save,
      remove: function (id) { return repository.removeRecord('decisions', id); },
      transition: function (id, status) {
        var current = find(id);
        if (!current) return { error: 'not-found' };
        if (!TRANSITIONS[current.status] || TRANSITIONS[current.status].indexOf(status) < 0) {
          return { errors: ['invalid-decision-transition:' + current.status + ':' + status] };
        }
        return save({ id: id, status: status });
      },
      forProject: function (projectId) {
        return repository.listDecisions().filter(function (decision) { return decision.projectId === projectId; });
      }
    });
  }

  E.application = E.application || {};
  E.application.createDecisions = createDecisions;
  E.application.DECISION_TRANSITIONS = TRANSITIONS;
})(typeof window !== 'undefined' ? window : globalThis);
