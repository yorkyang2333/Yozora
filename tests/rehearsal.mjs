// Two full-length runs on an ephemeral copy of the locally built application.
import { chromium } from '@playwright/test'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { mkdtemp, rm, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
const dir = await mkdtemp(join(tmpdir(), 'yozora-run-'))
const server = spawn('./yozora', ['--listen', '127.0.0.1:0', '--data-dir', dir], {
  env: { ...process.env, YOZORA_BASE_URL: '' },
})
const output = process.env.YOZORA_SHOTS || '.local/rehearsal'
await mkdir(output, { recursive: true })
let browser
try {
  const [welcome] = await once(server.stdout, 'data')
  const url = 'http://127.0.0.1:' + String(welcome).match(/localhost:(\d+)\//)[1]
  browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-swiftshader'] })
  for (const scene of ['winter', 'coast']) {
    const page = await browser.newPage({ locale: 'zh-CN', viewport: { width: 1280, height: 720 } })
    const errors = [],
      requests = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('request', (r) => {
      if (r.method() !== 'GET') requests.push(r.method())
    })
    await page.goto(url + '/?embed=1')
    await page.waitForSelector('main[data-ready=true]')
    const site = await (await page.request.get(url + '/api/v1/bootstrap')).json()
    site.defaults.scene = scene
    if (scene === 'coast') {
      site.defaults.weather = 'clear'
      site.defaults.character = false
    }
    if (scene === 'winter') await page.context().setOffline(true)
    const start = Date.now()
    await page.evaluate((settings) => {
      const node = document.querySelector('main')
      window.phases = []
      const m = performance.now()
      new MutationObserver(() =>
        window.phases.push([node.dataset.phase, Math.round(performance.now() - m)]),
      ).observe(node, { attributes: true, attributeFilter: ['data-phase'] })
      window.postMessage({ type: 'yozora.preview', t: -120000, playing: true, settings }, location.origin)
    }, site)
    for (const time of [1, 61, 109, 115, 120.5, 132, 154, 181]) {
      const ms = start + time * 1000 - Date.now()
      if (ms > 0) await page.waitForTimeout(ms)
      const name = await page.locator('main').getAttribute('data-phase')
      console.log(scene, time, name)
      await page.screenshot({ path: join(output, scene + '-' + time + '.png') })
    }
    const phases = await page.evaluate(() => window.phases)
    console.log(JSON.stringify({ scene, phases, errors, requests }))
    assert.deepEqual(errors, [])
    assert.deepEqual(requests, [])
    assert.deepEqual(
      phases.map((x) => x[0]),
      [
        'stars',
        'clock',
        'memories',
        'farewell',
        'countdown',
        'last',
        'burst',
        'relay',
        'year',
        'greeting',
        'return',
        'celebration',
      ],
    )
    await page.close()
  }
} finally {
  await browser?.close()
  server.kill('SIGTERM')
  await once(server, 'exit')
  await rm(dir, { force: true, recursive: true })
}
