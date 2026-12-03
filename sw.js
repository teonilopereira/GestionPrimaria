// Permite usar la libreta sin internet una vez instalada.
// Estrategia: primero intenta la red (así siempre llegan las actualizaciones)
// y, si no hay conexión, usa la copia guardada.
const CACHE = 'libreta-maestra-v1';
const ARCHIVOS = [
  './', './index.html', './alumnos.html', './notas.html', './asistencia.html', './boletin.html', './configuracion.html', './ayuda.html',
  './app.js', './estilos.css', './manifest.json',
  './iconos/icon-192.png', './iconos/icon-512.png', './iconos/apple-touch-icon.png', './iconos/favicon-32.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) { const copy = response.clone(); caches.open(CACHE).then((cache) => cache.put(request, copy)); }
        return response;
      })
      .catch(() => caches.match(request, { ignoreSearch: true }).then((hit) => hit || caches.match('./index.html')))
  );
});
