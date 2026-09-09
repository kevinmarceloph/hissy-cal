// W4 kill-switch service worker. The retired frontend registered an offline app-shell
// SW at scope "/" — returning visitors would keep getting the OLD cached shell instead
// of the new app. Browsers revalidate sw.js (it was served no-cache), pick this up,
// and it wipes the caches, unregisters itself, and reloads open tabs onto the new app.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.map(key => caches.delete(key)))
    await self.registration.unregister()
    const clients = await self.clients.matchAll({ type: 'window' })
    clients.forEach(client => client.navigate(client.url))
  })())
})
