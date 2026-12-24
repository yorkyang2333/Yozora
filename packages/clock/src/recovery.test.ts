import { afterEach, describe, expect, test, vi } from 'vitest'
import { defaults, midnight } from '@yozora/fixtures'
import { evaluate } from '@yozora/show'
import { simulate } from '../simulation'
import { createClock, snapshot, wallDateTime } from './index'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('A02 exact boundaries and just-below transitions', () => {
  test.each([
    [-86400000, '1:0:0:0'],
    [-86399999, '24:0:0'],
    [-3600000, '1:0:0'],
    [-3599999, '60:0'],
    [-60000, '1:0'],
    [-59999, '60'],
    [-10000, '10'],
    [-1000, '1'],
    [-0.001, '1'],
    [0, ''],
    [3000, ''],
    [10000, ''],
    [60000, ''],
    [86399999, ''],
    [86400000, '364:0:0:0'],
  ])('%i ms displays %s', (t, expected) => {
    const s = snapshot(midnight + t, defaults.event)
    const fields = [s.days, s.hours, s.minutes, s.seconds]
    expect(fields.slice(4 - s.groups).join(':')).toBe(expected)
    expect(s.yearProgress).toBeGreaterThanOrEqual(0)
    expect(s.yearProgress).toBeLessThan(1)
  })
})

describe('A03 annual and fixed events in multiple IANA zones', () => {
  test.each([
    ['Pacific/Kiritimati', '2026-12-31T10:00:00Z'],
    ['Pacific/Chatham', '2026-12-31T10:15:00Z'],
    ['Asia/Kathmandu', '2026-12-31T18:15:00Z'],
    ['America/St_Johns', '2027-01-01T03:30:00Z'],
    ['Pacific/Pago_Pago', '2027-01-01T11:00:00Z'],
  ])('%s changes targets only after the celebration ends', (zone, utc) => {
    const target = Date.parse(utc)
    expect(wallDateTime(target, zone)).toBe('2027-01-01T00:00:00')
    for (const offset of [-1, 0, 1, 86399999]) {
      const s = snapshot(target + offset, defaults.event, zone)
      expect(s.eventKey).toBe('ny@' + target)
      expect(s.t).toBe(offset)
      expect(s.year).toBe(2027)
    }
    expect(snapshot(target + 86400000, defaults.event, zone).year).toBe(2028)
  })
  test('changing zones in either direction changes annual channel but never a fixed event key', () => {
    const now = midnight - 3599990
    const zones = ['Asia/Tokyo', 'Asia/Shanghai', 'Asia/Tokyo']
    expect(zones.map((zone) => evaluate(snapshot(now, defaults.event, zone)).phase)).toEqual([
      'burst',
      'lights',
      'burst',
    ])
    const fixed = { ...defaults.event, id: 'fixed', mode: 'fixed' as const, targetMs: midnight }
    expect(new Set(zones.map((zone) => snapshot(now, fixed, zone).eventKey)).size).toBe(1)
    expect(snapshot(midnight + 86400000, fixed).ended).toBe(true)
  })
})

