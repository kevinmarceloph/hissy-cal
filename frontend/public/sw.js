// HissyCal service worker — makes the app shell load offline (after a first online visit).
//
// Hand-rolled rather than vite-plugin-pwa: the prod bundle is served under /static/ by
// Django/WhiteNoise while this SW must control the origin root (/) — a SW only governs URLs
// under its own path. Runtime caching also sidesteps the hashed-precache-manifest dance and
// keeps the dependency list tiny. Registered only in production (see main.tsx).
//
// Strategy:
//   - navigations (the SPA shell)  → network-first, fall back to the cached shell when offline
//   - /static/* (hashed, immutable) → cache-first (also populates the cache on first load)
//   - /api/*                        → never touched; the store owns offline/sync (localStorage)

const CACHE = 'hissycal-shell-v1'
const SHELL = '/'

self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('activate', event => {
  event.waitUntil(
    (async () => {
      // Drop caches from older SW versions, then take control of open clients immediately.
      const keys = await caches.keys()
      await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', event => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/')) return // store handles its own offline/sync

  if (request.mode === 'navigate') {
    // Network-first so a fresh deploy is picked up online; cached shell keeps the app
    // bootable offline. Cache under a stable key so any route resolves to the shell.
    event.respondWith(
      fetch(request)
        .then(res => {
          const copy = res.clone()
          caches.open(CACHE).then(c => c.put(SHELL, copy))
          return res
        })
        .catch(() => caches.open(CACHE).then(c => c.match(SHELL))),
    )
    return
  }

  if (url.pathname.startsWith('/static/')) {
    // Hashed assets never change under a fixed URL, so a cache hit is always fresh.
    event.respondWith(
      caches.match(request).then(
        cached =>
          cached ||
          fetch(request).then(res => {
            const copy = res.clone()
            caches.open(CACHE).then(c => c.put(request, copy))
            return res
          }),
      ),
    )
  }
})
