const CACHE_NAME = "frmotors-github-v4-5-18-os-integrada";
const APP_SHELL = [
  "./", "./index.html", "./orcamentos.html", "./ordem-de-servico.html",
  "./ordem-de-servico-db.js?v=1", "./os-modelo-v4.png", "./os-diagrama-v4.png",
  "./dashboard.html", "./dashboard-data-v4481.js?build=20261016b",
  "./manifest.webmanifest", "./fr-icon.svg", "./pwa-install.js"
];
self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(APP_SHELL.map(path => new Request(path, {cache:"reload"})));
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith("frmotors-github-") && k !== CACHE_NAME).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  const navigation = event.request.mode === "navigate";
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      const response = await fetch(event.request, navigation ? {cache:"no-store"} : {cache:"no-cache"});
      if (response.ok) {
        try { await cache.put(event.request, response.clone()); } catch (_) {}
      }
      return response;
    } catch (_) {
      const hit = await cache.match(event.request);
      if (hit) return hit;
      return new Response(navigation ? "Sem conexão. Reconecte-se para abrir esta página." : "", {status:503,headers:{"Content-Type":"text/plain; charset=utf-8"}});
    }
  })());
});