describe('A04 offline and background recovery', () => {
  test.each([false, true])(
    'T−15 offline, T−5 hidden and T+12 foreground, performance timer paused=%s',
    async (paused) => {
      const page = new EventTarget()
      const doc = Object.assign(new EventTarget(), { hidden: false })
      const network = { onLine: true }
      vi.stubGlobal('window', page)
      vi.stubGlobal('document', doc)
      vi.stubGlobal('navigator', network)
      let elapsed = 0,
        mono = 0
      const reference = () => midnight - 15000 + elapsed
      const sample = vi.fn(async () => {
        if (!network.onLine) throw Error('Network offline')
        return { s1: reference(), s2: reference() }
      })
      const clock = createClock({ wall: () => reference() + 300000, mono: () => mono, sample })
      try {
        clock.start()
        await clock.sync()
        clock.setTarget(midnight)
        expect(clock.now()).toBe(reference())
        network.onLine = false
        page.dispatchEvent(new Event('offline'))
        expect(clock.diagnostics().source).toBe('holdover')
        elapsed += 10000
        mono += 10000
        expect(evaluate(snapshot(clock.now(), defaults.event)).digits).toBe('5')
        doc.hidden = true
        doc.dispatchEvent(new Event('visibilitychange'))
        elapsed += 17000
        if (!paused) mono += 17000
        doc.hidden = false
        doc.dispatchEvent(new Event('visibilitychange'))
        await clock.sync()
        expect(evaluate(snapshot(clock.now(), defaults.event))).toMatchObject({
          phase: 'year',
          t: 12000,
          happy: true,
        })
        expect(clock.diagnostics().source).toBe('holdover')
        network.onLine = true
        page.dispatchEvent(new Event('online'))
        await clock.sync()
        expect(clock.diagnostics().source).toBe('server')
        expect(clock.now()).toBe(reference())
      } finally {
        clock.dispose()
      }
      const count = sample.mock.calls.length
      page.dispatchEvent(new Event('pageshow'))
      expect(sample).toHaveBeenCalledTimes(count)
    },
  )
  test('samples crossing a sleep or wall-clock adjustment cannot anchor a new mapping', async () => {
    let elapsed = 0
    const clock = createClock({
      mono: () => 0,
      wall: () => midnight + elapsed,
      sample: async () => {
        elapsed += 10000
        return { s1: midnight, s2: midnight }
      },
    })
    await clock.sync()
    expect(clock.diagnostics().source).toBe('device')
    clock.dispose()
  })
  test('negative resynchronization during final countdown never replays an earlier number', async () => {
    let elapsed = 0,
      offset = 0
    const clock = createClock({
      mono: () => elapsed,
      wall: () => midnight - 5000 + elapsed,
      sample: async () => {
        const now = midnight - 5000 + elapsed + offset
        return { s1: now, s2: now }
      },
    })
    clock.setTarget(midnight)
    await clock.sync()
    const first = clock.now()
    elapsed += 20
    offset = -600
    await clock.sync()
    expect(clock.now()).toBeGreaterThanOrEqual(first)
    elapsed += 1000
    expect(clock.now()).toBe(first + 420)
    clock.dispose()
  })
})

describe('A05 offset, jitter and asymmetric delay', () => {
  test.each([-300000, 300000])(
    'measures against a mathematical reference for %i ms device skew',
    async (skew) => {
      const normal = await simulate(skew, false)
      const asymmetric = await simulate(skew, true)
      expect(normal.trials).toBe(60)
      expect(normal.p95).toBeLessThanOrEqual(50)
      expect(asymmetric.p50).toBeGreaterThan(50)
      expect(asymmetric.uncertain).toBe(asymmetric.trials)
    },
  )
  test('samples at startup, T−120, T−20 and regular jittered intervals', async () => {
    vi.useFakeTimers()
    let elapsed = 0
    const reference = () => midnight - 121000 + elapsed
    const sample = vi.fn(async () => ({ s1: reference(), s2: reference() }))
    const clock = createClock({ wall: reference, mono: () => elapsed, sample })
    clock.setTarget(midnight)
    clock.start()
    await clock.sync()
    expect(sample).toHaveBeenCalledTimes(7)
    for (const t of [1000, 101000]) {
      elapsed = t
      clock.now()
      await vi.advanceTimersByTimeAsync(1)
    }
    expect(sample).toHaveBeenCalledTimes(21)
    await vi.advanceTimersByTimeAsync(66000)
    expect(sample).toHaveBeenCalledTimes(28)
    clock.dispose()
    await vi.advanceTimersByTimeAsync(66000)
    expect(sample).toHaveBeenCalledTimes(28)
  })
})

test('a late first synchronization replaces even a device clock five minutes ahead', async () => {
  const clock = createClock({
    mono: () => 0,
    wall: () => midnight + 300000,
    sample: async () => ({ s1: midnight, s2: midnight }),
  })
  expect(clock.now()).toBe(midnight + 300000)
  await clock.sync()
  expect(clock.now()).toBe(midnight)
  clock.dispose()
})

test('a batch interrupted after three valid readings cannot overwrite offline status', async () => {
  const page = new EventTarget()
  const doc = Object.assign(new EventTarget(), { hidden: false })
  vi.stubGlobal('window', page)
  vi.stubGlobal('document', doc)
  let attempts = 0
  const sample = async () => {
    attempts++
    if (attempts === 11) page.dispatchEvent(new Event('offline'))
    return { s1: midnight, s2: midnight }
  }
  const clock = createClock({ mono: () => 0, wall: () => midnight, sample })
  try {
    clock.start()
    await clock.sync()
    expect(clock.diagnostics().source).toBe('server')
    await clock.sync()
    expect(clock.diagnostics().source).toBe('holdover')
    page.dispatchEvent(new Event('online'))
    await clock.sync()
    expect(clock.diagnostics().source).toBe('server')
  } finally {
    clock.dispose()
  }
})
