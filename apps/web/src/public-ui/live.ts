import { createClient } from '../../../../packages/contracts/src/generated'
import { proxy } from 'valtio/vanilla'
import type { Settings, Post, Firework } from '@yozora/contracts'
import { defaults } from '@yozora/fixtures'
import { isStatic, embedded, read, save } from '../locales'
export type Kind = Post['kind']
export type LiveCue = { type: string; payload: Record<string, unknown> }
export type Envelope = {
  type: string
  seq: number
  eventKey: string
  id: string
  executeAtMs: number
  expiresAtMs: number
  payload: unknown
}
interface Page {
  items: Post[]
  total: number
  nextCursor: string
}
type Bootstrap = Settings & { baseUrl?: string; assetRev?: number }
export function uid() {
  if (crypto.randomUUID) return crypto.randomUUID()
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join(
    '',
  )
}
export function createConnection(receive: (event: Envelope) => void) {
  const state = proxy({
    settings: (isStatic ? defaults : read('site', defaults)) as Bootstrap,
    online: null as number | null,
    alias: '',
    connected: false,
    submissions: {
      wish: { draft: read('draft.wish', ''), sending: false },
      blessing: { draft: read('draft.blessing', ''), sending: false },
    },
    pages: {
      wish: { items: [], total: 0, nextCursor: '' },
      blessing: { items: [], total: 0, nextCursor: '' },
    } as Record<Kind, Page>,
  })
  const { pages } = state
  let csrf = '',
    retry = 0,
    socket: WebSocket | undefined,
    lastSeq = 0,
    timer: number | undefined,
    version = 0,
    key = '',
    zone = '',
    paused = true
  const controller = new AbortController()
  const api = createClient()
  const timeout = () =>
    AbortSignal.any ? AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]) : controller.signal
  function configure(site: Bootstrap) {
    if (!site.event || !site.defaults || !site.features) return
    state.settings = { ...site, baseUrl: site.baseUrl ?? state.settings.baseUrl }
    save('site', state.settings)
  }
  async function bootstrap() {
    if (isStatic) return
    try {
      configure(await api.bootstrap({ signal: timeout() }))
    } catch {
      /* keep last known event */
    }
  }
  const queries = { wish: 0, blessing: 0 }
  async function posts(kind: Kind, more = false) {
    if (isStatic || embedded) return
    const q = ++queries[kind],
      page = pages[kind]
    const result: Page = await api.posts({
      signal: timeout(),
      query: { kind, limit: 50, cursor: more ? page.nextCursor : undefined },
    })
    if (q !== queries[kind]) return
    if (more)
      result.items = [
        ...page.items,
        ...result.items.filter((p) => !page.items.some((row) => row.id === p.id)),
      ]
    Object.assign(page, result)
  }
  function add(item: Post) {
    const page = pages[item.kind],
      old = page.items.find((p) => p.id === item.id)
    if (!old) {
      page.items.unshift(item)
      page.total++
    } else if (item.mine) Object.assign(old, item)
  }
  function remove(id: string, kind: Kind) {
    const page = pages[kind],
      i = page.items.findIndex((p) => p.id === id)
    if (i !== -1) {
      page.items.splice(i, 1)
      page.total--
    }
  }
  // Keep the idempotency key alive across dialog lifetimes if the server's response was lost.
  const attempts = { wish: { payload: '', id: '' }, blessing: { payload: '', id: '' } }
  async function publish(input: {
    body: string
    kind: Kind
    alias?: string
    anonymous: boolean
    trajectory: string
  }) {
    const { kind } = input
    const form = state.submissions[kind]
    if (form.sending) return
    const body = input.anonymous ? { ...input, alias: undefined } : input
    const payload = JSON.stringify(body)
    if (attempts[kind].payload !== payload) attempts[kind] = { payload, id: uid() }
    form.sending = true
    try {
      const post = await api.createPost({ body, csrf, idempotencyKey: attempts[kind].id, signal: timeout() })
      attempts[kind].payload = ''
      if (post.state === 'approved') add(post)
      if (form.draft.trim() === input.body) {
        form.draft = ''
        const key = 'draft.' + kind
        if (read(key, '').trim() === input.body) save(key, '')
      }
      return post
    } catch (err) {
      const code = (err as { status?: number }).status
      if (code && code < 500 && code !== 408) attempts[kind].payload = ''
      throw err
    } finally {
      form.sending = false
    }
  }
  async function action(post: Post, task: 'like' | 'remove' | 'report') {
    const input = { csrf, id: post.id, signal: timeout() }
    if (task === 'like') {
      const result = await (post.liked ? api.unlikePost(input) : api.likePost(input))
      const row = pages[post.kind].items.find((r) => r.id === post.id)
      if (row) Object.assign(row, result)
    }
    if (task === 'remove') {
      await api.deletePost(input)
      remove(post.id, post.kind)
    }
    if (task === 'report') await api.reportPost({ ...input, body: { reason: 'inappropriate' } })
  }
  function handle(e: Envelope) {
    if (e.type !== 'snapshot' && e.seq !== lastSeq + 1) {
      socket?.close()
      return
    }
    lastSeq = e.seq
    if (e.type === 'snapshot') {
      const data = e.payload as { online: number; effectiveSettings: Bootstrap; activeCues: Envelope[] }
      retry = 0
      state.online = data.online
      state.connected = true
      configure(data.effectiveSettings)
      receive(e)
      for (const c of data.activeCues ?? []) receive(c)
      for (const kind of ['wish', 'blessing'] as const)
        if (pages[kind].items.length) void posts(kind).catch(() => {})
    } else if (e.type === 'presence') state.online = (e.payload as { online: number }).online
    else if (e.type === 'settings.changed') configure(e.payload as Bootstrap)
    else if (e.type === 'post.add') add(e.payload as Post)
    else if (e.type === 'post.remove') {
      const { id, kind } = e.payload as Post
      remove(id, kind)
    } else if (e.type === 'like.update') {
      const { id, count } = e.payload as Post
      for (const page of Object.values(pages)) {
        const item = page.items.find((p) => p.id === id)
        if (item) item.count = count
      }
    }
    if (e.type !== 'snapshot') receive(e)
  }
  function disconnect() {
    version++
    clearTimeout(timer)
    if (socket) {
      socket.onopen = socket.onclose = socket.onmessage = null
      socket.close()
      socket = undefined
    }
    state.online = null
    state.connected = false
  }
  function reconnect() {
    disconnect()
    if (paused || !navigator.onLine) return
    timer = window.setTimeout(
      () => void connect(),
      Math.min(30000, 1000 * 2 ** Math.min(retry++, 5)) * (0.8 + 0.4 * Math.random()),
    )
  }
  async function connect() {
    disconnect()
    if (paused || !navigator.onLine || isStatic || embedded) return
    const v = version
    try {
      const session = await api.session({ signal: timeout() })
      if (v !== version) return
      state.alias = session.alias
      csrf = session.csrf
      const ws = new WebSocket(
        (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/api/v1/ws',
      )
      socket = ws
      ws.onopen = () => ws.send(JSON.stringify({ type: 'hello', v: 1, eventKey: key, zone, lastSeq }))
      ws.onmessage = (event) => {
        if (v === version)
          try {
            handle(JSON.parse(event.data))
          } catch {
            ws.close()
          }
      }
      ws.onclose = () => {
        if (v === version) {
          void bootstrap()
          reconnect()
        }
      }
    } catch {
      if (v === version) reconnect()
    }
  }
  function subscribe(event: string, tz: string, local: boolean) {
    if (event === key && tz === zone && local === paused) return
    paused = local
    key = event
    zone = tz
    lastSeq = 0
    retry = 0
    void connect()
  }
  function fire(fw: Firework, clientId: string) {
    if (socket?.readyState === WebSocket.OPEN)
      socket.send(JSON.stringify({ type: 'intent', clientId, payload: fw }))
  }
  function onNetwork() {
    void bootstrap()
    void connect()
  }
  if (!embedded && !isStatic) {
    window.addEventListener('online', onNetwork, { signal: controller.signal })
    window.addEventListener('offline', disconnect, { signal: controller.signal })
  }
  return {
    state,
    configure,
    posts,
    publish,
    action,
    bootstrap,
    subscribe,
    fire,
    dispose() {
      controller.abort()
      disconnect()
    },
  }
}
export type Connection = ReturnType<typeof createConnection>
