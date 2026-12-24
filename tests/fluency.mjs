// Count rAF callbacks and actual WebGL scene submissions separately. This does not
// measure GPU completion, presentation latency or the physical display.
import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

function instrument(plain) {
  const gl = WebGL2RenderingContext.prototype
  const draw = gl.drawArrays
  const frames = [],
    rendered = []
  let stamp = -1
  const tick = (now) => {
    stamp = now
    frames.push(now)
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
  gl.drawArrays = function (...args) {
    if (this.canvas.classList?.contains('world') && stamp !== rendered.at(-1)) rendered.push(stamp)
    return Reflect.apply(draw, this, args)
  }
  if (plain) {
    const get = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      if (type.startsWith('webgl') && !this.matches('.world')) return null
      return Reflect.apply(get, this, [type, ...args])
    }
  }
  window.sampleFrames = () => {
    function stats(series) {
      if (series.length < 2) return { count: series.length }
      const gaps = series
        .slice(1)
        .map((t, i) => t - series[i])
        .sort((a, b) => a - b)
      return {
        count: series.length,
        hz: +((1000 * gaps.length) / (series.at(-1) - series[0])).toFixed(2),
        medianMs: +gaps[Math.floor(gaps.length * 0.5)].toFixed(2),
        p95Ms: +gaps[Math.floor(gaps.length * 0.95)].toFixed(2),
        over50ms: gaps.filter((dt) => dt > 50).length,
      }
    }
    const canvas = document.querySelector('.world'),
      gl = canvas.getContext('webgl2'),
      info = gl?.getExtension('WEBGL_debug_renderer_info')
    return {
      frames: stats(frames.splice(0)),
      submissions: stats(rendered.splice(0)),
      gpu: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown',
      renderer: canvas.dataset.renderer,
      detail: canvas.dataset.quality,
      post: canvas.dataset.post,
      glass: document.querySelectorAll('[data-glass-ready]').length,
    }
  }
}
const output = process.env.YOZORA_SHOTS || '.local/fluency'
await mkdir(output, { recursive: true })
const data = await mkdtemp(join(tmpdir(), 'yozora-cadence-'))
const server = spawn('./yozora', ['--listen', '127.0.0.1:0', '--data-dir', data], {
  env: { ...process.env, YOZORA_BASE_URL: '' },
})
let browser
try {
  const [raw] = await once(server.stdout, 'data')
  const url = 'http://127.0.0.1:' + String(raw).match(/localhost:(\d+)\//)[1]
  browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-swiftshader'] })
  const results = []
  for (const plain of [false, true]) {
    const page = await browser.newPage({
      locale: 'zh-CN',
      timezoneId: 'Asia/Shanghai',
      viewport: { width: 1440, height: 810 },
    })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(instrument, plain)
    await page.addInitScript(() => localStorage.setItem('yozora.visited', 'true'))
    await page.goto(url)
    await page.waitForSelector('main[data-ready=true]')
    await page.waitForSelector('.presence.active')
    await page.waitForTimeout(2000)
    const initial = await page.evaluate(() => window.sampleFrames())
    const steps = []
    for (const scene of ['winter', 'coast']) {
      if (scene === 'coast') {
        await page.mouse.move(1304, 721)
        await page.getByRole('button', { name: '下一个场景' }).click()
        await page.waitForSelector('main[data-scene=coast]')
        await page.waitForTimeout(1300)
      }
      await page.evaluate(() => window.sampleFrames())
      for (let n = 0; n < 4; n++) {
        await page.mouse.move(375 + n * 135, 220)
        await page.mouse.down()
        await page.waitForTimeout(365)
        await page.mouse.up()
        await page.waitForTimeout(650)
      }
      steps.push({ scene, stage: 'fireworks', ...(await page.evaluate(() => window.sampleFrames())) })
      const delays = []
      for (let n = 0; n < 5; n++) {
        const response = await page.evaluate(
          () =>
            new Promise((resolve, reject) => {
              const observer = new MutationObserver(() => {
                if (!document.querySelector('dialog[open]')) return
                observer.disconnect()
                clearTimeout(timer)
                requestAnimationFrame(() => resolve(+(performance.now() - start).toFixed(1)))
              })
              const timer = setTimeout(() => {
                observer.disconnect()
                reject(Error('Panel did not open'))
              }, 4000)
              observer.observe(document.body, { childList: true, attributes: true, subtree: true })
              const start = performance.now()
              document.querySelector('nav button[aria-label="设置"]').click()
            }),
        )
        delays.push(response)
        await page.waitForTimeout(370)
        await page.keyboard.press('Escape')
        await page.waitForSelector('dialog[open]', { state: 'detached' })
        await page.waitForTimeout(330)
      }
      steps.push({
        scene,
        stage: 'settings',
        openToFirstCallbackMs: delays,
        ...(await page.evaluate(() => window.sampleFrames())),
      })
    }
    assert.deepEqual(errors, [])
    const record = { browser: browser.version(), plain, initial, steps }
    console.log(JSON.stringify(record))
    results.push(record)
    await page.close()
  }
  await writeFile(join(output, 'fluency.json'), JSON.stringify(results, null, 2) + '\n')
} finally {
  await browser?.close()
  if (server.exitCode === null) {
    server.kill('SIGTERM')
    await once(server, 'exit')
  }
  await rm(data, { recursive: true, force: true })
}
