const CACHE_NAME = "myqr24-tag-app-shell-v4";
const APP_SHELL = [
  "/",
  "/manifest.webmanifest",
  "/qr-icon-192.png",
  "/qr-icon-512.png",
];
// Das Manifest ist bewusst NICHT cache-first: Es entscheidet ueber die
// Installierbarkeit und muss nach einem Deploy sofort die neue Fassung liefern.
// `public/_headers` setzt dafuer zusaetzlich `Cache-Control: no-cache`.
const STATIC_ASSETS = new Set(["/qr-icon-192.png", "/qr-icon-512.png"]);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      // Einzeln cachen statt `cache.addAll`: das ist alles-oder-nichts und laesst
      // die komplette Installation des Service Workers scheitern, sobald eine
      // Datei nicht innerhalb des Timeouts antwortet. Eine PWA ohne aktiven
      // Service Worker gilt in Chrome als nicht installierbar.
      .then((cache) =>
        Promise.all(APP_SHELL.map((path) => cache.add(path).catch(() => undefined))),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("myqr24-tag-app-shell-") && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);

  if (request.method !== "GET" || url.origin !== self.location.origin) {
    return;
  }

  // Dynamic API responses and any future private content must never be cached.
  if (url.pathname.startsWith("/api/")) {
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then(async (response) => {
          if (response.ok && response.type === "basic") {
            const cache = await caches.open(CACHE_NAME);
            await cache.put("/", response.clone());
          }
          return response;
        })
        .catch(async () => {
          const appShell = await caches.match("/");
          return appShell ?? Response.error();
        }),
    );
    return;
  }

  if (url.pathname.startsWith("/assets/") || STATIC_ASSETS.has(url.pathname)) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) {
          return cached;
        }

        const response = await fetch(request);
        if (response.ok && response.type === "basic") {
          await cache.put(request, response.clone());
        }
        return response;
      }),
    );
  }
});
