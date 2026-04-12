// sw.js - Service Worker для PWA
const CACHE_NAME = 'mini-todo-v1.4.2';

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
  '/js/main.js?v=1.4.2',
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
// Перехват запросов
self.addEventListener('fetch', event => {
  if (event.request.url.startsWith('chrome-extension://')) return;

  event.respondWith(
    caches.match(event.request).then(cachedResponse => {
      // Если есть в кэше — отдаём сразу
      if (cachedResponse) return cachedResponse;

      // Если нет — идём в сеть
      return fetch(event.request).then(networkResponse => {
        // Проверяем, что ответ валидный
        if (!networkResponse || networkResponse.status !== 200 || networkResponse.type !== 'basic') {
          return networkResponse;
        }

        // Кэшируем только GET, не трогаем API
        if (event.request.method === 'GET' && !event.request.url.includes('/api.php')) {
          // Клонируем ответ ДО того, как отдадим его браузеру
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then(cache => {
            cache.put(event.request, responseToCache);
          });
        }

        return networkResponse;
      });
    })
  );
});