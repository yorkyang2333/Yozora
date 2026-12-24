// Only explicitly saved, same-origin public assets participate. Never cache API traffic.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (url.origin !== location.origin || request.method !== 'GET' || request.headers.has('Range')) return
  const documentRequest =
    request.mode === 'navigate' && (url.pathname === '/' || url.pathname === '/index.html')
  if (
    !documentRequest &&
    url.pathname !== '/LIQUID-GLASS-LICENSE.txt' &&
    !/^\/(assets|art|portraits|sounds|uploads)\//.test(url.pathname) &&
    !/^\/(offline.json|manifest.webmanifest|icon[-.])/.test(url.pathname)
  )
    return
  event.respondWith(
    (async () => {
      try {
        const response = await fetch(request)
        if (response.status < 500) return response
      } catch {
        /* Consult the most recent complete pack. */
      }
      const stores = (await caches.keys()).filter((k) => k.startsWith('yozora.offline.')).reverse()
      for (const store of stores) {
        const pack = await caches.open(store)
        if (!(await pack.match('/.yozora-complete'))) continue
        const found = await pack.match(documentRequest ? '/' : request)
        if (found) return found
      }
      return Response.error()
    })(),
  )
})
