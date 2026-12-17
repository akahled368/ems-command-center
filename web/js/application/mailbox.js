/* Local-first Mailbox & Handoffs service. Duplicate source IDs remain separate records. */
(function (root) {
  'use strict';
  var E = root.EMS = root.EMS || {};
  var TRANSITIONS = {
    New: ['Triaged', 'Waiting', 'Conflict', 'Archived'],
    Triaged: ['Waiting', 'Actioned', 'Conflict', 'Archived'],
    Waiting: ['Triaged', 'Actioned', 'Conflict', 'Archived'],
    Actioned: ['Archived'],
    Conflict: ['Triaged', 'Archived'],
    Archived: []
  };
  function clean(value) { return String(value === null || value === undefined ? '' : value).trim().toLocaleLowerCase(); }
  function createMailbox(repository) {
    if (!repository) throw new TypeError('mailbox-repository-required');
    ['listMailbox', 'find', 'saveRecord', 'removeRecord'].forEach(function (method) {
      if (typeof repository[method] !== 'function') throw new TypeError('mailbox-repository-method-required:' + method);
    });
    function list(filters) {
      filters = filters || {};
      var status = clean(filters.status), channel = clean(filters.channel), projectId = filters.projectId || '', query = clean(filters.query);
      return repository.listMailbox().filter(function (message) {
        if (status && clean(message.status) !== status) return false;
        if (channel && clean(message.channel) !== channel) return false;
        if (projectId && message.projectId !== projectId) return false;
        if (query && [message.title, message.summary, message.body, message.sender, message.recipient, message.threadId].map(clean).join(' ').indexOf(query) < 0) return false;
        return true;
      });
    }
    function duplicateGroups() {
      var groups = {};
      repository.listMailbox().forEach(function (message) {
        if (!message.externalId) return;
        var key = clean(message.channel) + '::' + clean(message.externalId);
        groups[key] = groups[key] || [];
        groups[key].push(message);
      });
      return Object.keys(groups).filter(function (key) { return groups[key].length > 1; }).sort().map(function (key) {
        return { key: key, channel: groups[key][0].channel, externalId: groups[key][0].externalId, records: groups[key].slice() };
      });
    }
    function threads() {
      var groups = Object.create(null);
      repository.listMailbox().slice().reverse().forEach(function (message) {
        var key = message.threadId ? 'thread:' + message.threadId : 'message:' + message.id;
        groups[key] = groups[key] || [];
        groups[key].push(message);
      });
      return Object.keys(groups).map(function (key) {
        return { threadId: groups[key][0].threadId || '', messages: groups[key].slice() };
      });
    }
    return Object.freeze({
      list: list,
      find: function (id) { return repository.find('mailbox', id); },
      save: function (input) { return repository.saveRecord('mailbox', input); },
      remove: function (id) { return repository.removeRecord('mailbox', id); },
      forThread: function (threadId) { return list().filter(function (message) { return message.threadId === threadId; }); },
      threads: threads,
      duplicateGroups: duplicateGroups,
      allowedTransitions: function (status) { return (TRANSITIONS[status] || []).slice(); },
      transition: function (id, status) {
        var current = repository.find('mailbox', id);
        if (!current) return { error: 'not-found' };
        if (!TRANSITIONS[current.status] || TRANSITIONS[current.status].indexOf(status) < 0) {
          return { errors: ['invalid-mailbox-transition:' + current.status + ':' + status] };
        }
        return repository.saveRecord('mailbox', { id: id, status: status });
      }
    });
  }
  E.application = E.application || {};
  E.application.createMailbox = createMailbox;
})(typeof window !== 'undefined' ? window : globalThis);
