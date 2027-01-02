// Keeps Markdown Studio on the device, so that it opens without a connection.
// vite.config.ts fills in the files and the version.
//
// A new version downloads in the background and starts after the last open page closes. Until then the old page keeps
// its own files, so an update never interrupts writing.
declare const self: ServiceWorkerGlobalScope
declare const __FILES__: string[]
declare const __VERSION__: string

const FILES = __FILES__
const PREFIX = 'markdown-studio-'
const CACHE = PREFIX + __VERSION__

async function answer(path: string, request: Request): Promise<Response> {
  const cache = await caches.open(CACHE)
  // The browser can delete the cache when the device has little space.
  return (await cache.match(path)) ?? fetch(request)
}

async function removeOldVersions(): Promise<void> {
  const names = await caches.keys()
  await Promise.all(
    names
      // The previous Workbox service worker stored its own cache.
      .filter(
        (name) =>
          (name.startsWith(PREFIX) && name !== CACHE) || name.startsWith('workbox-precache-'),
      )
      .map((name) => caches.delete(name)),
  )
}

async function store(cache: Cache, path: string): Promise<void> {
  // The name of an asset changes with its content, so a copy from an earlier version is still right.
  const isAsset = path.startsWith('/assets/')
  const cachedResponse = isAsset ? await caches.match(path) : undefined
  const response =
    cachedResponse ?? (await fetch(path, { cache: isAsset ? 'default' : 'no-cache' }))
  // Browsers refuse to open a page from a stored redirect.
  if (!response.ok || response.redirected) {
    throw new Error(`${path} answered ${response.status} at ${response.url}`)
  }
  await cache.put(path, response)
}

async function storeAll(): Promise<void> {
  const cache = await caches.open(CACHE)
  await Promise.all(FILES.map((path) => store(cache, path)))
}

self.addEventListener('install', (event) => event.waitUntil(storeAll()))
self.addEventListener('activate', (event) => event.waitUntil(removeOldVersions()))
self.addEventListener('fetch', (event) => {
  const { request } = event
  const { origin, pathname } = new URL(request.url)
  if (request.method !== 'GET' || origin !== self.location.origin) return

  // Client-side routes such as /export/print open the cached app shell.
  if (request.mode === 'navigate') {
    event.respondWith(answer('/', request))
    return
  }

  // The host serves /index.html as /.
  const path = pathname.replace(/(?:index)?\.html$/, '')
  if (!FILES.includes(path)) return
  event.respondWith(answer(path, request))
})

// Keeps this worker's declarations out of the global scope.
export {}
