/* Application composition root: owns concrete adapters and exposes application ports. */
(function (root) {
  'use strict';
  var E = root.EMS = root.EMS || {};
  function createApplication(options) {
    options = options || {};
    var storage = options.storage, volatile = false;
    if (!storage) {
      try {
        storage = root.localStorage;
        storage.getItem('x');
      } catch (e) {
        storage = E.store.memoryStorage();
        volatile = true;
      }
    }
    var adapter = E.store.createStore(storage, options.clock);
    var repository = E.platform.createRepository(adapter);
    var preferences = {};
    function getPreference(key) {
      try { return storage.getItem(key); } catch (e) { return preferences[key] || null; }
    }
    function setPreference(key, value) {
      try { storage.setItem(key, value); } catch (e) { preferences[key] = String(value); }
    }
    return Object.freeze({
      repository: repository,
      storageVolatile: volatile || !!storage.volatile,
      getPreference: getPreference,
      setPreference: setPreference
    });
  }
  E.application = { create: createApplication };
})(typeof window !== 'undefined' ? window : globalThis);
