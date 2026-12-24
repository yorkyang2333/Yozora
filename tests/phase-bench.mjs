// Browser phase latency, measured from a same-origin preview command to DOM mutation.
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
const output = process.env.YOZORA_SHOTS || '.local/phase-bench'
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
    const result = await page.evaluate(async (settings) => {
      const node = document.querySelector('main')
      const jump = (t) =>
        window.postMessage({ type: 'yozora.preview', t, playing: true, settings }, location.origin)
      jump(-12000)
      await new Promise((resolve) => setTimeout(resolve, 1200))
      const delays = []
      for (let k = 0; k < 30; k++) {
        const duration = 510 + ((k * 37) % 170)
        delays.push(
          await new Promise((resolve, reject) => {
            const observer = new MutationObserver(() => {
              if (node.dataset.phase !== 'burst') return
              observer.disconnect()
              clearTimeout(timeout)
              resolve(Math.round((performance.now() - start - duration) * 10) / 10)
            })
            observer.observe(node, { attributes: true, attributeFilter: ['data-phase'] })
            const timeout = setTimeout(() => {
              observer.disconnect()
              reject(Error('no burst'))
            }, 4000)
            const start = performance.now()
            jump(-duration)
          }),
        )
      }
      const sorted = [...delays].sort((a, b) => a - b)
      return {
        renderer: document.querySelector('canvas').dataset.renderer,
        delays,
        p50: sorted[14],
        p95: sorted[28],
        max: sorted[29],
      }
    }, site)
    console.log(JSON.stringify({ scene, ...result, errors, requests }))
    assert.deepEqual(errors, [])
    await page.close()
  }
} finally {
  await browser?.close()
  server.kill('SIGTERM')
  await once(server, 'exit')
  await rm(dir, { recursive: true, force: true })
}
