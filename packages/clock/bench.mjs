// Run with Node from a checkout after pnpm install. All benchmark data is disposable.
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir, platform, arch } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { build } from 'vite'

const root = fileURLToPath(new URL('../../', import.meta.url))
const source = resolve(process.env.YOZORA_BENCH_SERVER_SOURCE ?? join(root, 'server'))
const temp = await mkdtemp(join(tmpdir(), 'yozora-clock-'))
const executable = join(temp, 'yozora')
const rounds = 30
const scene = process.argv.includes('--scene')
const viewport = scene ? { width: 1440, height: 810 } : { width: 800, height: 450 }
let backend, browser
async function buildScript(entry, name) {
  const bundled = await build({
    configFile: false,
    logLevel: 'error',
    build: {
      write: false,
      lib: { entry, name, formats: ['iife'] },
    },
  })
  const [bundle] = Array.isArray(bundled) ? bundled : [bundled]
  return bundle.output.find((o) => o.type === 'chunk').code
}
try {
  const code = await buildScript(join(root, 'packages/clock/probe.ts'), 'ClockProbe')
  const renderer = scene
    ? await buildScript(resolve(source, '../packages/renderer/src/index.ts'), 'SceneProbe')
    : undefined
  execFileSync('go', ['build', '-o', executable, './cmd/yozora'], { cwd: source })
  const socket = createServer()
  socket.listen(0, '127.0.0.1')
  await once(socket, 'listening')
  const host = '127.0.0.1:' + socket.address().port
  await new Promise((resolve) => socket.close(resolve))
  const base = 'http://' + host
  backend = spawn(executable, ['--listen', host, '--data-dir', join(temp, 'data')], {
    cwd: temp,
    env: { ...process.env, YOZORA_BASE_URL: '' },
    stdio: 'ignore',
  })
  let ready = false
  for (let i = 0; i < 80; i++) {
    if (backend.exitCode !== null) break
    try {
      const response = await fetch(base + '/healthz')
      if (response.ok) {
        ready = true
        break
      }
    } catch {
      /* waiting for the isolated process */
    }
    await delay(100)
  }
  if (!ready) throw Error('Isolated Go process did not start')
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.YOZORA_BENCH_BROWSER || undefined,
  })
  const page = await browser.newPage({ viewport })
  const html =
    '<!doctype html><title>Yozora clock probe</title><style>body{margin:0;background:#090e1a;color:#fff7e8;font:84px system-ui}canvas{position:absolute;inset:0;width:100%;height:100%}main{position:relative;z-index:1}</style>'
  // Only the harness and its local art are intercepted. All time requests reach the fresh Go process.
  if (renderer) {
    await page.route(base + '/art/*.webp', (route) => {
      const id = new URL(route.request().url()).pathname.slice('/art/'.length)
      if (!/^[a-z-]+\.webp$/.test(id)) return route.abort()
      return route.fulfill({ path: resolve(source, '../apps/web/public/art', id) })
    })
  }
  await page.route(base + '/clock-probe', (route) => route.fulfill({ contentType: 'text/html', body: html }))
  await page.goto(base + '/clock-probe')
  await page.addScriptTag({ content: code })
  if (renderer) await page.addScriptTag({ content: renderer })
  const result = await page.evaluate(async (rounds) => {
    const { measurePaint, simulate, percentile } = globalThis.ClockProbe
    const simulations = []
    for (const skew of [-300000, 300000]) {
      simulations.push(await simulate(skew, false), await simulate(skew, true))
    }
    const stage = globalThis.SceneProbe?.createStage()
    let samples,
      backend = 'DOM',
      softwareGL = null
    try {
      if (stage) {
        const canvas = document.createElement('canvas')
        document.body.append(canvas)
        await stage.init(canvas)
        stage.resize(innerWidth, innerHeight, devicePixelRatio)
        stage.setQuality('auto')
        await stage.loadScene('winter', false)
        backend = canvas.dataset.renderer
        if (backend === 'webgl2') {
          const gl = canvas.getContext('webgl2')
          const ext = gl?.getExtension('WEBGL_debug_renderer_info')
          if (ext)
            softwareGL = /swiftshader|llvmpipe|software/i.test(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))
        }
      }
      samples = await measurePaint(rounds, stage)
    } finally {
      stage?.dispose()
    }
    function stats(key) {
      const values = samples
        .map((s) => s[key])
        .filter(Number.isFinite)
        .map(Math.abs)
      if (!values.length) return null
      return {
        count: values.length,
        p50: percentile(values, 0.5),
        p95: percentile(values, 0.95),
        max: Math.max(...values),
      }
    }
    return {
      simulations,
      loopback: {
        backend,
        softwareGL,
        reference: 'Same-host unmodified browser Date.now(), no external UTC reference',
        signedClockError: 'Clock minus browser wall time. Aggregates are absolute milliseconds.',
        callbackError: 'First requestAnimationFrame callback evaluating a burst',
        submissionError: 'First render() call completed in the burst phase. GPU may still be drawing.',
        elementPaintError:
          'Chromium Element Timing of the DOM burst marker, independent of hardware scanout.',
        clock: stats('signedClockError'),
        callback: stats('callbackError'),
        submission: stats('submissionError'),
        marker: stats('elementPaintError'),
        rtt: stats('chosenRtt'),
        samples,
      },
    }
  }, rounds)
  const report = {
    utc: new Date().toISOString(),
    platform: platform() + ' ' + arch(),
    chromium: browser.version(),
    units: 'ms',
    viewport,
    ...result,
  }
  console.log(JSON.stringify(report, (_k, v) => (typeof v === 'number' ? Number(v.toFixed(3)) : v), 2))
} finally {
  await browser?.close()
  if (backend && backend.exitCode === null && backend.signalCode === null) {
    const stopped = once(backend, 'exit')
    backend.kill('SIGTERM')
    await stopped
  }
  await rm(temp, { recursive: true, force: true })
}
