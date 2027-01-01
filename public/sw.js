// BlazeZoneX install-only service worker.
//
// It exists so browsers can offer "Install app" / "Add to Home Screen". It
// deliberately does NOT cache anything: pages are personalised and contain
// joined-only Room IDs and passwords, and API data must always be live. Every
// GET goes straight to the network.
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (event) { event.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', function (event) {
  if (event.request.method !== 'GET') return;
  event.respondWith(fetch(event.request));
});
