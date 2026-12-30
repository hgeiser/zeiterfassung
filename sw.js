// Hält alle Dateien der App auf dem Gerät vor, damit sie ohne Internet startet.
// Bei jeder Änderung an der App die Version erhöhen, sonst bekommen Handys die neue Fassung nicht.
const VERSION = "1.0.0";
const PREFIX = "zeiterfassung-";
const CACHE = PREFIX + VERSION;
const FILES = [
  "./",
  "style.css",
  "manifest.webmanifest",
  "js/app.js",
  "js/calc.js",
  "js/csv.js",
  "js/dates.js",
  "js/holidays.js",
  "js/store.js",
  "js/ui.js",
  "icons/icon-180.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // An einem eventuell veralteten Browser-Cache vorbei laden
    await cache.addAll(FILES.map((file) => new Request(file, { cache: "reload" })));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith(PREFIX) && n !== CACHE).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || new URL(request.url).origin !== location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(request.mode === "navigate" ? "./" : request, { ignoreSearch: true });
    return cached ?? fetch(request);
  })());
});
