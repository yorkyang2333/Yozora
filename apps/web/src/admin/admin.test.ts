import { afterEach, expect, test, vi } from 'vitest'
import { defaults } from '@yozora/fixtures'
import { adminClient, consumeSetupToken, formatDuration, publicSettings } from './api'
import { translate, languages } from './locale'
import type { Locale } from '@yozora/contracts'
afterEach(() => {
  vi.unstubAllGlobals()
})

test('A08 display the zero boundary at 120 s on the 180 s timeline', () => {
  expect(formatDuration(0)).toBe('00:00:00')
  expect(formatDuration(120000)).toBe('00:02:00')
  expect(formatDuration(180000)).toBe('00:03:00')
  for (const lang of Object.keys(languages) as Locale[]) expect(translate(lang, 'private')).toBeTruthy()
})
test('the preview gets a detached copy of the public settings and no moderation policy', () => {
  const input = { ...defaults, keywords: ['private'], moderation: 'manual' as const }
  const output = publicSettings(input)
  expect(output).not.toHaveProperty('keywords')
  expect(output).not.toHaveProperty('moderation')
  expect(output).not.toBe(input)
  expect(output.defaults).not.toBe(input.defaults)
})
test('discard the setup fragment before issuing any API requests', () => {
  const replaceState = vi.fn()
  vi.stubGlobal('location', { pathname: '/admin', hash: '#setup=test-only', search: '' })
  vi.stubGlobal('history', { replaceState })
  expect(consumeSetupToken()).toBe('test-only')
  expect(replaceState).toHaveBeenCalledWith(null, '', '/admin')
})
test('admin writes carry session CSRF, If-Match and per-action idempotency identifiers', async () => {
  const fetcher = vi.fn(async (_url: string, _args: RequestInit) =>
    Response.json({ code: 'conflict' }, { status: 409 }),
  )
  vi.stubGlobal('fetch', fetcher)
  const api = adminClient(() => ({ initialized: true, csrf: 'test' }))
  await expect(api.patch({ script: null }, 3)).rejects.toMatchObject({ status: 409, code: 'conflict' })
  await expect(api.post('logout')).rejects.toMatchObject({ status: 409 })
  const [[url, a], [, b]] = fetcher.mock.calls
  expect(url).toBe('/api/v1/admin/settings')
  expect(a.method).toBe('PATCH')
  const headers = new Headers(a.headers)
  expect(headers.get('if-match')).toBe('3')
  expect(headers.get('x-csrf-token')).toBe('test')
  expect(headers.get('idempotency-key')).not.toBe(new Headers(b.headers).get('idempotency-key'))
  api.dispose()
  expect(a.signal?.aborted).toBe(true)
})
