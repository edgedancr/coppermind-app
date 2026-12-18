// Keeps the app itself (never any notes) on the phone, so it opens offline.
// Change VERSION whenever any file of the app changes, or phones keep the old one.
const VERSION = "0.2.6";
const CACHE = "coppermind-app-" + VERSION;
const FILES = ["./", "index.html", "app.css", "app.js", "markdown.js", "review.js", "atlas.js", "github.js", "edit.js", "manifest.webmanifest",
  "vendor/marked.js", "vendor/purify.js", "vendor/cm.js", "vendor/cm.css", "vendor/almendra-sc.woff2", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.startsWith("coppermind-app-") && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== self.location.origin) return; // GitHub requests go straight through
  e.respondWith(caches.open(CACHE).then((c) => c.match(e.request, { ignoreSearch: true })).then((r) => r || fetch(e.request)));
});
