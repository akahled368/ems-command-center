/* Application composition root: the only place that selects concrete adapters. */
(function (root) {
  'use strict';
  var E = root.EMS = root.EMS || {};
  function createApplication(options) {
    options = options || {};
    var storage = options.storage || E.store.memoryStorage();
    var adapter = E.store.createStore(storage, options.clock);
    var repository = E.platform.createRepository(adapter);
    return Object.freeze({ repository: repository, storage: storage });
  }
  E.application = { create: createApplication };
})(typeof window !== 'undefined' ? window : globalThis);
