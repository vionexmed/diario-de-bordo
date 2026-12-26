/* ============ service worker: app shell offline ============ */
var CACHE = "diario-de-bordo-v11";

var SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'src/css/base.css',
  'src/css/components.css',
  'src/css/scene.css',
  'src/css/celular.css',
  'src/js/utils.js',
  'src/js/store.js',
  'src/js/anim.js',
  'src/js/sea.js',
  'src/js/chart.js',
  'src/js/swipe.js',
  'src/js/fotos.js',
  'src/js/banco.js',
  'src/js/pdf.js',
  'src/js/relatorio.js',
  'src/js/backup.js',
  'src/js/comprovante.js',
  'src/js/shell.js',
  'src/js/telas.js',
  'src/js/ui.js',
  'src/js/app.js',
  'assets/fonts/playfair-display-latin-var.woff2',
  'assets/favicon-48.png?v=2',
  'assets/favicon.svg?v=2',
  'assets/icon-192.png?v=2',
  'assets/icon-512.png?v=2',
  'assets/apple-touch-icon.png?v=2'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      // addAll falha inteiro se um item faltar; adiciona um a um para ser tolerante.
      return Promise.all(SHELL.map(function (url) {
        return cache.add(new Request(url, { cache: 'reload' })).catch(function () { /* segue o baile */ });
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        return k === CACHE ? null : caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;

  // Navegação: rede primeiro, cai para o shell salvo quando offline.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then(function (res) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put('index.html', copy); });
        return res;
      }).catch(function () {
        return caches.match('index.html').then(function (hit) {
          return hit || caches.match('./');
        });
      })
    );
    return;
  }

  // Assets: cache primeiro, revalidando em segundo plano.
  event.respondWith(
    caches.match(req).then(function (hit) {
      var network = fetch(req).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
        }
        return res;
      }).catch(function () { return hit; });
      return hit || network;
    })
  );
});
