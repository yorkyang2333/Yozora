import { expect, test } from 'vitest'
import { assetURL } from './index'
import type { RenderFrame } from '@yozora/contracts'
import { shot } from './scenes/layout'
import { rails, railPoint } from './scenes/train'
import { glyph } from './fx/digits'
import { Lights } from './fx/lights'
import { Pyrotechnics, tint } from './fx/fireworks'
import { tiers, AdaptiveQuality } from './quality'

function sample(t: number, overrides: Partial<RenderFrame> = {}) {
  return shot(
    1440,
    810,
    undefined,
    {
      now: 1798732800000 + t,
      t,
      year: 2027,
      seed: 2027,
      weather: 'snow',
      character: true,
      map: false,
      reduced: false,
      ...overrides,
    },
    0,
    0,
    0,
  )
}

test('unsafe overrides fall back to embedded illustration', () => {
  expect(assetURL('winter', { winter: '/uploads/image.webp' })).toBe('/uploads/image.webp')
  for (const winter of ['https://elsewhere.org', '//elsewhere.org', '/uploads/../app.js', 'data:abc'])
    expect(assetURL('winter', { winter })).toBe('/art/winter.webp')
})
test('all orientations have bounded paths that meet rail endpoints', () => {
  expect(Object.keys(rails)).toHaveLength(4)
  for (const rail of Object.values(rails)) {
    expect(railPoint(rail, -0.4)).toEqual(rail[0])
    expect(railPoint(rail, 1.5)).toEqual(rail.at(-1))
    for (let i = 0; i <= 100; i++) {
      const [x, y] = railPoint(rail, i / 100)
      expect(x).toBeGreaterThan(0)
      expect(x).toBeLessThan(1)
      expect(y).toBeGreaterThan(0.53)
      expect(y).toBeLessThan(0.99)
    }
  }
})
test('new year supplants the previous countdown even on jumps', () => {
  expect([-10001, -10000, -1000, -1, 0, 12000, 30000].map((t) => glyph(sample(t)))).toEqual([
    '',
    '10',
    '1',
    '1',
    '2027',
    '2027',
    '',
  ])
})
test('plume position is deterministic and budgets survive repeated impulses', () => {
  const first = new Lights(3000)
  const second = new Lights(3000)
  const show = new Pyrotechnics()
  for (let i = 0; i < 100; i++)
    show.fire({ x: 0.8, y: 0.3, power: 0.7, shape: 'willow', color: '#ffad91', seed: i }, sample(10800).f.now)
  show.draw(first, sample(12000), tiers[0])
  show.draw(second, sample(12000), tiers[0])
  expect(first.count).toBeGreaterThan(100)
  expect(first.count).toBeLessThanOrEqual(3000)
  expect(first.data.every(Number.isFinite)).toBe(true)
  expect(first.data.every((x, i) => x === second.data[i])).toBe(true)
  expect(tint('not-a-color')).toEqual(tint('gold'))
  expect(tint('#ffad91')).toBe(0xffad91)
  second.reset(3000)
  show.draw(second, sample(12000, { reduced: true }), tiers[0])
  expect(second.count).toBe(0)
  expect(sample(12000, { reduced: true }).rise).toBe(0)
})
test('adaptive quality sheds post first and honors explicit overrides', () => {
  const q = new AdaptiveQuality()
  let now = 0
  const run = (ms: number, n: number) => {
    for (let i = 0; i < n; i++) q.measure((now += ms))
  }
  run(45, 80)
  expect(q.post).toBe(false)
  expect(q.tier.name).toBe('standard')
  run(45, 80)
  expect(q.tier.name).toBe('low')
  run(16, 2600)
  expect(q.post).toBe(true)
  q.set('high', false)
  run(45, 180)
  expect(q.tier.name).toBe('high')
  q.set('ultra', true)
  expect(q.tier.name).toBe('low')
})

test('an empty director cue uses valid defaults and a local pixel burst remains grid-aligned', () => {
  const shot = sample(-150000)
  const lights = new Lights(3000)
  const pyro = new Pyrotechnics()
  pyro.fire({} as never, shot.f.now - 1130)
  pyro.draw(lights, shot, tiers[0])
  expect(lights.count).toBeGreaterThan(1)
  expect(lights.data.every(Number.isFinite)).toBe(true)
  lights.reset(3000)
  pyro.clear()
  pyro.fire({ x: 0.5, y: 0.2, shape: 'star', color: 'pixel', power: 1, seed: 42 }, shot.f.now - 1130)
  pyro.draw(lights, shot, tiers[0])
  expect(lights.data.filter((v, i) => i % 8 === 7 && v === -3).length).toBeGreaterThan(50)
})

test('the budgeted finale always lights both halves of the sky', () => {
  for (const t of [10000, 12000]) {
    const pyro = new Pyrotechnics()
    const active = pyro.draw(new Lights(950), sample(t), tiers[0])
    expect(active.some(([x]) => x < 0.33)).toBe(true)
    expect(active.some(([x]) => x > 0.67)).toBe(true)
  }
})
