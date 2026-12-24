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
      // Conserva també la versió immediatament anterior. Una pestanya que encara
      // l’utilitza pot necessitar-ne algun fitxer quan ja no hi ha connexió.
      const old = (await caches.keys()).filter((key) => key.startsWith(prefix) && key !== current)
      for (const key of old.slice(0, -1)) await caches.delete(key)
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
  event.respondWith(
    (async () => {
      const found = await (await caches.open(current)).match(path)
      if (found) return found
      for (const key of await caches.keys()) {
        const older = key.startsWith(prefix) && (await (await caches.open(key)).match(path))
        if (older) return older
      }
      return fetch(req)
    })(),
  )
})
