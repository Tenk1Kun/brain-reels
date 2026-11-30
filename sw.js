// Brain Reels service worker: keeps a copy of the app on the device, so it opens instantly
// and the setup and quiz screens work without a connection. Videos always need the internet.
// Only this app's own files are cached; YouTube and Google requests go straight to the network.

const CACHE = "brain-reels-v1";
const APP_SHELL = ["./", "./index.html", "./icon.svg", "./manifest.webmanifest"];

/** Built files kept: a build has about 7, so this is the last few builds' worth. */
const BUILT_FILES_KEPT = 24;

/**
 * Every deploy's files have new names, so old builds' files would pile up on the device. The cache
 * lists its files oldest first, and one fetched again moves to the end.
 */
async function dropOldBuilds(cache) {
  const built = (await cache.keys()).filter((request) => new URL(request.url).pathname.includes("/assets/"));
  await Promise.all(built.slice(0, Math.max(0, built.length - BUILT_FILES_KEPT)).map((request) => cache.delete(request)));
}

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  // Remove caches from older versions of this file.
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) {
    return;
  }
  if (request.mode === "navigate") {
    // Pages: the newest version when online, the saved one when offline.
    event.respondWith(
      fetch(request)
        .then((response) => {
          // Not an error page (GitHub having trouble): offline would then show that instead of the app.
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put("./index.html", copy));
          }
          return response;
        })
        .catch(() => caches.match("./index.html")),
    );
    return;
  }
  // Scripts, styles, and pictures: the saved copy at once, refreshed in the background.
  event.respondWith(
    caches.match(request).then((saved) => {
      const fresh = fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy).then(() => dropOldBuilds(cache)));
          }
          return response;
        })
        .catch(() => saved);
      return saved ?? fresh;
    }),
  );
});
