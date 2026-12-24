import { describe, expect, test, vi } from 'vitest'
import { canSendCue, createTimeline, duration, midnight, scheduleCue } from './timeline'

describe('A08 private rehearsal', () => {
  test('playback pauses exactly at T+60 even after a late frame and a page change', () => {
    let mono = 0
    const timeline = createTimeline(false, () => mono)
    const changed = vi.fn()
    const detach = timeline.subscribe(changed)
    expect(timeline.playback()).toEqual({ t: null, playing: false })
    timeline.toggle()
    expect(timeline.playback()).toEqual({ t: -60_000, playing: true })
    timeline.choose({ scene: 'coast' })
    timeline.choose({ weather: 'rain' })
    mono = 119_999
    expect(timeline.playback()).toEqual({ t: 59_999, playing: true })
    detach()
    mono += 45_000
    // An iframe mounting after playback must never receive a live or overrun frame.
    expect(timeline.playback()).toEqual({ t: 60_000, playing: false })
    timeline.stopIfFinished()
    expect(changed).toHaveBeenCalledTimes(3)
    expect(timeline.getState()).toEqual({ mode: 'paused', binding: { scene: 'coast', weather: 'rain' } })
    expect(timeline.position()).toBe(duration)
    expect(timeline.isLive()).toBe(false)
    mono += 5000
    expect(timeline.position()).toBe(duration)
    timeline.toggle()
    expect(timeline.playback()).toEqual({ t: -midnight, playing: true })
    expect(timeline.isLive()).toBe(false)
    timeline.leave()
    expect(timeline.getState()).toEqual({ mode: 'live', binding: {} })
    expect(timeline.playback()).toEqual({ t: null, playing: false })
  })

  test('manual seeking clamps and freezes the playhead while leaving the draft isolated', () => {
    let mono = 1000
    const timeline = createTimeline(false, () => mono)
    const draft = createTimeline(true, () => mono)
    timeline.seek(-5)
    expect(timeline.playback()).toEqual({ t: -120_000, playing: false })
    timeline.seek(120_000)
    expect(timeline.playback()).toEqual({ t: 0, playing: false })
    timeline.seek(180_000)
    expect(timeline.getState().mode).toBe('paused')
    timeline.seek(200_000, true)
    expect(timeline.playback()).toEqual({ t: 60_000, playing: false })
    timeline.seek(179_900, true)
    mono += 65
    timeline.toggle()
    mono += 500
    expect(timeline.position()).toBe(179_965)
    expect(timeline.isLive()).toBe(false)
    expect(draft.playback()).toEqual({ t: -60_000, playing: false })
    draft.leave()
    expect(draft.isLive()).toBe(false)
    timeline.leave()
    expect(timeline.isLive()).toBe(true)
  })

  test('a pending live cue is blocked in every private state and needs a fresh execution slot after expiry', () => {
    const timeline = createTimeline(false, () => 0)
    const slot = scheduleCue('firework', 1000.5)
    expect(slot).toEqual({ executeAtMs: 6001, expiresAtMs: 9001 })
    expect(canSendCue(timeline, slot, 1800)).toBe('ready')
    timeline.toggle()
    expect(canSendCue(timeline, slot, 2100)).toBe('private')
    timeline.seek(duration)
    expect(canSendCue(timeline, slot, 2500)).toBe('private')
    expect(canSendCue(timeline, slot, 8000)).toBe('private')
    timeline.leave()
    expect(canSendCue(timeline, slot, 5950)).toBe('expired')
    const next = scheduleCue('firework', 8000)
    expect(canSendCue(timeline, next, 8000)).toBe('ready')
    expect(next.executeAtMs).toBe(13_000)
    for (const type of ['camera', 'scene', 'weather', 'pin'] as const) {
      const { executeAtMs, expiresAtMs } = scheduleCue(type, 1000)
      expect(expiresAtMs - executeAtMs).toBe(60_000)
    }
  })
})
