// Retire the legacy weigh-and-label PWA worker that shared this localhost origin.
self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting())
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys()
    await Promise.all(cacheNames
      .filter(name => name.startsWith('waredigitise-weigh-label-') || name === 'weighstation-v1')
      .map(name => caches.delete(name)))

    await self.registration.unregister()
    await self.clients.claim()

    const openPages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    await Promise.all(openPages.map(page => page.navigate(page.url).catch(() => undefined)))
  })())
})

self.addEventListener('fetch', event => {
  event.respondWith(fetch(event.request))
})
