import { expect, test } from 'vitest'
import type { Quality, RenderFrame } from '@yozora/contracts'
import { AdaptiveQuality } from './quality'

function simulation(quality: Quality = 'auto', fallback = false) {
  const q = new AdaptiveQuality()
  q.set(quality, fallback)
  const frame: RenderFrame = {
    now: 1798732800000,
    t: -420000,
    hour: 12,
    year: 2027,
    seed: 22,
    character: false,
    weather: 'clear',
    map: false,
    reduced: false,
    staticPortrait: true,
  }
  let stamp = 0
  let prev: RenderFrame | undefined
  function tick(ms: number, elapsed = ms) {
    stamp += ms
    frame.now += elapsed
    frame.t += elapsed
    frame.hour = 12 + (frame.t + 420000) / 3600000
    if (!q.shouldDraw(frame, prev, false, stamp)) return 0
    prev = { ...frame }
    return 1
  }
  function run(hz: number, seconds: number) {
    let draws = 0
    for (let i = 0; i < Math.round(seconds * hz); i++) draws += tick(1000 / hz)
    return draws
  }
  return { q, tick, run, frame }
}

test.each([60, 90, 120, 144])('auto draws all callbacks for ten steady seconds at %i Hz', (hz) => {
  const { q, run } = simulation()
  expect(run(hz, 10)).toBe(10 * hz)
  expect(q.fps).toBe(hz)
  expect(q.tier.name).toBe('standard')
  expect(q.post).toBe(true)
})

test('manual and fallback limits carry fractional deadlines over uneven callback ratios', () => {
  for (const hz of [60, 90, 120, 144]) {
    for (const [quality, fallback, limit] of [
      ['low', false, 30],
      ['high', false, 60],
      ['auto', true, 30],
    ] as const) {
      const { q, run } = simulation(quality, fallback)
      const draws = run(hz, 10)
      expect(Math.abs(draws - limit * 10)).toBeLessThanOrEqual(1)
      expect(q.fps).toBe(limit)
    }
  }
})

test('slow callbacks shed post, density, then refresh and recover in separate windows', () => {
  const { q, run } = simulation()
  run(120, 1)
  run(60, 3.7)
  expect(q.post).toBe(false)
  expect(q.tier.name).toBe('standard')
  expect(q.fps).toBe(120)
  run(60, 3.5)
  expect(q.tier.name).toBe('low')
  expect(q.fps).toBe(120)
  run(60, 3.1)
  expect(q.fps).toBe(90)
  run(120, 21)
  expect(q.fps).toBe(120)
  expect(q.tier.name).toBe('low')
  run(120, 21)
  expect(q.tier.name).toBe('standard')
  expect(q.post).toBe(false)
  run(120, 21)
  expect(q.post).toBe(true)
})

test('paused previews, seeks and suspended tabs do not pollute the load window', () => {
  const { q, tick, run, frame } = simulation()
  run(90, 1)
  for (let i = 0; i < 150; i++) expect(tick(99, 0)).toBe(0)
  frame.staticPortrait = false
  expect(tick(20, 0)).toBe(1)
  frame.camera = 0.45
  expect(tick(20, 0)).toBe(1)
  expect(tick(20, 0)).toBe(0)
  for (let i = 0; i < 50; i++) expect(tick(120, i % 2 ? -1000 : 8000)).toBe(1)
  expect(tick(30000)).toBe(1)
  expect(run(144, 4)).toBe(576)
  expect(q.post).toBe(true)
  expect(q.fps).toBe(144)
})

test('reduced motion uses the power-saving cadence without degrading detail', () => {
  const { q, run, frame } = simulation()
  frame.reduced = true
  expect(Math.abs(run(144, 10) - 300)).toBeLessThanOrEqual(1)
  expect(q.post).toBe(true)
  frame.reduced = false
  expect(run(144, 1)).toBe(144)
})
