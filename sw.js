const nameCache = "arquiver-3";
self.oninstall = (e) =>
  e.waitUntil(
    caches
      .open(nameCache)
      .then((c) =>
        c.addAll([
          "./",
          "./app.js?v=3",
          "./icons.js",
          "./firebase.js?v=3",
          "./style.css",
          "./icon.svg",
          "./192.png",
          "./512.png",
          "./manifest.webmanifest",
          "./font.woff2",
        ]),
      ),
  );
self.onactivate = (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("arquiver-") && k !== nameCache)
            .map((k) => caches.delete(k)),
        ),
      ),
  );
self.onfetch = (e) => {
  if (
    e.request.method === "GET" &&
    e.request.url.startsWith(self.registration.scope)
  )
    e.respondWith(
      fetch(e.request).catch(() =>
        caches.open(nameCache).then((c) => c.match(e.request)),
      ),
    );
};
self.onnotificationclick = (e) => {
  e.notification.close();
  e.waitUntil(clients.openWindow(self.registration.scope));
};
