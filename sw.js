/* Offline copy of the app shell. Online, the newest file wins, so an update
   needs no version bump; offline (or on a stalled network) the copy answers.
   Imported content and mp3s live in IndexedDB and are not touched here. */
var CACHE = "quest-shell";
var FILES = ["./", "index.html", "style.css", "store.js", "rules.js", "app.js", "data/test.js",
  "manifest.webmanifest", "icon-192.png", "icon-512.png"];

self.addEventListener("install", function (event) {
  event.waitUntil(caches.open(CACHE).then(function (cache) {
    return cache.addAll(FILES.map(function (f) { return new Request(f, { cache: "reload" }); }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (event) {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== location.origin) return;
  event.respondWith(caches.open(CACHE).then(function (cache) {
    var stalled = new AbortController();
    var timer = setTimeout(function () { stalled.abort(); }, 3000);
    return fetch(request.url, { cache: "no-cache", signal: stalled.signal }).then(function (response) {
      clearTimeout(timer);
      if (!response.ok) throw new Error(response.status);
      cache.put(request.url, response.clone());
      return response;
    }).catch(function () {
      clearTimeout(timer);
      return cache.match(request.url, { ignoreSearch: true }).then(function (hit) {
        return hit || (request.mode === "navigate" ? cache.match("index.html") : Response.error());
      });
    });
  }));
});
