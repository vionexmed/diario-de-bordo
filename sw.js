/* ============ service worker: app shell offline ============ */
/* Troque o número a CADA publicação: o app abre sempre pela cópia guardada, e é
   a mudança deste arquivo que avisa os celulares de que há versão nova. */
var CACHE = "diario-de-bordo-v16";

var SHELL = [
  './',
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
      // tudo ou nada: se a rede cair no meio, a versão antiga continua inteira
      return cache.addAll(SHELL.map(function (url) { return new Request(url, { cache: 'reload' }); }));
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

/* Cópia guardada primeiro, página e arquivos juntos: abre na hora mesmo com sinal
   ruim e nunca mistura a página de uma versão com o estilo de outra. */
self.addEventListener('fetch', function (event) {
  var req = event.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;

  var raiz = new URL('./', location.href).pathname;
  var pagina = req.mode === 'navigate' && (url.pathname === raiz || url.pathname === raiz + 'index.html');
  event.respondWith(
    caches.open(CACHE).then(function (c) { return c.match(pagina ? './' : req); })
      .then(function (hit) { return hit || fetch(req); })
  );
});
