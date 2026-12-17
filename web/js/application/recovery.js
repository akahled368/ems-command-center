/* Local audit, backup and recovery application boundary. Preserves the legacy store format. */
(function (root) {
  'use strict';
  var E = root.EMS = root.EMS || {};
  function copy(value) { return value === undefined ? value : JSON.parse(JSON.stringify(value)); }
  function createRecovery(repository, storeTools) {
    if (!repository) throw new TypeError('recovery-repository-required');
    if (!storeTools || typeof storeTools.parseImport !== 'function' || typeof storeTools.planRestore !== 'function')
      throw new TypeError('recovery-store-tools-required');
    ['integrity', 'exportBackup', 'applyImport', 'restoreAll', 'hasUndo', 'undoImport', 'bytes'].forEach(function (method) {
      if (typeof repository[method] !== 'function') throw new TypeError('recovery-repository-method-required:' + method);
    });
    function history(filters) {
      filters = filters || {};
      var rows = repository.state && Array.isArray(repository.state.audit) ? repository.state.audit : [];
      return rows.filter(function (event) {
        return (!filters.coll || event.coll === filters.coll) &&
          (!filters.id || event.id === filters.id) &&
          (!filters.action || event.action === filters.action);
      }).slice().reverse().map(copy);
    }
    return Object.freeze({
      history: history,
      integrity: function () { return copy(repository.integrity()); },
      status: function () { return repository.status; },
      bytes: function () { return repository.bytes(); },
      raw: function () { return repository.raw(); },
      exportBackup: function () { return repository.exportBackup(); },
      parseImport: function (text, now) { return storeTools.parseImport(text, now); },
      planImport: function (incoming) { return storeTools.planImport(repository.state, incoming); },
      planRestore: function (incoming) { return storeTools.planRestore(repository.state, incoming); },
      applyImport: function (plan, replaceConflicts) { return repository.applyImport(plan, replaceConflicts); },
      restoreAll: function (incoming) { return repository.restoreAll(incoming); },
      hasUndo: function () { return repository.hasUndo(); },
      undoImport: function () { return repository.undoImport(); }
    });
  }
  E.application = E.application || {};
  E.application.createRecovery = createRecovery;
})(typeof window !== 'undefined' ? window : globalThis);
