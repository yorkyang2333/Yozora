import fs from 'node:fs/promises'
import path from 'node:path'
import { build } from 'vite'
import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'

const out = path.resolve(process.env.RENDER_DIR || '.local/renderer')
const art = path.resolve(process.env.ART_DIR || 'apps/web/public/art')
const canvas = process.argv.includes('--canvas')
const bench = process.argv.includes('--bench')
const cycle = process.argv.includes('--cycle')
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
  let girls = 0
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') console.log(m.text())
  })
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname.startsWith('/art/girl')) girls++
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
        await stage.loadScene(scene, width < height, opts.assets, undefined, opts)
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
          error: el.getContext('webgl2')?.getError() ?? 0,
          peak: Math.max(...rgb),
          light: rgb.reduce((a, b) => a + b, 0) / rgb.length,
        }
      },
      { scene, t, width, height, map, opts },
    )
    assert.equal(stats.width, width)
    assert.equal(stats.height, height)
    assert.equal(stats.error, 0)
    assert(stats.peak > 115 && stats.light > 9)
    console.log(label, stats)
    await page.screenshot({ path: path.join(out, label + '.png') })
    return stats
  }
  const ref = -616712000
  await take('winter', 'winter', ref)
  if (process.argv.includes('--stress')) {
    await page.route('**/art/coast.webp', (route) =>
      route.fulfill({ body: 'broken', contentType: 'image/webp' }),
    )
    const kept = await page.evaluate(async (t) => {
      const canvas = document.querySelector('canvas')
      const before = canvas.toDataURL()
      let rejected = false
      try {
        await window.stage.loadScene('coast', false, { coast: '/uploads/invalid.webp' }, undefined, {
          staticPortrait: true,
        })
      } catch {
        rejected = true
      }
      window.stage.resize(1440, 810, 1)
      window.stage.render({
        now: Date.parse('2026-12-31T16:00:00Z') + t,
        t,
        year: 2027,
        seed: 2027,
        weather: 'snow',
        character: true,
        reduced: false,
        map: false,
      })
      return rejected && before === canvas.toDataURL()
    }, ref)
    assert(kept, 'failure of both custom and built-in art replaced the previous frame')
    await page.unroute('**/art/coast.webp')
    await page.route('**/art/winter-day.webp', (route) =>
      route.fulfill({ body: 'broken', contentType: 'image/webp' }),
    )
    await take('missing-day', 'winter', ref, 1440, 810, false, { hour: 12 })
    const base = await fs.readFile(path.join(out, 'winter.png'))
    assert(
      base.equals(await fs.readFile(path.join(out, 'missing-day.png'))),
      'missing day art should keep night plate',
    )
    await page.unroute('**/art/winter-day.webp')
    console.log('Malformed art retains the last scene and missing daylight falls back')
  }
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
  if (cycle) {
    const start = girls
    const still = { character: true, staticPortrait: true }
    for (const scene of ['winter', 'coast']) {
      for (const [w, h] of [
        [1440, 810],
        [390, 844],
      ]) {
        const label = scene + (w < h ? '-mobile' : '')
        const samples = []
        for (const hour of [6.25, 12, 17.75, 23]) {
          samples.push(await take(label + '-' + hour, scene, ref + 48000, w, h, false, { ...still, hour }))
        }
        const [dawn, day, dusk, night] = samples
        assert(day.light > night.light * 2, 'daylight plate missing')
        assert(dawn.light > night.light && dusk.light > night.light)
        assert(dawn.light < day.light && dusk.light < day.light)
      }
    }
    for (const t of [-120000, -90000, -60000, 30000, 45000, 60000]) {
      await take('day-show-' + t, 'winter', t, 1440, 810, false, { ...still, hour: 15 })
    }
    await take('day-map', 'coast', ref, 390, 844, true, { ...still, hour: 12 })
    await take('day-rain', 'coast', ref, 1440, 810, false, { ...still, hour: 12, weather: 'rain' })
    await take('day-still', 'winter', 23500, 390, 844, false, { ...still, hour: 12, reduced: true })
    assert.equal(girls, start, 'static portraits requested legacy characters')
  }
  if (process.argv.includes('--stress')) {
    const transitions = await page.evaluate(async () => {
      const stage = window.stage
      const canvas = document.querySelector('canvas')
      const sample = document.createElement('canvas')
      sample.width = 160
      sample.height = 90
      const c = sample.getContext('2d', { willReadFrequently: true })
      const frame = {
        now: 1798732000000,
        t: -800000,
        year: 2027,
        seed: 2027,
        character: true,
        weather: 'clear',
        reduced: false,
        map: false,
        hour: 12,
        staticPortrait: true,
      }
      const step = (dt) => {
        frame.now += dt
        frame.t += dt
        stage.render(frame)
        c.drawImage(canvas, 0, 0, sample.width, sample.height)
        return c.getImageData(0, 0, sample.width, sample.height).data
      }
      const diff = (a, b) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length
      const load = (scene) => stage.loadScene(scene, false, undefined, undefined, frame)
      stage.resize(960, 540, 1)
      await load('winter')
      const first = step(1000)
      await load('coast')
      const begin = step(18)
      const blend = step(300)
      await load('winter')
      const interrupt = step(18)
      step(360)
      const end = step(380)
      return {
        start: diff(first, begin),
        progress: diff(begin, blend),
        interrupt: diff(blend, interrupt),
        finish: diff(first, end),
        error: canvas.getContext('webgl2')?.getError() ?? 0,
      }
    })
    console.log('Interrupted transition', transitions)
    assert.equal(transitions.error, 0)
    assert(transitions.start < 1 && transitions.interrupt < 1)
    assert(transitions.progress > 5 && transitions.finish < 2)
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
      ['winter', ref, 12],
      ['coast', ref, 17.75],
      ['winter', 8000],
      ['coast', 8000],
    ]
    const measured = []
    for (const [scene, offset, hour] of cases) {
      const row = await page.evaluate(
        async ({ scene, offset, quality, hour }) => {
          const stage = window.stage
          await stage.loadScene(scene, false, undefined, undefined, { hour, staticPortrait: true })
          const canvas = document.querySelector('canvas')
          const gl = canvas.getContext('webgl2')
          const debug = gl.getExtension('WEBGL_debug_renderer_info')
          const gpu = debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
          stage.resize(1440, 810, 1.5)
          stage.setQuality(quality)
          const draw = gl.drawArrays.bind(gl)
          let frames = 0
          gl.drawArrays = (...args) => {
            frames++
            draw(...args)
          }
          const timings = [],
            cpu = [],
            callbacks = []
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
              character: false,
              staticPortrait: true,
              hour,
            })
            if (elapsed >= 1000) callbacks.push(time)
            if (frames > n && elapsed >= 1000) {
              timings.push(time)
              cpu.push(performance.now() - before)
            }
          }
          gl.drawArrays = draw
          const percentile = (arr, p) =>
            Number(arr.sort((a, b) => a - b)[Math.floor(p * (arr.length - 1))].toFixed(2))
          const span = timings.at(-1) - timings[0]
          const intervals = timings.slice(1).map((time, i) => time - timings[i])
          return {
            scene,
            hour: hour ?? 0,
            offset,
            quality,
            tier: canvas.dataset.quality,
            post: canvas.dataset.post,
            gpu,
            width: canvas.width,
            height: canvas.height,
            frames: timings.length,
            elapsedMs: Math.round(span),
            fps: Number(((1000 * (timings.length - 1)) / span).toFixed(2)),
            callbacksPerSecond: Number(
              ((1000 * (callbacks.length - 1)) / (callbacks.at(-1) - callbacks[0])).toFixed(2),
            ),
            frameP50Ms: percentile(intervals, 0.5),
            frameP95Ms: percentile(intervals, 0.95),
            longFramesOver50Ms: intervals.filter((ms) => ms > 50).length,
            submitP95Ms: percentile(cpu, 0.95),
            error: gl.getError(),
          }
        },
        { scene, offset, quality, hour },
      )
      console.log(row)
      assert.equal(row.error, 0)
      measured.push(row)
      await page.screenshot({
        path: path.join(out, 'bench-' + scene + '-' + offset + '-' + (hour ?? 0) + '.png'),
      })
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
