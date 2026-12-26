// Service Worker: Seite offline verfügbar, Wetterdaten zuerst aus dem Netz.
const SHELL = "nice2bike-shell-v2", DATA = "nice2bike-data-v2";
const FILES = ["./", "manifest.webmanifest", "icons/favicon.svg", "icons/icon-192.png", "icons/apple-touch-icon-180x180.png"];
// Wetter, Ensemble, Luftqualität und Warnungen: bei fehlendem Netz die letzte Antwort zeigen
const DATA_HOSTS = ["api.open-meteo.com", "air-quality-api.open-meteo.com", "ensemble-api.open-meteo.com", "api.brightsky.dev"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== SHELL && k !== DATA).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Netz zuerst, bei Erfolg Kopie speichern, ohne Netz die gespeicherte Kopie.
// stamp: Wetterdaten bekommen den Zeitpunkt des Speicherns mit (x-n2b-at), damit die App offline „Stand …“ richtig zeigt.
async function networkFirst(req, cacheName, key, stamp) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(req);
    if (res.ok) {
      if (stamp) {
        const h = new Headers(res.headers);
        h.set("x-n2b-at", String(Date.now()));
        h.set("access-control-expose-headers", "x-n2b-at");
        cache.put(key || req, new Response(await res.clone().blob(), { status: res.status, headers: h }));
      } else cache.put(key || req, res.clone());
    }
    return res;
  } catch (err) {
    const hit = await cache.match(key || req, { ignoreSearch: !!key });
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // Nur die App selbst ist die Offline-Seite; andere Seiten im Bereich (Icons, README) dürfen sie nicht überschreiben
  const app = url.origin === location.origin && (url.pathname === new URL("./", self.registration.scope).pathname || url.pathname.endsWith("/index.html"));
  if (DATA_HOSTS.includes(url.hostname)) {
    e.respondWith(networkFirst(req, DATA, null, true));
  } else if (req.mode === "navigate" && app) {
    e.respondWith(networkFirst(req, SHELL, "./"));
  } else if (url.origin === location.origin || url.hostname.endsWith("gstatic.com") || url.hostname.endsWith("googleapis.com")) {
    e.respondWith(networkFirst(req, SHELL));
  }
});
