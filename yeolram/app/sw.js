/* 열람회장 웹 오프라인 캐시 — 한 번 열어 두면 인터넷 없이도 대부분 동작 */
var CACHE = 'yeolram-web-v1.1';
var CORE = [
  './', './index.html', './style.css', './app.js', './parsers.js', './drive.js',
  './manifest.webmanifest', './icon-192.png', './icon-512.png',
  './apple-touch-icon.png', './favicon-64.png',
  './paper_b.png', './paper_dark.png',
  './lib/jszip.min.js', './lib/pdf.min.js', './lib/pdf.worker.min.js',
  './lib/pdf-lib.min.js'
];
self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) { return c.addAll(CORE); })
      .then(function () { return self.skipWaiting(); })
  );
});
self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; })
        .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});
self.addEventListener('fetch', function (e) {
  var url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  /* 한글 엔진(rhwp)은 처음 쓸 때 받아 캐시에 넣는다 (용량이 커서) */
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(function (hit) {
      var fetchJob = fetch(e.request).then(function (resp) {
        if (resp && resp.ok) {
          var copy = resp.clone();
          caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
        }
        return resp;
      }).catch(function () { return hit; });
      return hit || fetchJob;
    })
  );
});
