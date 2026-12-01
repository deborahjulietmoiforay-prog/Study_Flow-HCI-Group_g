// StudyFlow Progressive Web App Service Worker (Offline Static Caching)

const CACHE_NAME = "studyflow-static-v3";
const STATIC_ASSETS = [
  "/",
  "/index.html",
  "/manifest.json",
  "/icons/icon.svg",
  "/css/tokens.css",
  "/css/layout.css",
  "/css/components.css",
  "/js/app.js",
  "/js/api.js",
  "/js/state.js",
  "/js/a11y.js",
  "/js/appearance.js",
  "/js/ui.js",
  "/js/auth.js",
  "/js/dashboard.js",
  "/js/modules.js",
  "/js/planner.js",
  "/js/tasks.js",
  "/js/focus.js",
  "/js/revision.js",
  "/js/studybot.js",
  "/js/analytics.js",
  "/js/notifications.js",
  "/js/feedback.js",
  "/js/settings.js",
  "/js/help.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.pathname.startsWith("/api/")) return;
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const networkFetch = fetch(event.request).then((res) => {
        if (res && res.status === 200 && res.type === "basic") {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return res;
      }).catch(() => cached);
      return cached || networkFetch;
    })
  );
});
