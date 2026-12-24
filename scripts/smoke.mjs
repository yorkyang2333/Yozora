// Exercise an isolated Compose project. Never open the operator's volume or print the setup link.
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:net'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const portFinder = createServer()
portFinder.listen(0, '127.0.0.1')
await once(portFinder, 'listening')
const port = portFinder.address().port
portFinder.close()
await once(portFinder, 'close')
const project = 'yozora-smoke-' + randomUUID().slice(0, 12)
const env = { ...process.env, YOZORA_BASE_URL: '', YOZORA_PORT: String(port), YOZORA_EPHEMERAL_VISITORS: '0' }
const compose = (...args) =>
  execFileSync('docker', ['compose', '-f', 'compose.yaml', '-p', project, ...args], {
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  })
const origin = 'http://127.0.0.1:' + port
// Synchronous Compose calls block Node from processing socket closures during restart.
// Keep the smoke client's connection pool empty, including the initial readiness check.
const request = (path, { headers, ...options } = {}) =>
  fetch(origin + path, { ...options, headers: { ...headers, Connection: 'close' } })

let cookie = '',
  csrf = ''
async function api(route, body, method = 'POST', revision, expected = 200) {
  const headers = { Origin: origin, Cookie: cookie, 'X-CSRF-Token': csrf, 'Idempotency-Key': randomUUID() }
  if (revision !== undefined) headers['If-Match'] = String(revision)
  const multipart = body instanceof FormData
  if (!multipart) headers['Content-Type'] = 'application/json'
  const response = await request('/api/v1/' + route, {
    method,
    headers,
    body: multipart ? body : JSON.stringify(body),
  })
  assert.equal(response.status, expected, route + ' returned ' + response.status)
  if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0]
  if (response.status === 204) return
  if (route === 'admin/backups') return response.blob()
  const result = await response.json()
  if (result.csrf) csrf = result.csrf
  return result
}
try {
  compose('up', '-d', '--no-build', '--wait', '--wait-timeout', '70')
  assert.equal((await request('/readyz')).status, 200)
  const token = compose('logs', '--no-color', 'yozora').match(/#setup=([\w-]+)/)?.[1]
  assert(token)
  const credentials = { username: 'Admin', password: randomUUID() }
  await api('admin/setup', { ...credentials, token })
  const active = await api('admin/settings', undefined, 'GET')
  const saved = await api('admin/settings', { defaults: { weather: 'rain' } }, 'PATCH', active.revision)
  console.log('empty volume, setup, settings OK')
  const items = []
  for (const kind of ['winter', 'winter-mobile']) {
    const form = new FormData()
    form.set('kind', kind)
    form.set(
      'file',
      new Blob([readFileSync('apps/web/public/art/' + kind + '.webp')], { type: 'image/webp' }),
      kind + '.webp',
    )
    const asset = await api('admin/assets', form, 'POST', undefined, 201)
    items.push({ kind, id: asset.id, sha256: asset.digest })
  }
  const released = await api('admin/releases', { manifest: { items, baseAssetRev: saved.assetRev } })
  assert.equal(Object.keys(released.assets).length, 2)
  const archive = await api('admin/backups', {})
  assert(archive.size > 100000)
  await api('admin/releases', { rollbackTo: saved.assetRev })
  assert.equal(Object.keys((await api('bootstrap', undefined, 'GET')).assets || {}).length, 0)
  console.log('two-part release, backup and rollback OK')
  compose('restart', 'yozora')
  compose('up', '-d', '--no-build', '--wait', '--wait-timeout', '70')
  assert.equal((await api('bootstrap', undefined, 'GET')).defaults.weather, 'rain')
  await api('admin/login', credentials)
  const form = new FormData()
  form.set('dryRun', 'true')
  form.set('file', archive, 'archive.zip')
  const check = await api('admin/restore', form)
  assert.equal(check.assets, 2)
  await api('admin/restore', { confirmToken: check.confirmToken }, 'POST', undefined, 204)
  await api('admin/settings', undefined, 'GET', undefined, 401)
  const result = await api('bootstrap', undefined, 'GET')
  assert.deepEqual(result.assets, released.assets)
  await api('admin/login', credentials)
  await api('admin/releases', { rollbackTo: saved.assetRev })
  console.log('restart, dry-run, restore, revocation, re-login, previous asset version OK')
} finally {
  compose('down', '--volumes')
}
