/* Postpartum Fathers offline helper.
   Pages: always fetched fresh when there is a connection, so crisis numbers are never
   served from an old copy while online. The saved copy is used only with no signal.
   Nothing is sent anywhere; saved pages stay on the device. */
var VERSION = 'v1';
var PAGES = 'pf-pages';
var ASSETS = 'pf-assets-' + VERSION;
var META = 'pf-meta';
var CORE = ['/', '/es/', '/crisis.html', '/es/crisis.html', '/guides.html', '/es/guides.html'];
var WAIT_MS = 5000;

function fresh(url) { return fetch(url, { cache: 'no-cache', credentials: 'same-origin' }); }

function savePage(url) {
  return fresh(url).then(function (res) {
    if (!res || !res.ok || res.redirected) return null;
    var copy = res.clone();
    return caches.open(PAGES).then(function (c) { return c.put(url, copy); }).then(function () { return res; });
  });
}

function assetUrls(html) {
  var out = [], m, re = /(?:href|src)="(\/[^"#]+\.(?:css|js|woff2|svg|png|ico)(?:\?[^"#]*)?)"/g;
  while ((m = re.exec(html))) if (out.indexOf(m[1]) < 0 && m[1].indexOf('/video/') !== 0) out.push(m[1]);
  return out;
}

self.addEventListener('install', function (e) {
  e.waitUntil(
    Promise.all(CORE.map(function (u) { return savePage(u).catch(function () { return null; }); })).then(function (all) {
      var texts = all.filter(Boolean).map(function (r) { return r.text(); });
      return Promise.all(texts).then(function (pages) {
        var urls = [];
        pages.forEach(function (h) { assetUrls(h).forEach(function (u) { if (urls.indexOf(u) < 0) urls.push(u); }); });
        return caches.open(ASSETS).then(function (c) {
          return Promise.all(urls.map(function (u) { return c.add(u).catch(function () {}); }));
        });
      });
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        if (k.indexOf('pf-assets-') === 0 && k !== ASSETS) return caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

function offlinePage(path) {
  var es = path.indexOf('/es/') === 0;
  var body = es
    ? '<h1>Sin conexión</h1><p>Esta página todavía no está guardada en tu teléfono. Las llamadas y los textos sí funcionan sin internet:</p>' +
      '<p><a href="tel:988">Llama al 988</a> (oprime 2 para español) o manda un texto con la palabra AYUDA al 988.</p>' +
      '<p><a href="tel:18338526262">1-833-852-6262</a>, línea de salud mental materna, 24/7, en español, también para papás.</p>' +
      '<p>Emergencias: <a href="tel:911">911</a>.</p><p><a href="/es/crisis.html">Ayuda ahora</a> &middot; <a href="/es/guides.html">Guías</a> &middot; <a href="/es/">Inicio</a></p>'
    : '<h1>You’re offline</h1><p>This page isn’t saved on your phone yet. Calls and texts still work without internet:</p>' +
      '<p><a href="tel:988">Call or text 988</a>.</p>' +
      '<p><a href="tel:18338526262">1-833-852-6262</a>, the Maternal Mental Health Hotline, 24/7, call or text. Dads too.</p>' +
      '<p>Emergency: <a href="tel:911">911</a>.</p><p><a href="/crisis.html">Get help now</a> &middot; <a href="/guides.html">Guides</a> &middot; <a href="/">Home</a></p>';
  var html = '<!doctype html><html lang="' + (es ? 'es' : 'en') + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>Postpartum Fathers</title><style>body{font:500 18px/1.6 system-ui,sans-serif;margin:0;padding:28px 20px;max-width:640px;color:#0a1016;background:#f7f9fb}' +
    'h1{font-size:1.6rem;margin:0 0 12px}a{color:#2b5876;font-weight:700;display:inline-block;padding:8px 0}' +
    '@media(prefers-color-scheme:dark){body{background:#0f161c;color:#f3f5f7}a{color:#9cc8e6}}</style></head><body>' + body + '</body></html>';
  return new Response(html, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

function page(req) {
  var url = new URL(req.url);
  var key = url.origin + url.pathname;
  var cached = caches.open(PAGES).then(function (c) { return c.match(key, { ignoreSearch: true }); });
  var net = fresh(req.url).then(function (res) {
    if (res && res.ok && !res.redirected) {
      var copy = res.clone();
      caches.open(PAGES).then(function (c) { c.put(key, copy); });
    }
    return res;
  });
  var slow = new Promise(function (resolve) { setTimeout(resolve, WAIT_MS, null); });
  // Fresh copy first. If the network fails, or takes over five seconds and a saved copy exists, show the saved copy.
  return Promise.race([net.catch(function () { return null; }), slow]).then(function (res) {
    if (res) return res;
    return cached.then(function (hit) {
      if (hit) return hit;
      return net.catch(function () { return offlinePage(url.pathname); });
    });
  });
}

function asset(req) {
  return caches.open(ASSETS).then(function (c) {
    return c.match(req).then(function (hit) {
      var net = fetch(req).then(function (res) {
        if (res && res.ok) c.put(req, res.clone());
        return res;
      });
      if (hit) { net.catch(function () {}); return hit; }
      return net;
    });
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf('/video/') === 0 || req.headers.has('range')) return;
  if (url.pathname === '/sw.js') return;
  var isPage = req.mode === 'navigate' || (req.headers.get('accept') || '').indexOf('text/html') >= 0;
  if (isPage) { e.respondWith(page(req)); return; }
  if (/\.(?:css|js|woff2|svg|png|ico|webmanifest)$/.test(url.pathname)) e.respondWith(asset(req));
});

/* When the site is opened from the home screen, save every page once a day so the guides read with no signal. */
function saveAll() {
  return caches.open(META).then(function (meta) {
    return meta.match('/saved-at').then(function (r) { return r ? r.text() : '0'; }).then(function (t) {
      if (Date.now() - Number(t) < 20 * 60 * 60 * 1000) return;
      return fresh('/sitemap.xml').then(function (r) { return r.ok ? r.text() : ''; }).then(function (xml) {
        var urls = [], m, re = /<loc>([^<]+)<\/loc>/g;
        while ((m = re.exec(xml))) {
          var u = new URL(m[1]);
          if (u.hostname === 'postpartumfathers.org' || u.origin === self.location.origin) urls.push(u.pathname);
        }
        if (!urls.length) return;
        var i = 0, okCount = 0;
        function next() {
          if (i >= urls.length) return Promise.resolve();
          var u = urls[i++];
          return savePage(u).then(function (r) { if (r) okCount++; }, function () {}).then(next);
        }
        return Promise.all([next(), next(), next(), next()]).then(function () {
          if (okCount > urls.length * 0.9) return meta.put('/saved-at', new Response(String(Date.now())));
        });
      });
    });
  }).catch(function () {});
}

self.addEventListener('message', function (e) {
  if (e.data === 'save-all') e.waitUntil(saveAll());
});
