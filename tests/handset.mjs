import { webkit, chromium } from '@playwright/test'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
const dir = await mkdtemp(join(tmpdir(), 'yozora-handset-'))
const output = process.env.YOZORA_SHOTS || '.local/handset'
await mkdir(output, { recursive: true })
const service = spawn('./yozora', ['--listen', '127.0.0.1:0', '--data-dir', dir], {
  env: { ...process.env, YOZORA_BASE_URL: '' },
})
try {
  const [welcome] = await once(service.stdout, 'data')
  const origin = 'http://127.0.0.1:' + String(welcome).match(/localhost:(\d+)\//)[1]
  for (const engine of [webkit, chromium]) {
    const browser = await engine.launch()
    try {
      const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        locale: 'zh-CN',
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 2,
      })
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      await page.goto(origin)
      await page.waitForSelector('main[data-ready=true]')
      await page.waitForSelector('.presence.active')
      await page.waitForTimeout(950)
      const info = await page.evaluate(() => ({
        backend: document.querySelector('canvas').dataset.renderer,
        bytes: performance.getEntriesByType('resource').reduce((n, r) => n + r.encodedBodySize, 0),
        assets: performance
          .getEntriesByType('resource')
          .filter((r) => r.name.includes('/art/'))
          .map((r) => r.name.split('/').pop()),
      }))
      console.log(engine.name(), browser.version(), JSON.stringify(info))
      assert.equal(info.assets.filter((src) => src === 'winter-mobile.webp').length, 1)
      assert(info.bytes < 2.5 * 1024 * 1024)
      const shot = (type) => page.screenshot({ path: join(output, engine.name() + '-' + type + '.png') })
      await shot('winter')
      await page.getByRole('button', { name: '下一个场景' }).tap()
      await page.waitForSelector('main[data-scene=coast]')
      await page.waitForTimeout(650)
      await shot('coast')
      await page.setViewportSize({ width: 844, height: 390 })
      await page.waitForTimeout(550)
      await shot('wide')
      assert.equal((await page.locator('.digits').count()) > 0, true)
      assert.deepEqual(errors, [])
    } finally {
      await browser.close()
    }
  }
} finally {
  service.kill('SIGTERM')
  await once(service, 'exit')
  await rm(dir, { recursive: true, force: true })
}
