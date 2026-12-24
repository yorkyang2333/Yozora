import { chromium } from '@playwright/test'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { spawn } from 'node:child_process'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

// Run against the built application on a private ephemeral port and disposable empty database.
const out = path.resolve(process.env.RENDER_DIR || '.local/renderer/live')
const binary = path.resolve(process.env.YOZORA_BIN || './yozora')
const disableGL = process.argv.includes('--canvas')
await fs.access(binary)
await fs.mkdir(out, { recursive: true })
const db = await fs.mkdtemp(path.join(out, 'test-db-'))
const listener = createServer()
listener.listen(0, '127.0.0.1')
await once(listener, 'listening')
const addr = '127.0.0.1:' + listener.address().port
listener.close()
await once(listener, 'close')
const base = 'http://' + addr
const proc = spawn(binary, ['--data-dir', db, '--listen', addr], {
  stdio: 'ignore',
  env: { ...process.env, YOZORA_BASE_URL: '' },
})
let browser
const width = 960,
  height = 540
const endpoint = { x: width * 0.5, y: height * 0.142 }
const faults = []
async function viewer(activity = 'standard', zone = 'Asia/Shanghai') {
  const page = await browser.newPage({ viewport: { width, height }, locale: 'zh-CN' })
  const events = [],
    intents = []
  page.on('pageerror', (e) => faults.push(e.message))
  page.on('websocket', (socket) => {
    if (!socket.url().endsWith('/api/v1/ws')) return
    socket.on('framereceived', ({ payload }) => events.push(JSON.parse(payload)))
    socket.on('framesent', ({ payload }) => {
      const event = JSON.parse(payload)
      if (event.type === 'intent') intents.push(event)
    })
  })
  await page.addInitScript(
    ({ activity, zone }) => {
      localStorage.setItem('yozora.visited', 'true')
      localStorage.setItem(
        'yozora.preferences',
        JSON.stringify({ quality: 'low', activity, zone, weather: 'clear' }),
      )
    },
    { activity, zone },
  )
  await page.goto(base)
  await page.locator('[data-ready=true]').waitFor()
  for (let i = 0; i < 120 && !events.some((e) => e.type === 'snapshot'); i++) await delay(50)
  assert(
    events.some((e) => e.type === 'snapshot'),
    'no WebSocket snapshot',
  )
  const mode = await page.locator('canvas.world').getAttribute('data-renderer')
  assert.equal(mode, disableGL ? 'canvas2d' : 'webgl2')
  return { page, events, intents }
}

async function bright(page) {
  return page.evaluate(() => {
    const source = document.querySelector('canvas.world')
    const copy = document.createElement('canvas')
    copy.width = 320
    copy.height = 185
    const c = copy.getContext('2d')
    c.drawImage(source, 320, 0, 320, 185, 0, 0, 320, 185)
    const pixels = c.getImageData(0, 0, 320, 185).data
    let count = 0
    for (let i = 0; i < pixels.length; i += 4) if (pixels[i] > 110 && pixels[i + 1] > 50) count++
    return count
  })
}

try {
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(base + '/readyz')).ok) break
    } catch {
      /* application is starting */
    }
    await delay(50)
  }
  browser = await chromium.launch({
    args: [
      disableGL ? '--disable-webgl' : '--enable-unsafe-swiftshader',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
    ],
  })
  const sender = await viewer()
  const peer = await viewer()
  const quiet = await viewer('quiet')
  const other = await viewer('standard', 'Asia/Tokyo')
  const mouse = sender.page.mouse
  await mouse.move(endpoint.x, endpoint.y)
  await mouse.down()
  await mouse.move(endpoint.x + 35, endpoint.y + 15)
  await mouse.up()
  await delay(150)
  assert.equal(sender.intents.length, 0, 'drag submitted an intent')
  const views = [sender, peer, quiet, other]
  const light = () => Promise.all(views.map(({ page }) => bright(page)))
  const before = await light()
  await mouse.move(endpoint.x, endpoint.y)
  await mouse.down()
  await delay(1550)
  await mouse.up()
  await delay(700)
  const levels = []
  for (let i = 0; i < 5; i++) {
    levels.push(await light())
    await delay(80)
  }
  const delta = before.map((baseline, i) => Math.max(...levels.map((row) => row[i])) - baseline)
  const countEvents = ({ events }) => events.filter((e) => e.type === 'firework').length
  console.log({
    before,
    levels,
    delta,
    events: views.map(countEvents),
    power: sender.intents[0]?.payload?.power,
  })
  assert.equal(sender.intents.length, 1)
  assert.equal(sender.intents[0].payload.power, 1)
  assert.equal(countEvents(peer), 1)
  assert.equal(countEvents(other), 0)
  assert(delta[0] > 80 && delta[1] > 80, 'sender and same-zone peer should see the burst')
  assert(delta[2] < 45 && delta[3] < 45, 'quiet viewer or other time zone showed an unauthorized burst')
  await mouse.click(endpoint.x, endpoint.y)
  await delay(350)
  assert.equal(sender.intents.length, 2)
  assert(sender.intents[1].payload.power < 0.6)
  assert.equal(countEvents(peer), 2)
  await delay(2900)
  const initial = await bright(sender.page)
  for (const key of [
    'ArrowUp',
    'ArrowUp',
    'ArrowDown',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    'ArrowLeft',
    'ArrowRight',
    'b',
    'a',
  ])
    await sender.page.keyboard.press(key)
  await delay(1040)
  const pixels = (await bright(sender.page)) - initial
  console.log('Local pixel burst increment', pixels)
  assert(pixels > 90)
  assert.equal(sender.intents.length, 2, 'pixel surprise must remain local')
  assert.equal(countEvents(peer), 2)
  assert.deepEqual(faults, [])
  console.log('Long-press, drag cancellation, short tap and scoped broadcast OK')
} finally {
  await browser?.close()
  if (proc.exitCode == null) {
    proc.kill()
    await once(proc, 'exit')
  }
  await fs.rm(db, { recursive: true, force: true })
}
