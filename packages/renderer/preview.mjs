import fs from 'node:fs/promises'
import path from 'node:path'
import { build } from 'vite'
import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'

const out = path.resolve(process.env.RENDER_DIR || '.local/renderer')
const art = path.resolve(process.env.ART_DIR || 'apps/web/public/art')
const canvas = process.argv.includes('--canvas')
const bench = process.argv.includes('--bench')
const quality = process.env.QUALITY ?? 'standard'
await fs.mkdir(out, { recursive: true })
const result = await build({
  configFile: false,
  build: { lib: { entry: 'packages/renderer/src/index.ts', formats: ['es'] }, write: false },
})
const browser = await chromium.launch({
  channel: bench ? 'chromium' : undefined,
  args: canvas ? ['--disable-webgl'] : bench ? [] : ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 810 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') console.log(m.text())
  })
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname === '/stage.js')
      return route.fulfill({ body: result[0].output[0].code, contentType: 'text/javascript' })
    if (/^\/art\/[a-z-]+\.webp$/.test(url.pathname))
      return route.fulfill({ path: path.join(art, path.basename(url.pathname)), contentType: 'image/webp' })
    return route.fulfill({
      body: '<!doctype html><style>*{margin:0}canvas{width:100%;height:100dvh;display:block}</style><canvas></canvas>',
      contentType: 'text/html',
    })
  })
  await page.goto('http://yozora.test')
  await page.evaluate(async (quality) => {
    const { createStage } = await import('/stage.js')
    window.stage = createStage()
    await window.stage.init(document.querySelector('canvas'))
    window.stage.setQuality(quality)
  }, quality)
  const mode = await page.evaluate(() => document.querySelector('canvas').dataset.renderer)
  console.log('Renderer', mode)
  assert.equal(mode, canvas ? 'canvas2d' : 'webgl2')
  const take = async (label, scene, t, width = 1440, height = 810, map = false, opts = {}) => {
    await page.setViewportSize({ width, height })
    const stats = await page.evaluate(
      async ({ scene, t, width, height, map, opts }) => {
        const stage = window.stage
        await stage.loadScene(scene, width < height, opts.assets)
        stage.resize(width, height, 1)
        const frame = {
          now: Date.parse('2026-12-31T16:00:00Z') + t,
          t,
          year: 2027,
          seed: 2027,
          weather: scene === 'winter' ? 'snow' : 'clear',
          character: scene === 'winter',
          reduced: false,
          map,
          ...opts,
        }
        if (opts.fire) stage.fire(opts.fire, frame.now - 1240)
        stage.render({ ...frame, now: frame.now - 1000 })
        await new Promise((r) => setTimeout(r, 120))
        stage.render(frame)
        const el = document.querySelector('canvas')
        const copy = document.createElement('canvas')
        copy.width = 150
        copy.height = 100
        const c = copy.getContext('2d')
        c.drawImage(el, 0, 0, 150, 100)
        const pixels = c.getImageData(0, 0, 150, 100).data
        const rgb = pixels.filter((_, i) => i % 4 !== 3)
        return {
          width: el.width,
          height: el.height,
          peak: Math.max(...rgb),
          light: rgb.reduce((a, b) => a + b, 0) / rgb.length,
        }
      },
      { scene, t, width, height, map, opts },
    )
    assert.equal(stats.width, width)
    assert.equal(stats.height, height)
    assert(stats.peak > 115 && stats.light > 9)
    console.log(label, stats)
    await page.screenshot({ path: path.join(out, label + '.png') })
  }
  const ref = -616712000
  await take('winter', 'winter', ref)
  await take('coast', 'coast', ref)
  await take('portrait', 'winter', ref, 390, 844)
  await take('shore', 'coast', ref, 390, 844)
  for (const t of [-10000, -1000, 0, 10000, 12000, 23500, 30000]) await take('show' + t, 'winter', t)
  await take('map', 'winter', ref, 1440, 810, true)
  await take('portrait-year', 'winter', 12000, 390, 844)
  await take('coast-year', 'coast', 10000)
  if (process.argv.includes('--stress')) {
    await take('repeat', 'winter', 12000, 1440, 810, false, { assets: { winter: '/uploads/invalid.webp' } })
    const original = await fs.readFile(path.join(out, 'show12000.png'))
    const repeat = await fs.readFile(path.join(out, 'repeat.png'))
    assert(original.equals(repeat), 'late join or invalid overlay changed seeded frame')
    console.log('Identical T+12s pixels with malformed replacement')
  }
  if (process.argv.includes('--extras')) {
    await take('seaside', 'coast', ref, 1440, 810, false, { character: true, weather: 'rain' })
    await take('no-character', 'winter', ref, 1440, 810, false, { character: false })
    await take('pixel', 'winter', ref, 1440, 810, false, {
      fire: { shape: 'star', color: 'pixel', x: 0.48, y: 0.18, power: 0.88, seed: 219 },
    })
    await take('reduced', 'winter', 10000, 1440, 810, false, { reduced: true })
    await take('heart', 'coast', ref, 1440, 810, false, {
      fire: { shape: 'heart', color: 'pink', x: 0.43, y: 0.27, power: 1, seed: 31 },
    })
  }
  if (process.argv.includes('--stress')) {
    const stats = await page.evaluate(async () => {
      const stage = window.stage
      const el = document.querySelector('canvas')
      const gl = el.getContext('webgl2')
      let balance = 0
      if (gl) {
        const create = gl.createTexture.bind(gl)
        const destroy = gl.deleteTexture.bind(gl)
        gl.createTexture = () => {
          balance++
          return create()
        }
        gl.deleteTexture = (tex) => {
          balance--
          destroy(tex)
        }
      }
      const totals = []
      for (let i = 0; i < 20; i++) {
        const portrait = i % 4 > 1
        await stage.loadScene(i % 2 ? 'winter' : 'coast', portrait)
        stage.resize(portrait ? 320 : 960, portrait ? 568 : 540, 1)
        stage.render({
          t: 10000,
          now: 1798732810000,
          year: 2027,
          seed: 2027,
          character: true,
          weather: 'clear',
          reduced: false,
          map: false,
        })
        gl?.finish()
        totals.push(balance)
      }
      return { totals, error: gl?.getError() ?? 0 }
    })
    console.log('Scene changes', stats)
    assert.equal(stats.error, 0)
    assert(Math.max(...stats.totals.slice(3)) - Math.min(...stats.totals.slice(3)) <= 1)
    if (!canvas) {
      await page.evaluate(() => {
        const gl = document.querySelector('canvas').getContext('webgl2')
        window.reset = gl.getExtension('WEBGL_lose_context')
        window.reset.loseContext()
      })
      await page.waitForFunction(() => document.querySelectorAll('canvas').length === 2)
      await page.screenshot({ path: path.join(out, 'lost.png') })
      await page.evaluate(() => window.reset.restoreContext())
      await page.waitForFunction(
        () =>
          document.querySelectorAll('canvas').length === 1 &&
          document.querySelector('canvas').dataset.renderer === 'webgl2',
      )
      await page.screenshot({ path: path.join(out, 'restored.png') })
      assert.equal(
        await page.evaluate(() => document.querySelector('canvas').getContext('webgl2').getError()),
        0,
      )
      console.log('Context loss and restore OK')
    }
  }

  if (bench && !canvas) {
    const cases = [
      ['winter', ref],
      ['coast', ref],
      ['winter', 8000],
      ['coast', 8000],
    ]
    const measured = []
    for (const [scene, offset] of cases) {
      const row = await page.evaluate(
        async ({ scene, offset, quality }) => {
          const stage = window.stage
          await stage.loadScene(scene, false)
          const canvas = document.querySelector('canvas')
          const gl = canvas.getContext('webgl2')
          const debug = gl.getExtension('WEBGL_debug_renderer_info')
          const gpu = debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
          stage.resize(1440, 810, 1.5)
          stage.setQuality(quality)
          const clear = gl.clear.bind(gl)
          let frames = 0
          gl.clear = (mask) => {
            frames++
            clear(mask)
          }
          const timings = [],
            cpu = []
          const tick = () => new Promise((resolve) => requestAnimationFrame(resolve))
          const start = await tick()
          let elapsed = 0
          while (elapsed < 9000) {
            const time = await tick()
            elapsed = time - start
            const t = offset + elapsed
            const n = frames
            const before = performance.now()
            stage.render({
              t,
              now: t + 1798732800000,
              seed: 2027,
              year: 2027,
              reduced: false,
              weather: scene === 'winter' ? 'snow' : 'clear',
              map: false,
              character: scene === 'winter',
            })
            if (frames > n && elapsed >= 1000) {
              timings.push(time)
              cpu.push(performance.now() - before)
            }
          }
          gl.clear = clear
          const p95 = (arr) =>
            Number(arr.sort((a, b) => a - b)[Math.floor(0.95 * (arr.length - 1))].toFixed(2))
          const span = timings.at(-1) - timings[0]
          return {
            scene,
            offset,
            quality,
            gpu,
            width: canvas.width,
            height: canvas.height,
            frames: timings.length,
            elapsedMs: Math.round(span),
            fps: Number(((1000 * (timings.length - 1)) / span).toFixed(2)),
            frameP95Ms: p95(timings.slice(1).map((time, i) => time - timings[i])),
            submitP95Ms: p95(cpu),
            error: gl.getError(),
          }
        },
        { scene, offset, quality },
      )
      console.log(row)
      assert.equal(row.error, 0)
      measured.push(row)
      await page.screenshot({ path: path.join(out, 'bench-' + scene + '-' + offset + '.png') })
    }
    await fs.writeFile(
      path.join(out, 'bench.json'),
      JSON.stringify({ chromium: browser.version(), measured }, null, 2) + '\n',
    )
  }
  await page.evaluate(() => window.stage.dispose())
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
