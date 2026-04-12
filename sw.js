// sw.js - Service Worker для PWA
const CACHE_NAME = 'mini-todo-v1.4.4';

const urlsToCache = [
  '/',
  '/index.html',
  '/style.css',
  '/manifest.json',
  '/icons/icon-192.png',
  '/icons/web-app-manifest-512x512.png',
  '/js/bg.js?v=1.4.2',
  '/js/syncQueue.js?v=1.4.2',
  '/js/state.js?v=1.4.2',
  '/js/api.js?v=1.4.2',
  '/js/auth.js?v=1.4.2',
  '/js/theme.js?v=1.4.2',
  '/js/filters.js?v=1.4.2',
  '/js/modal.js?v=1.4.2',
  '/js/accounts.js?v=1.4.2',
  '/js/data.js?v=1.4.2',
  '/js/lists.js?v=1.4.2',
  '/js/tasks.js?v=1.4.2',
  '/js/render.js?v=1.4.2',
  '/js/taskElement.js?v=1.4.2',
  '/js/bulk.js?v=1.4.2',
  '/js/voice.js?v=1.4.2',
  '/js/calendar.js?v=1.4.4',
  '/js/calendarEventModal.js?v=1.4.4',
  '/js/main.js?v=1.4.4',
  'https://cdn.jsdelivr.net/npm/tsparticles@2.12.0/tsparticles.bundle.min.js'
  
];

// Установка
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(urlsToCache))
  );
});

// Активация — удаляем старые кэши
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(cacheNames =>
      Promise.all(
        cacheNames
          .filter(name => name !== CACHE_NAME)
          .map(name => caches.delete(name))
      )
    )
  );
});

// Перехват запросов
self.addEventListener('fetch', event => {
  const url = event.request.url;
  if (url.startsWith('chrome-extension://')) return;

  // API всегда из сети: не смешиваем с Cache Storage (иначе POST / ошибки fetch дают «Uncaught (in promise) Failed to fetch»)
  if (url.includes('/api.php')) {
    event.respondWith(
      fetch(event.request).catch((err) => {
        console.error('[SW] api.php fetch failed:', event.request.method, url, err);
        return Response.error();
      })
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) return cachedResponse;

      return fetch(event.request)
        .then((networkResponse) => {
          if (!networkResponse || networkResponse.status !== 200 || networkResponse.type !== 'basic') {
            return networkResponse;
          }

          if (event.request.method === 'GET' && !url.includes('/api.php')) {
            const responseToCache = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, responseToCache);
            });
          }

          return networkResponse;
        })
        .catch((err) => {
          console.error('[SW] fetch failed:', url, err);
          return Response.error();
        });
    })
  );
});