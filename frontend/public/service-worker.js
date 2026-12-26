// Static version - bump manually on deploys that need a fresh SW.
// Using Date.now() here caused an infinite reload loop because every fetch
// of this file produced different bytes, which made the browser treat the
// SW as "updated" on every navigation. Combined with skipWaiting() +
// clients.claim() below, that triggered a controllerchange -> page reload
// cycle on every load.
const CACHE_VERSION = 'knektpay-v7';
const CACHE_NAME = 'knektpay-v7';

// Install event - cache resources
self.addEventListener('install', (event) => {
  console.log('🔄 Service Worker installing...');
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => {
        console.log('✅ Opened cache:', CACHE_NAME);
        // Don't cache HTML/JS/CSS aggressively - use network-first
        return cache.addAll(['/manifest.json']);
      })
      .catch((error) => {
        console.error('❌ Cache installation failed:', error);
      })
  );
  // Force activation immediately
  self.skipWaiting();
});

// Activate event - clean up old caches
self.addEventListener('activate', (event) => {
  console.log('🔄 Service Worker activating...');
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          // Delete all old caches
          if (cacheName !== CACHE_NAME) {
            console.log('🗑️ Deleting old cache:', cacheName);
            return caches.delete(cacheName);
          }
        })
      );
    }).then(() => {
      // Take control of all pages immediately
      return self.clients.claim();
    })
  );
  // Force immediate control
  self.clients.claim();
});

// Fetch event - network-first strategy for HTML/JS/CSS, cache for static assets
self.addEventListener('fetch', (event) => {
  // Skip cross-origin requests
  if (!event.request.url.startsWith(self.location.origin)) {
    return;
  }

  const url = new URL(event.request.url);
  const isHTML = event.request.headers.get('accept')?.includes('text/html');
  const isJS = url.pathname.endsWith('.js') || url.pathname.includes('/assets/');
  const isCSS = url.pathname.endsWith('.css');
  const isStatic = url.pathname.match(/\.(jpg|jpeg|png|gif|svg|ico|woff|woff2|ttf|eot)$/);

  // For HTML, JS, CSS - use network-first (always get fresh version)
  if (isHTML || isJS || isCSS) {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          // If network succeeds, return fresh response
          // (a redirect has to go back to the browser, which follows it)
          if (response && (response.status === 200 || response.type === 'opaqueredirect')) {
            // Don't cache HTML/JS/CSS - always fetch fresh
            return response;
          }
          // Fallback to cache only if network fails
          return caches.match(event.request);
        })
        .catch(() => {
          // Network failed, try cache
          return caches.match(event.request).then((cachedResponse) => {
            if (cachedResponse) {
              return cachedResponse;
            }
            // Last resort: offline page
            if (isHTML) {
              return caches.match('/offline.html');
            }
          });
        })
    );
    return;
  }

  // For static assets - cache-first strategy
  if (isStatic) {
    event.respondWith(
      caches.match(event.request)
        .then((cachedResponse) => {
          if (cachedResponse) {
            return cachedResponse;
          }
          return fetch(event.request).then((response) => {
            // Never cache the SPA fallback page (served for missing files) as a static asset
            const isHtmlFallback = (response.headers.get('content-type') || '').includes('text/html');
            if (response && response.status === 200 && !isHtmlFallback) {
              const responseToCache = response.clone();
              caches.open(CACHE_NAME).then((cache) => {
                cache.put(event.request, responseToCache);
              });
            }
            return response;
          });
        })
    );
    return;
  }

  // For API calls - network only, no caching
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(fetch(event.request));
    return;
  }

  // Default: network-first
  event.respondWith(
    fetch(event.request)
      .then((response) => response)
      .catch(() => caches.match(event.request))
  );
});

// Background sync for offline requests
self.addEventListener('sync', (event) => {
  if (event.tag === 'sync-requests') {
    event.waitUntil(syncRequests());
  }
});

async function syncRequests() {
  // Implement background sync logic here
  console.log('Syncing requests...');
}

// Push notifications (admin app): new chat messages and payments
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data && event.data.text() }; }
  const url = data.url || '/admin';

  event.waitUntil((async () => {
    // Skip the alert when the admin is already looking at the admin on this device
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const watching = windows.some((c) => c.focused && c.visibilityState === 'visible' && new URL(c.url).pathname.startsWith('/admin'));
    if (watching && data.tag !== 'test') return;

    await self.registration.showNotification(data.title || 'Knektpay admin', {
      body: data.body || '',
      icon: '/icons/icon-192x192.png',
      badge: '/icons/icon-96x96.png',
      tag: data.tag || undefined,
      renotify: Boolean(data.tag),
      vibrate: [120, 60, 120],
      data: { url }
    });
  })());
});

// Tapping a notification opens the admin at the right place, reusing an open admin window
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || '/admin', self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const admin = windows.find((c) => new URL(c.url).pathname.startsWith('/admin'));
    if (admin) {
      await admin.focus();
      if ('navigate' in admin) return admin.navigate(target);
      return undefined;
    }
    return self.clients.openWindow(target);
  })());
});

// Handle skip waiting message
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});


