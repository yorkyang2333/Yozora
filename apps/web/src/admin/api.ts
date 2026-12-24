import type { Settings } from '@yozora/contracts'
import type { Label } from './locale'

export type Role = 'owner' | 'moderator' | 'director'
export interface Session {
  initialized: boolean
  username?: string
  role?: Role
  csrf?: string
  online?: number
  targetOnline?: number
}

const errors: Record<string, Label> = {
  unauthorized: 'unauthorized',
  token: 'expired',
  conflict: 'conflict',
  forbidden: 'forbidden',
  rate_limited: 'limited',
  too_large: 'invalidAsset',
  asset: 'invalidAsset',
  script: 'scriptError',
  target: 'invalidTime',
}
export class AdminError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
  ) {
    super(errors[code] ?? 'failed')
  }
}

function requestId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join(
    '',
  )
}

export function adminClient(session: () => Session | undefined) {
  const controller = new AbortController()
  async function request<T>(path: string, method: string, body?: unknown, revision?: number): Promise<T> {
    const headers = new Headers()
    let data: BodyInit | undefined
    if (method !== 'GET') {
      headers.set('Idempotency-Key', requestId())
      const csrf = session()?.csrf
      if (csrf) headers.set('X-CSRF-Token', csrf)
      if (revision !== undefined) headers.set('If-Match', String(revision))
      if (body instanceof FormData) data = body
      else {
        data = JSON.stringify(body ?? {})
        headers.set('Content-Type', 'application/json')
      }
    }
    const response = await fetch('/api/v1/admin/' + path, {
      method,
      headers,
      body: data,
      cache: 'no-store',
      credentials: 'same-origin',
      redirect: 'error',
      signal: controller.signal,
    })
    if (!response.ok) {
      const fault = await response.json().catch(() => ({}))
      throw new AdminError(fault.code ?? 'failed', response.status)
    }
    if (response.status === 204) return undefined as T
    if (path === 'backups') return (await response.blob()) as T
    return response.json()
  }
  return {
    get: <T>(path: string) => request<T>(path, 'GET'),
    post: <T = void>(path: string, body?: unknown) => request<T>(path, 'POST', body),
    patch: (body: unknown, revision: number) => request<Settings>('settings', 'PATCH', body, revision),
    dispose: () => controller.abort(),
  }
}

export function consumeSetupToken() {
  if (!location.hash) return ''
  const token = new URLSearchParams(location.hash.slice(1)).get('setup') ?? ''
  history.replaceState(null, '', location.pathname + location.search)
  return token
}

export function formatDuration(ms: number) {
  const seconds = Math.floor(Math.max(0, ms) / 1000)
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':')
}

export function publicSettings(site: Settings): Settings {
  const { revision, event, defaults, features, assets, script } = site
  return JSON.parse(JSON.stringify({ revision, event, defaults, features, assets, script }))
}
