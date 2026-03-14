// ===========================================
// Service Worker — Оффлайн режим для OTK
// ===========================================

const CACHE_NAME = 'otk-v1.1';
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/css/main.css',
  '/css/components.css',
  '/css/forms.css',
  '/css/print.css',
  '/js/app.js',
  '/js/router.js',
  '/js/store.js',
  '/js/auth.js',
  '/js/sync.js',
  '/js/utils.js',
  '/js/seed.js',
  '/js/components/header.js',
  '/js/components/sidebar.js',
  '/js/components/modal.js',
  '/js/components/toast.js',
  '/js/components/notifications.js',
  '/js/utils/chart.js',
  '/js/utils/qr.js',
  '/js/views/login.js',
  '/js/views/dashboard.js',
  '/js/views/template-list.js',
  '/js/views/template-editor.js',
  '/js/views/order-list.js',
  '/js/views/order-form.js',
  '/js/views/order-detail.js',
  '/js/views/inspection-start.js',
  '/js/views/inspection-form.js',
  '/js/views/inspection-result.js',
  '/js/views/inspection-history.js',
  '/js/views/report.js',
  '/js/views/analytics.js',
  '/js/views/audit-log.js',
  '/js/views/users.js'
];

// Install — cache static assets
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      return cache.addAll(STATIC_ASSETS).catch(err => {
        console.warn('[SW] Some assets failed to cache:', err);
      });
    })
  );
  self.skipWaiting();
});

// Activate — clean old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Fetch — network-first for API, cache-first for static
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // API calls — network first, don't cache
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(
      fetch(event.request).catch(() => {
        return new Response(JSON.stringify({ offline: true, error: 'Нет подключения к серверу' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' }
        });
      })
    );
    return;
  }

  // Google Fonts — cache first
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(
      caches.match(event.request).then(cached => {
        return cached || fetch(event.request).then(response => {
          const clone = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone));
          return response;
        }).catch(() => new Response(''));
      })
    );
    return;
  }

  // Static assets — cache first, fallback to network
  event.respondWith(
    caches.match(event.request).then(cached => {
      const fetchPromise = fetch(event.request).then(response => {
        if (response.ok) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone));
        }
        return response;
      }).catch(() => cached);

      return cached || fetchPromise;
    })
  );
});
