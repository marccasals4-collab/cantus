// Cada instal·lació té un espai de memòria cau aïllat pel seu àmbit.
const prefix = 'cantus:' + self.registration.scope + ':'
const current = prefix + VERSION
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(current).then((cache) => cache.addAll(FILES)))
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(prefix) && key !== current) await caches.delete(key)
      await self.clients.claim()
    })(),
  )
})
self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET' || !req.url.startsWith(self.registration.scope)) return
  const path = req.mode === 'navigate' ? './index.html' : req
  event.respondWith(caches.open(current).then(async (cache) => (await cache.match(path)) || fetch(req)))
})
