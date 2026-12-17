/* Knowledge & Research application boundary over the existing notes collection. */
(function (root) {
  'use strict';
  var E = root.EMS = root.EMS || {};
  function clean(value) { return String(value === null || value === undefined ? '' : value).trim().toLocaleLowerCase(); }
  function createKnowledge(repository) {
    if (!repository) throw new TypeError('knowledge-repository-required');
    ['listNotes', 'find', 'saveRecord', 'removeRecord'].forEach(function (method) {
      if (typeof repository[method] !== 'function') throw new TypeError('knowledge-repository-method-required:' + method);
    });
    function list(filters) {
      filters = filters || {};
      var kind = clean(filters.kind), tag = clean(filters.tag), projectId = filters.projectId || '', courseId = filters.courseId || '', query = clean(filters.query);
      return repository.listNotes().filter(function (note) {
        if (kind && clean(note.kind) !== kind) return false;
        if (projectId && note.projectId !== projectId) return false;
        if (courseId && note.courseId !== courseId) return false;
        if (tag && !String(note.tags || '').split(',').some(function (item) { return clean(item) === tag; })) return false;
        if (query) {
          var haystack = [note.title, note.kind, note.body, note.source, note.tags].map(clean).join(' ');
          if (haystack.indexOf(query) < 0) return false;
        }
        return true;
      });
    }
    return Object.freeze({
      list: list,
      find: function (id) { return repository.find('notes', id); },
      save: function (input) { return repository.saveRecord('notes', input); },
      remove: function (id) { return repository.removeRecord('notes', id); },
      forProject: function (projectId) { return list({ projectId: projectId }); },
      forCourse: function (courseId) { return list({ courseId: courseId }); },
      search: function (query) { return list({ query: query }); },
      sourcesByDate: function () {
        return list({ kind: 'Source' }).concat(list({ kind: 'Research' })).slice().sort(function (a, b) {
          var left = String(a.sourceDate || '');
          var right = String(b.sourceDate || '');
          if (left !== right) return right.localeCompare(left);
          return String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || ''));
        });
      },
      sourceQuality: function () {
        var sources = list({ kind: 'Source' }).concat(list({ kind: 'Research' }));
        return {
          total: sources.length,
          missingSource: sources.filter(function (note) { return !String(note.source || '').trim(); }).length,
          missingSourceDate: sources.filter(function (note) { return !String(note.sourceDate || '').trim(); }).length
        };
      }
    });
  }
  E.application = E.application || {};
  E.application.createKnowledge = createKnowledge;
})(typeof window !== 'undefined' ? window : globalThis);
