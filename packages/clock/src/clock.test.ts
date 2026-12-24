import { describe, expect, test, vi } from 'vitest'
import { baseline, midnight, defaults } from '@yozora/fixtures'
import { snapshot, localChoices, wallDateTime, createClock, estimate, measure, VirtualClock } from './index'
const { event } = defaults

describe('A01–A03 calendar', () => {
  test('exact baseline and stable rounding', () => {
    const s = snapshot(baseline, event)
    expect([s.days, s.hours, s.minutes, s.seconds]).toEqual([7, 3, 18, 32])
    expect(s.eventKey).toBe('ny@' + midnight)
    expect(snapshot(baseline + 0.5, event).remainingSeconds).toBe(s.remainingSeconds)
  })
  test.each([
    [-86400000, 4],
    [-86399999, 3],
    [-3600000, 3],
    [-3599999, 2],
    [-60000, 2],
    [-59999, 1],
    [-1, 1],
    [0, 0],
    [3000, 0],
    [10000, 0],
    [60000, 0],
    [86399999, 0],
    [86400000, 4],
  ])('%i ms has %i fields', (offset, groups) => {
    const s = snapshot(midnight + offset, event)
    expect(s.groups).toBe(groups)
    expect(s.year).toBe(offset < 86400000 ? 2027 : 2028)
  })
  test('Tokyo is already celebrating while Shanghai counts down', () => {
    const tokyo = snapshot(midnight - 3600000, event, 'Asia/Tokyo')
    const shanghai = snapshot(midnight - 3600000, event)
    expect(tokyo.t).toBe(0)
    expect(tokyo.eventKey).not.toBe(shanghai.eventKey)
    expect(shanghai.hours).toBe(1)
    const fixed = { ...event, mode: 'fixed' as const, targetMs: midnight }
    expect(snapshot(midnight - 3600000, fixed, 'Asia/Tokyo').eventKey).toBe(shanghai.eventKey)
    expect(snapshot(midnight + 86400000, fixed).ended).toBe(true)
  })
  test('leap year', () => {
    expect(snapshot(Date.UTC(2028, 6, 2), event, 'UTC').yearProgress).toBe(0.5)
  })
  test('DST gaps, offset selection and invalid dates', () => {
    const zone = 'America/New_York'
    expect(localChoices('2026-03-08T02:30', zone)).toEqual([])
    expect(localChoices('2026-02-30T00:00', zone)).toEqual([])
    const fold = localChoices('2026-11-01T01:30', zone)
    expect(fold.map((c) => c.offset)).toEqual(['-04:00', '-05:00'])
    expect(fold[1].targetMs - fold[0].targetMs).toBe(3600000)
    expect(wallDateTime(fold[0].targetMs, zone)).toBe('2026-11-01T01:30:00')
  })
})

describe('A04–05 network sampling', () => {
  test('independent replay', () => {
    let m = 0
    const a = new VirtualClock(midnight, -12000, true, () => m)
    const b = new VirtualClock(midnight, -60000, false, () => m)
    m += 24000
    expect(a.now()).toBe(midnight + 12000)
    a.pause()
    b.seek(0)
    b.play()
    m += 3000
    expect(a.now()).toBe(midnight + 12000)
    expect(b.now()).toBe(midnight + 3000)
  })
  test('reject invalid samples and quantify uncertainty', () => {
    expect(measure({ m0: 5, m3: 8, s1: 10, s2: 15 })).toBeUndefined()
    expect(measure({ m0: 1, m3: 4000, s1: 50, s2: 51 })).toBeUndefined()
    const samples = [10, 40, 20, 100, 1000].map((rtt, i) => ({
      m0: 0,
      m3: rtt,
      s1: rtt / 2 + i * 60,
      s2: rtt / 2 + i * 60,
    }))
    expect(estimate(samples)).toEqual({ offset: 60, rtt: 20, spread: 120, uncertain: true })
  })
  test.each([-300000, 300000])('device skew %i, smoothing, last-ten lock and holdover', async (skew) => {
    let mono = 0,
      bias = 0,
      fail = false
    const sample = vi.fn(async () => {
      if (fail) throw Error('No connection')
      mono += 4
      const s1 = midnight + mono + bias
      mono += 4
      return { s1, s2: s1 }
    })
    const clock = createClock({ mono: () => mono, wall: () => midnight + mono + skew, sample })
    await clock.sync()
    expect(sample).toHaveBeenCalledTimes(7)
    expect(clock.now()).toBe(midnight + mono)
    bias = 40
    await clock.sync()
    mono += 1000
    expect(clock.now()).toBe(midnight + mono + 10)
    clock.setTarget(midnight + mono + 9000)
    mono += 5000
    expect(clock.now()).toBe(midnight + mono + 10)
    fail = true
    await clock.sync()
    expect(clock.diagnostics().source).toBe('holdover')
    clock.dispose()
  })
  test('static mode never fetches and wakes after paused performance time', async () => {
    const sample = vi.fn()
    let time = baseline
    const clock = createClock({ offline: true, sample, mono: () => 0, wall: () => time })
    clock.start()
    time += 25000
    expect(clock.now()).toBe(baseline + 25000)
    await clock.sync()
    expect(sample).not.toHaveBeenCalled()
    clock.dispose()
  })
})
