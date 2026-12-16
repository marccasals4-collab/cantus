// Cada instal·lació té un espai de memòria cau aïllat pel seu àmbit.
const prefix = 'cantus:' + self.registration.scope + ':'
const current = prefix + VERSION
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(current)
      await cache.addAll(FILES.map((path) => new Request(path, { cache: 'reload' })))
      // Les pestanyes obertes poden continuar assajant amb la versió anterior.
      await self.skipWaiting()
    })(),
  )
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(prefix) && key !== current) await caches.delete(key)
      // Només les pestanyes que ja controlava la versió antiga, abans
      // d’incloure les pàgines acabades d’obrir en una instal·lació nova.
      const pages = await self.clients.matchAll({ type: 'window' })
      await self.clients.claim()
      // La navegació necessita el nou worker actiu. No en bloquegem l’activació.
      for (const page of pages) {
        if (page.url === self.registration.scope + '?partitures=2')
          page.navigate(page.url).catch(() => {})
      }
    })(),
  )
})
self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET' || !req.url.startsWith(self.registration.scope)) return
  const path = req.mode === 'navigate' ? './index.html' : req
  event.respondWith(caches.open(current).then(async (cache) => (await cache.match(path)) || fetch(req)))
})
