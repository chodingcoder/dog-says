/* dog-says — keeps a copy of the app's own files so it opens with no internet.
 *
 * This worker only downloads this app's files from the address the app was opened at.
 * It never sees a photo: photos are read inside the page and are never part of a request. */
'use strict';

var VERSION = '0.1.0';
var SHELL = 'dog-says-shell-' + VERSION;
/* The big files (vision model + runtime) are saved by js/worker.js under 'dog-says-model-<n>'.
 * They are answered from that copy here and never downloaded a second time. */
var MODEL_PREFIX = 'dog-says-model-';
var FILES = [
  './',
  'index.html',
  'css/style.css',
  'manifest.webmanifest',
  'icons/sprite.svg',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'js/app.js',
  'js/describe.js',
  'js/engine.js',
  'js/i18n.js',
  'js/perceive.js',
  'js/preprocess.js',
  'js/signals.js',
  'js/worker.js',
  'js/data/knowledge.js',
  'js/data/text.ko.js',
  'js/data/text.en.js',
  'js/model/heads.js',
  'vendor/ort/ort.wasm.bundle.min.mjs',
  'samples/yawn.jpg',
  'samples/ball.jpg',
  'samples/belly-up.jpg'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(SHELL)
      .then(function (cache) { return cache.addAll(FILES); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(keys
          .filter(function (key) { return key.indexOf('dog-says-shell-') === 0 && key !== SHELL; })
          .map(function (key) { return caches.delete(key); }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

function isBig(pathname) {
  return /\/model\/[^/]+\.onnx\.part\d+$/.test(pathname) || /\/vendor\/ort\/[^/]+\.wasm$/.test(pathname);
}

self.addEventListener('fetch', function (event) {
  var request = event.request, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  var key = url.origin + url.pathname;                      /* ?lang=en and friends share one copy */

  if (isBig(url.pathname)) {
    /* saved copy if there is one; otherwise let the page's worker download and save it */
    event.respondWith(
      caches.keys().then(function (keys) {
        var names = keys.filter(function (k) { return k.indexOf(MODEL_PREFIX) === 0; });
        return names.reduce(function (found, name) {
          return found.then(function (hit) {
            return hit || caches.open(name).then(function (cache) { return cache.match(key); });
          });
        }, Promise.resolve(undefined));
      }).then(function (saved) { return saved || fetch(request); })
    );
    return;
  }

  /* everything else: answer from the saved copy at once, and refresh that copy in the background */
  event.respondWith(
    caches.open(SHELL).then(function (cache) {
      return cache.match(key).then(function (saved) {
        var fresh = fetch(request).then(function (response) {
          if (response && response.ok) cache.put(key, response.clone());
          return response;
        }).catch(function () { return saved; });
        return saved || fresh;
      });
    })
  );
});
