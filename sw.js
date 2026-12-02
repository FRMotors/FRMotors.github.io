const CACHE_NAME = "frmotors-github-v4-5-17-os";
const APP_SHELL = [
  "./",
  "./index.html",
  "./orcamentos.html",
  "./ordem-de-servico.html",
  "./os-modelo-v4.png",
  "./os-diagrama-v4.png",
  "./dashboard.html",
  "./dashboard-data-v4481.js?build=20261016b",
  "./manifest.webmanifest",
  "./fr-icon.svg",
  "./pwa-install.js"
];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(event.request)
      .then(response => {
        const copy = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy));
        return response;
      })
      .catch(() => caches.match(event.request).then(hit => hit || caches.match("./index.html")))
  );
});
