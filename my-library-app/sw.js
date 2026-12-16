/* 나의 서고 (공용) — 서비스 워커
   네트워크 우선: 인터넷이 되면 항상 새 파일을 받아 최신화를 막지 않는다.
   인터넷이 없을 때만 캐시에서 꺼내 화면을 연다. */
var CACHE = 'my-library-app-v1';
var CORE = [
  './',
  './index.html',
  './guide.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      return Promise.all(CORE.map(function (u) {
        return c.add(new Request(u, { cache: 'no-store' })).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      /* 같은 도메인의 다른 앱(개인용 my-library 등)의 캐시는 건드리지 않는다 */
      return Promise.all(keys.filter(function (k) {
        return k.indexOf('my-library-app-') === 0 && k !== CACHE;
      }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;  // 시트·도서 API 등 바깥 요청은 그대로 통과

  e.respondWith(
    fetch(req).then(function (res) {
      if (res && res.ok) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); }).catch(function () {});
      }
      return res;
    }).catch(function () {
      return caches.match(req, { ignoreSearch: true }).then(function (hit) {
        if (hit) return hit;
        if (req.mode === 'navigate') {
          if (/\/guide\.html$/.test(url.pathname)) return caches.match('./guide.html');
          return caches.match('./index.html');
        }
        return Response.error();
      });
    })
  );
});
