import { expect, test } from 'vitest'
import type { RenderFrame } from '@yozora/contracts'
import { lighting } from './index'
import { shot, type Scenery } from './scenes/layout'
import { turnAt, catchingSnow } from './backend'
import { meteors, stars, weather } from './fx/atmosphere'
import { Lights } from './fx/lights'
import { tiers } from './quality'

const idle = -600000
const frame: RenderFrame = {
  now: 1798732800000,
  t: idle,
  hour: 12,
  year: 2027,
  seed: 22,
  character: true,
  weather: 'snow',
  map: false,
  reduced: false,
  staticPortrait: true,
}
const image = {
  src: 'https://example.test/art/girl.webp',
  naturalWidth: 400,
  naturalHeight: 800,
} as HTMLImageElement
const art: Scenery = { scene: 'winter', portrait: false, image, girl: image, dayImage: image }
const view = (opts: Partial<RenderFrame> = {}, scenery = art) =>
  shot(1440, 810, scenery, { ...frame, ...opts }, 0, 0, 0)

test('both twilight periods have their own palette and the sun moves from east to west', () => {
  const dawn = lighting(6.25, idle),
    noon = lighting(12, idle),
    evening = lighting(17.75, idle)
  expect(dawn).toMatchObject({ day: 0.5, dusk: 1, morning: true })
  expect(evening).toMatchObject({ day: 0.5, dusk: 1, morning: false })
  expect(dawn.sunX).toBeLessThan(evening.sunX)
  expect(noon.sunY).toBeLessThan(dawn.sunY)
  expect(noon).toMatchObject({ day: 1, dusk: 0, lamps: 0, stars: 0, artwork: 1 })
  for (const hour of [undefined, NaN, -1, 0, 4, 19, 23, 24])
    expect(lighting(hour, idle)).toMatchObject({ day: 0, dusk: 0, lamps: 1, stars: 1, artwork: 0 })
})

test('the fixed daytime show can seek through a sunset, starry countdown and sunrise', () => {
  const sample = (t: number) => lighting(15, t)
  expect([60000, -60000, -120000, 30000, -90000, 45000, 0].map((t) => sample(t).day)).toEqual([
    1, 0, 1, 0, 0.5, 0.5, 0,
  ])
  expect(sample(-90000)).toMatchObject({ morning: false, dusk: 1 })
  expect(sample(45000)).toMatchObject({ morning: true, dusk: 1 })
  expect(sample(-60000)).toMatchObject({ lamps: 1, stars: 1 })
  expect(sample(-120000)).toEqual(sample(60000))
  let prev = 1
  for (let t = -120000; t <= -60000; t += 50) {
    const { day } = sample(t)
    expect(day).toBeLessThanOrEqual(prev)
    expect(prev - day).toBeLessThan(0.002)
    prev = day
  }
  for (const t of [-120000, -90000, 0, 45000, 60000]) {
    expect(lighting(22, t)).toMatchObject({ day: 0, dusk: 0, lamps: 1, stars: 1 })
    expect(view({ reduced: true, t, hour: 15 }).sun).toEqual(sample(t))
  }
})

test('unavailable day plates preserve the original scene and daylight suppresses ambient stars', () => {
  expect(view({}, { ...art, dayImage: undefined }).sun.day).toBe(0)
  const out = new Lights(1000)
  const day = view()
  stars(out, day)
  meteors(out, day, [])
  expect(out.count).toBe(0)
  stars(out, { ...day, map: 1 })
  expect(out.count).toBeGreaterThan(100)
  out.reset(1000)
  stars(out, view({ hour: 23 }))
  expect(out.count).toBeGreaterThan(100)
})

test('static portraits and uploaded replacements never inherit turn or snow poses', () => {
  const winter = view({ snowAt: frame.now })
  const turn = view({ t: 23500 })
  expect(winter.girl).toBeNull()
  expect(catchingSnow(winter)).toBe(false)
  expect(turnAt(turn)).toBe(false)
  const legacy = view({ staticPortrait: false, t: 23500 })
  expect(legacy.girl).not.toBeNull()
  expect(turnAt(legacy)).toBe(true)
  const uploaded = { ...art, girl: { src: '/uploads/girl.webp' } as HTMLImageElement }
  expect(catchingSnow(view({ staticPortrait: false, snowAt: frame.now }, uploaded))).toBe(false)
  expect(turnAt(view({ staticPortrait: false, t: 23500 }, uploaded))).toBe(false)
})

test('weather follows the injected seed and respects reduced motion', () => {
  const snow = (opts: Partial<RenderFrame>) => {
    const out = new Lights(1200)
    weather(out, view(opts), tiers[1])
    return out.data.slice(0, out.count * 8)
  }
  const first = snow({})
  expect(first.length).toBeGreaterThan(0)
  expect(first).toEqual(snow({}))
  expect(first).not.toEqual(snow({ seed: 223 }))
  expect(snow({ reduced: true })).toHaveLength(0)
  expect(snow({ weather: 'clear' })).toHaveLength(0)
})
