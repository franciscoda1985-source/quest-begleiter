/* On-device storage for the large things: imported content and mp3s.
   Progress (party, read marks) is small and stays in localStorage. */
(function () {
  "use strict";

  var opening = null;

  function db() {
    if (!opening) {
      opening = new Promise(function (resolve, reject) {
        var request = indexedDB.open("quest", 1);
        request.onupgradeneeded = function () {
          request.result.createObjectStore("packs");
          request.result.createObjectStore("audio");
        };
        request.onsuccess = function () { resolve(request.result); };
        request.onerror = function () { reject(request.error); };
      });
    }
    return opening;
  }

  /* Resolves only once the transaction has committed, so "saved" means saved. */
  function run(store, mode, work) {
    return db().then(function (base) {
      return new Promise(function (resolve, reject) {
        var tx = base.transaction(store, mode);
        var request = work(tx.objectStore(store));
        tx.oncomplete = function () { resolve(request.result); };
        tx.onerror = tx.onabort = function () { reject(tx.error); };
      });
    });
  }

  window.Store = {
    get: function (store, key) { return run(store, "readonly", function (s) { return s.get(key); }); },
    put: function (store, key, value) { return run(store, "readwrite", function (s) { return s.put(value, key); }); },
    remove: function (store, key) { return run(store, "readwrite", function (s) { return s.delete(key); }); },
    keys: function (store) { return run(store, "readonly", function (s) { return s.getAllKeys(); }); }
  };
})();
