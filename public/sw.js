const CACHE_PREFIX = "tapmenu-static-";
const CACHE_NAME = "tapmenu-static-v1";
const OFFLINE_URL = "/offline";
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME)
    .then((cache) => cache.addAll([OFFLINE_URL, "/icons/icon.svg", "/icons/icon-192.png", "/icons/icon-512.png"]))
    .then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map((key) => caches.delete(key))
  )).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    // Never cache authenticated pages, API responses, or tenant data.
    event.respondWith(fetch(request).catch(async () => (await caches.match(OFFLINE_URL)) || Response.error()));
    return;
  }
  const isVersionedAsset = url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") || url.pathname === "/favicon.ico";
  if (!isVersionedAsset) return;
  event.respondWith(caches.open(CACHE_NAME).then(async (cache) => {
    const cached = await cache.match(request);
    const network = fetch(request).then((response) => {
      if (response.ok && response.type === "basic") void cache.put(request, response.clone());
      return response;
    }).catch(() => cached || Response.error());
    return cached || network;
  }));
});

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { title: "TapMenu update", body: event.data?.text() || "Open TapMenu to view the latest update." };
  }
  const title = typeof payload.title === "string" ? payload.title : "TapMenu update";
  const options = {
    body: typeof payload.body === "string" ? payload.body : "Open TapMenu to view the latest update.",
    icon: typeof payload.icon === "string" ? payload.icon : "/icons/icon-192.png",
    badge: typeof payload.badge === "string" ? payload.badge : "/icons/icon-192.png",
    tag: typeof payload.tag === "string" ? payload.tag : "tapmenu-update",
    renotify: true,
    requireInteraction: true,
    vibrate: [180, 90, 180],
    data: payload.data && typeof payload.data === "object" ? payload.data : { url: "/" },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const rawTarget = event.notification.data?.url || "/workspace";
  let target;
  try {
    target = new URL(rawTarget, self.location.origin);
    if (target.origin !== self.location.origin) target = new URL("/workspace", self.location.origin);
  } catch {
    target = new URL("/workspace", self.location.origin);
  }
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if (client.url.startsWith(self.location.origin) && "focus" in client) {
        if ("navigate" in client && client.url !== target.href) await client.navigate(target.href);
        return client.focus();
      }
    }
    return self.clients.openWindow(target.href);
  })());
});
