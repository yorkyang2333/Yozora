import { expect } from '@playwright/test'
import { test } from './fixture'
import { defaults } from '../packages/fixtures/src'
import { join } from 'node:path'
import { mkdir } from 'node:fs/promises'

const evidence = process.env.YOZORA_SHOTS || 'test-results/screens'
test('a daylight event and a paused seek use the same light and caption on both visits', async ({ page }) => {
  await mkdir(evidence, { recursive: true })
  const targetMs = Date.parse('2027-01-02T15:00:00+08:00')
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/?embed=1')
  const main = page.locator('main')
  await expect(main).toHaveAttribute('data-ready', 'true')
  const settings = { ...defaults, event: { ...defaults.event, mode: 'fixed', targetMs, name: '冬日小镇' } }
  async function jump(t: number, phase: string, day: string) {
    await page.evaluate(
      ({ t, settings }) =>
        window.postMessage({ type: 'yozora.preview', t, settings, playing: false }, location.origin),
      { t, settings },
    )
    await expect(main).toHaveAttribute('data-phase', phase)
    await expect(main).toHaveAttribute('data-day', day)
    await page.waitForTimeout(180)
  }
  await jump(-120000, 'stars', '1.000')
  await page.waitForTimeout(750)
  await page.screenshot({ path: join(evidence, 'winter-day.png') })
  await jump(-90000, 'stars', '0.500')
  await page.screenshot({ path: join(evidence, 'winter-sunset.png') })
  await jump(-60000, 'clock', '0.000')
  await jump(-12500, 'farewell', '0.000')
  await expect(page.locator('.farewell')).toHaveCSS('opacity', '1')
  await jump(-10750, 'farewell', '0.000')
  await expect(page.locator('.farewell')).toHaveCSS('opacity', '0.5')
  await jump(12000, 'year', '0.000')
  await expect(page.locator('.greeting')).toHaveText('冬日小镇')
  await jump(45000, 'return', '0.500')
  await jump(60000, 'celebration', '1.000')
  await jump(-90000, 'stars', '0.500')
  expect(errors).toEqual([])
})
test('anonymous greeting omits nickname and uses the original request id after a lost response', async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      'yozora.preferences',
      JSON.stringify({ alias: 'local-only-alias', anonymous: true, reduced: true }),
    ),
  )
  await page.goto('/')
  await expect(page.locator('.presence.active')).toBeVisible()
  const posts: { key: string; body: string }[] = []
  await page.route('**/api/v1/posts', async (route) => {
    const req = route.request()
    if (req.method() !== 'POST') return route.continue()
    posts.push({ key: req.headers()['idempotency-key'], body: req.postData() || '' })
    const response = await route.fetch()
    if (posts.length === 1) await route.abort('failed')
    else await route.fulfill({ response })
  })
  const open = () => page.locator('.hud').getByRole('button', { name: '发送祝福' }).click()
  const dialog = page.locator('dialog[open]'),
    submit = dialog.getByRole('button', { name: '发送祝福', exact: true })
  await open()
  await dialog.locator('textarea').fill('希望能看到雪。')
  await submit.click()
  await expect(dialog.getByRole('alert')).toContainText('草稿已保留')
  await page.keyboard.press('Escape')
  await open()
  await expect(dialog.locator('textarea')).toHaveValue('希望能看到雪。')
  await submit.click()
  await expect(page.locator('.toast')).toHaveText('已送往夜空')
  expect(posts).toHaveLength(2)
  expect(posts[0].key).toBeTruthy()
  expect(posts[0]).toEqual(posts[1])
  expect(posts[0].body).not.toContain('local-only-alias')
  expect(JSON.parse(posts[0].body)).not.toHaveProperty('alias')
  const list = await (await page.request.get('/api/v1/posts?kind=blessing&limit=50')).json()
  expect(list.total).toBe(1)
})
test('charge cancels on drag, star map is interruptible and focus returns to the caller', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.locator('.presence.active')).toBeVisible()
  // Network presence can be active before the renderer reveals the canvas.
  await expect(page.locator('main')).toHaveAttribute('data-ready', 'true')
  const point = { x: 180, y: 120 }
  await page.mouse.move(point.x, point.y)
  await expect
    .poll(
      () => page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.matches('canvas.world'), point),
      { message: 'the charge gesture must start on the canvas' },
    )
    .toBe(true)
  await page.mouse.down()
  await expect(page.locator('.charge')).toBeVisible()
  await page.mouse.move(point.x + 40, point.y + 5)
  await page.mouse.up()
  await expect(page.locator('.charge')).toHaveCount(0)
  const wishes = page.getByRole('button', { name: '许愿星图' })
  await wishes.click()
  const map = page.locator('.map')
  await map.getByRole('button', { name: '列表', exact: true }).click()
  await map.getByRole('button', { name: '星图', exact: true }).click()
  await map.getByRole('button', { name: '返回', exact: true }).click()
  await expect(map).toHaveCount(0)
  await expect(wishes).toBeFocused()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.setViewportSize({ width: 320, height: 568 })
  await expect
    .poll(async () =>
      page.locator('.portrait-layer').evaluate((el) => el.getBoundingClientRect().top / innerHeight),
    )
    .toBeGreaterThan(0.5)
})

test('switching time zones releases active director cues from the previous channel', async ({ page }) => {
  const zones: string[] = []
  await page.routeWebSocket('**/api/v1/ws', (ws) => {
    ws.onMessage((value) => {
      const { eventKey, zone } = JSON.parse(String(value))
      zones.push(zone)
      const cue = {
        id: 'show-the-sea',
        eventKey,
        type: 'cue',
        executeAtMs: 0,
        expiresAtMs: Number.MAX_SAFE_INTEGER,
        payload: { type: 'scene', payload: { scene: 'coast' } },
      }
      ws.send(
        JSON.stringify({
          type: 'snapshot',
          seq: 1,
          eventKey,
          payload: {
            effectiveSettings: defaults,
            online: 1,
            activeCues: zone === 'Asia/Shanghai' ? [cue] : [],
          },
        }),
      )
    })
  })
  await page.goto('/')
  const main = page.locator('main[data-ready=true]')
  await expect(main).toHaveAttribute('data-scene', 'coast')
  await page.getByRole('button', { name: '设置', exact: true }).click()
  await page.getByRole('combobox', { name: '时区' }).selectOption('Asia/Tokyo')
  await expect.poll(() => zones.at(-1)).toEqual('Asia/Tokyo')
  await expect(main).toHaveAttribute('data-scene', 'winter')
  await expect(page.locator('.presence.active')).toBeVisible()
})

test('an idle control wakes without activating, and the next click opens it', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('main[data-ready=true]')).toBeVisible()
  const button = page.locator('nav button[aria-label="设置"]')
  await button.hover()
  await expect(page.locator('.hud')).toHaveClass(/idle/)
  await page.mouse.down()
  await page.mouse.up()
  await expect(page.locator('.hud')).not.toHaveClass(/idle/)
  await expect(page.locator('dialog[open]')).toHaveCount(0)
  await button.click()
  await expect(page.locator('dialog[open]')).toBeVisible()
})
