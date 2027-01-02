import { afterEach, describe, expect, it, vi } from 'vite-plus/test'

interface FakeCache {
  match: (path: string) => Promise<Response | undefined>
  put: (path: string, response: Response) => Promise<void>
}

interface FakeWorkerEvent {
  request?: Request
  respondWith?: (response: Promise<Response>) => void
  waitUntil?: (promise: Promise<unknown>) => void
}

type WorkerListener = (event: FakeWorkerEvent) => void

function answerFor(listener: WorkerListener, request: Request): Promise<Response> | undefined {
  let response: Promise<Response> | undefined
  listener({ request, respondWith: (value) => (response = value) })
  return response
}

function createCacheStorage(initial: Record<string, Record<string, Response>> = {}) {
  const stores = new Map<string, Map<string, Response>>()
  for (const [name, entries] of Object.entries(initial)) {
    stores.set(name, new Map(Object.entries(entries)))
  }
  const handles = new Map<string, FakeCache>()

  const open = async (name: string): Promise<FakeCache> => {
    const existing = handles.get(name)
    if (existing) return existing
    let store = stores.get(name)
    if (!store) {
      store = new Map()
      stores.set(name, store)
    }
    const entries = store
    const handle: FakeCache = {
      match: async (path) => entries.get(path),
      put: async (path, response) => {
        entries.set(path, response)
      },
    }
    handles.set(name, handle)
    return handle
  }

  return {
    delete: async (name: string) => {
      handles.delete(name)
      return stores.delete(name)
    },
    keys: async () => [...stores.keys()],
    match: async (path: string) => {
      for (const store of stores.values()) {
        const response = store.get(path)
        if (response) return response
      }
      return undefined
    },
    open,
    stores,
  }
}

function createWorkerSelf() {
  const listeners = new Map<string, WorkerListener>()
  return {
    listeners,
    workerSelf: {
      addEventListener: (type: string, listener: WorkerListener) => {
        listeners.set(type, listener)
      },
      location: { origin: 'https://example.test' },
    },
  }
}

async function getResponse(listener: WorkerListener, request: Request): Promise<Response> {
  const response = answerFor(listener, request)
  if (!response) throw new Error('The worker did not answer the request')
  return response
}

async function loadWorker(
  options: {
    existing?: Record<string, Record<string, Response>>
    fetch?: (input: Request | string | URL, init?: RequestInit) => Promise<Response>
    files?: string[]
    version?: string
  } = {},
) {
  vi.resetModules()
  vi.stubGlobal('__FILES__', options.files ?? ['/', '/assets/app.js', '/favicon.ico'])
  vi.stubGlobal('__VERSION__', options.version ?? 'v1')
  const cacheStorage = createCacheStorage(options.existing)
  vi.stubGlobal('caches', cacheStorage)
  const fetchMock = vi.fn(
    options.fetch ??
      (async (input: Request | string | URL) =>
        new Response(`network ${String(input)}`, { status: 200 })),
  )
  vi.stubGlobal('fetch', fetchMock)
  const { listeners, workerSelf } = createWorkerSelf()
  vi.stubGlobal('self', workerSelf)
  await import('../service-worker')
  return { cacheStorage, fetchMock, listeners }
}

function requireListener(listeners: Map<string, WorkerListener>, type: string): WorkerListener {
  const listener = listeners.get(type)
  if (!listener) throw new Error(`The worker did not register ${type}`)
  return listener
}

function waitForWork(listener: WorkerListener): Promise<unknown>[] {
  const waits: Promise<unknown>[] = []
  listener({ waitUntil: (promise) => waits.push(promise) })
  return waits
}

describe('offline service worker', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('stores offline files and reuses cached assets', async () => {
    const existingAsset = new Response('old asset')
    const { cacheStorage, fetchMock, listeners } = await loadWorker({
      existing: { 'markdown-studio-old': { '/assets/app.js': existingAsset } },
      version: 'v1',
    })
    const install = requireListener(listeners, 'install')
    await Promise.all(waitForWork(install))

    const cache = cacheStorage.stores.get('markdown-studio-v1')
    expect(cache?.get('/')).toBeInstanceOf(Response)
    expect(cache?.get('/favicon.ico')).toBeInstanceOf(Response)
    expect(cache?.get('/assets/app.js')).toBe(existingAsset)
    expect(fetchMock).toHaveBeenCalledWith('/', { cache: 'no-cache' })
    expect(fetchMock).toHaveBeenCalledWith('/favicon.ico', { cache: 'no-cache' })
    expect(fetchMock).not.toHaveBeenCalledWith('/assets/app.js', expect.anything())
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('fails install when a file cannot be stored', async () => {
    const { listeners } = await loadWorker({
      fetch: async (input) =>
        new Response('', { status: String(input) === '/favicon.ico' ? 404 : 200 }),
      version: 'v1',
    })
    const install = requireListener(listeners, 'install')

    await expect(Promise.all(waitForWork(install))).rejects.toThrow('/favicon.ico answered 404')
  })

  it('removes old app caches and the previous Workbox cache', async () => {
    const { cacheStorage, listeners } = await loadWorker({
      existing: {
        'markdown-studio-old': {},
        'markdown-studio-v1': {},
        'other-cache': {},
        'workbox-precache-v2-test': {},
      },
      version: 'v1',
    })
    const activate = requireListener(listeners, 'activate')
    await Promise.all(waitForWork(activate))

    expect([...cacheStorage.stores.keys()].sort()).toEqual(['markdown-studio-v1', 'other-cache'])
  })

  it('answers navigations and cached files, and ignores other requests', async () => {
    const shell = new Response('<html>shell</html>')
    const asset = new Response('asset')
    const { fetchMock, listeners } = await loadWorker({
      existing: { 'markdown-studio-v1': { '/': shell, '/assets/app.js': asset } },
      files: ['/', '/assets/app.js', '/favicon.ico'],
      version: 'v1',
    })
    const fetchListener = requireListener(listeners, 'fetch')

    const navigation = new Request('https://example.test/export/print?job=1')
    Object.defineProperty(navigation, 'mode', { value: 'navigate' })
    await expect(getResponse(fetchListener, navigation)).resolves.toBe(shell)
    await expect(
      getResponse(fetchListener, new Request('https://example.test/assets/app.js')),
    ).resolves.toBe(asset)
    await expect(
      getResponse(fetchListener, new Request('https://example.test/index.html')),
    ).resolves.toBe(shell)

    expect(answerFor(fetchListener, new Request('https://example.test/other.txt'))).toBeUndefined()
    expect(
      answerFor(fetchListener, new Request('https://other.test/assets/app.js')),
    ).toBeUndefined()
    expect(
      answerFor(
        fetchListener,
        new Request('https://example.test/assets/app.js', { method: 'POST' }),
      ),
    ).toBeUndefined()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
