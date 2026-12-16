/* Offline copy of the app files only; owner data never passes through here.
 * Network first, so an update is not hidden behind an old cache. Bump CACHE when files change. */
var CACHE = 'ems-shell-v13';
var FILES = ['./', 'index.html', 'manifest.webmanifest', 'css/app.css', 'js/core/model.js', 'js/core/schema.js', 'js/core/store.js', 'js/platform/repository.js', 'js/platform/application.js', 'js/application/tasks.js', 'js/application/projects.js', 'js/application/decisions.js', 'js/application/knowledge.js', 'js/application/mailbox.js', 'js/application/search.js', 'js/application/recovery.js', 'js/application/workspaces.js', 'js/core/calc.js', 'js/core/package-review.js', 'js/core/i18n.js', 'js/data/systems.js', 'js/data/mock.js', 'js/data/archive-review.js', 'js/ui/kit.js', 'js/ui/records.js', 'js/ui/modules.js', 'js/ui/archive-review.js', 'js/ui/package-review.js', 'js/ui/app.js', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('ems-shell-') === 0 && k !== CACHE; })
      .map(function (k) { return caches.delete(k); }));
  }));
});
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(fetch(e.request).then(function (res) {
    if (res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(e.request, copy); }); }
    return res;
  }).catch(function () {
    return caches.match(e.request).then(function (hit) {
      return hit || (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error());
    });
  }));
});
