// VSB service worker: phone notifications only. It deliberately has no fetch
// handler, so it never caches or serves the app: a new release shows at once.

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

const openWindows = () => self.clients.matchAll({ type: 'window', includeUncontrolled: true });

// Payload: see supabase/functions/push-notify.
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { /* still show something: browsers require it */ }
  event.waitUntil((async () => {
    await self.registration.showNotification(data.title || 'VSB', {
      body: data.body || 'You have a new notification.',
      tag: data.tag,
      image: data.image, // receipt photo, hosts only; iPhones don't show it
      icon: '/assets/vsb/brand/vsb-icon-192.png',
      data: { url: data.url || '/bookings' },
    });
    for (const w of await openWindows()) w.postMessage('notification'); // refresh the bell
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  // Only ever open our own pages.
  const target = new URL(event.notification.data?.url || '/bookings', self.location.origin);
  const url = target.origin === self.location.origin ? target.href : self.location.origin;
  event.waitUntil((async () => {
    const [win] = await openWindows();
    if (win) {
      try {
        const focused = await win.focus();
        await (focused || win).navigate(url);
        return;
      } catch { /* not ours to move: open a new one */ }
    }
    await self.clients.openWindow(url);
  })());
});
