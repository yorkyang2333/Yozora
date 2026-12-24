import { VirtualClock } from '@yozora/clock'
import type { Scene, Weather } from '@yozora/contracts'

export const duration = 180_000
export const midnight = 120_000
const start = 60_000

export function clampTime(ms: number) {
  return Math.max(0, Math.min(duration, ms))
}

type Binding = { scene?: Scene; weather?: Weather }
type Transport = {
  mode: 'live' | 'paused' | 'playing'
  binding: Binding
}

/** One transport per authenticated workspace. The iframe can be unmounted without losing the playhead. */
export function createTimeline(draft = false, mono?: () => number) {
  const clock = new VirtualClock(0, start - midnight, false, mono)
  const listeners = new Set<() => void>()
  let state: Transport = { mode: draft ? 'paused' : 'live', binding: {} }

  function change(next: Transport) {
    state = next
    listeners.forEach((notify) => notify())
  }

  function position() {
    return clampTime(clock.now() + midnight)
  }

  function seek(ms: number, play = false) {
    const at = clampTime(ms)
    clock.pause()
    clock.seek(at - midnight)
    if (play && at < duration) clock.play()
    change({ ...state, mode: clock.playing ? 'playing' : 'paused' })
  }

  function toggle() {
    if (state.mode === 'live') return seek(start, true)
    const at = position()
    if (at === duration && state.mode !== 'playing') return seek(0, true)
    seek(at, state.mode !== 'playing')
  }

  function stopIfFinished() {
    if (state.mode === 'playing' && position() === duration) seek(duration)
  }

  function leave() {
    if (draft) return
    clock.pause()
    change({ mode: 'live', binding: {} })
  }

  function choose(binding: Binding) {
    if (state.mode !== 'live') change({ ...state, binding: { ...state.binding, ...binding } })
  }

  return {
    draft,
    position,
    seek,
    toggle,
    stopIfFinished,
    leave,
    choose,
    getState: () => state,
    isLive: () => state.mode === 'live',
    subscribe(notify: () => void) {
      listeners.add(notify)
      return () => {
        listeners.delete(notify)
      }
    },
    playback() {
      const t = state.mode === 'live' ? null : position() - midnight
      return { t, playing: t !== null && t < duration - midnight && state.mode === 'playing' }
    },
  }
}
export type Timeline = ReturnType<typeof createTimeline>

type CueType = 'scene' | 'weather' | 'meteor' | 'firework' | 'pin' | 'camera'
export function scheduleCue(type: CueType, now: number) {
  const executeAtMs = Math.ceil(now + 5000)
  const expiresAtMs = executeAtMs + (type === 'firework' || type === 'meteor' ? 3000 : 60000)
  return { executeAtMs, expiresAtMs }
}

export function canSendCue(timeline: Timeline, slot: ReturnType<typeof scheduleCue>, now: number) {
  if (!timeline.isLive()) return 'private'
  return now + 100 > slot.executeAtMs ? 'expired' : 'ready'
}
