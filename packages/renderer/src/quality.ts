import type { Quality, RenderFrame } from '@yozora/contracts'
import { clamp } from './math'

export const tiers = [
  { name: 'low', dpr: 1, particles: 3000, shells: 3, sky: 0.55 },
  { name: 'standard', dpr: 1.5, particles: 12000, shells: 6, sky: 0.8 },
  { name: 'high', dpr: 2, particles: 30000, shells: 10, sky: 1 },
  { name: 'ultra', dpr: 3, particles: 60000, shells: 16, sky: 1 },
] as const

export type Tier = (typeof tiers)[number]

const rates = [30, 60, 90, 120, 144] as const
const manual = { low: 30, standard: 60, high: 60, ultra: 144 }

export class AdaptiveQuality {
  private level = 1
  private auto = true
  private previous?: number
  private sum = 0
  private count = 0
  private slow = 0
  private good = 0
  private fallback = false
  private simple = false
  private refresh = 1
  private limit?: number
  private deadline?: number

  get tier() {
    return tiers[this.level]
  }
  get post() {
    return this.level > 0 && !this.simple
  }
  get fps() {
    if (!this.auto || this.fallback) return manual[this.tier.name]
    return rates[this.limit ?? this.refresh]
  }

  set(name: Quality, fallback: boolean) {
    this.auto = name === 'auto'
    this.fallback = fallback
    this.level = fallback
      ? 0
      : this.auto
        ? 1
        : Math.max(
            0,
            tiers.findIndex((t) => t.name === name),
          )
    this.simple = false
    this.limit = undefined
    this.reset()
  }

  private reset() {
    this.previous = this.deadline = undefined
    this.sum = this.count = this.slow = this.good = 0
    this.refresh = 1
  }

  // Sample every live browser callback, including intentionally skipped draws.
  // A full half-second of samples filters timestamp rounding and short jitters.
  measure(stamp: number) {
    if (!this.auto || this.fallback) return
    const dt = stamp - (this.previous ?? stamp)
    if (dt < 0 || dt > 350) this.reset()
    this.previous = stamp
    if (dt <= 0 || dt > 350) return
    this.sum += dt
    ++this.count
    if (this.sum < 500) return
    const hz = (1000 * this.count) / this.sum
    const detected = hz >= 132 ? 4 : hz >= 105 ? 3 : hz >= 75 ? 2 : 1
    this.refresh = Math.max(this.refresh, detected)
    const over = hz < this.fps / 1.25
    this.slow = over ? this.slow + this.sum : 0
    this.good = over ? 0 : this.good + this.sum
    this.sum = this.count = 0
    if (this.slow >= 3000) {
      if (!this.simple) this.simple = true
      else if (this.level > 0) this.level--
      else this.limit = Math.max(0, (this.limit ?? this.refresh) - 1)
      this.slow = 0
    } else if (this.good >= 20000) {
      if (this.limit !== undefined) {
        this.limit = this.limit + 1 >= this.refresh ? undefined : this.limit + 1
      } else if (this.level < 1) this.level++
      else this.simple = false
      this.good = 0
    }
  }

  shouldDraw(f: RenderFrame, prev: RenderFrame | undefined, dirty: boolean, stamp: number) {
    const dt = prev ? f.now - prev.now : Infinity
    const paused = prev && !dt && f.t === prev.t
    const seek = !prev || dt < 0 || dt > 500 || (!dt && f.t !== prev.t) || Math.abs(f.t - prev.t - dt) > 100
    if (paused || seek) this.reset()
    else this.measure(stamp)
    const changed =
      dirty ||
      !prev ||
      seek ||
      f.digits !== prev.digits ||
      f.map !== prev.map ||
      f.reduced !== prev.reduced ||
      f.character !== prev.character ||
      f.staticPortrait !== prev.staticPortrait ||
      f.seed !== prev.seed ||
      f.year !== prev.year ||
      f.snowAt !== prev.snowAt ||
      f.weather !== prev.weather ||
      (f.hour === undefined) !== (prev.hour === undefined) ||
      Math.abs((f.hour ?? 0) - (prev.hour ?? 0)) > 1 / 3600
    if (paused) return changed || f.camera !== prev.camera || f.flash !== prev.flash || f.hour !== prev.hour

    // Auto follows the browser at native cadence until sustained overload has
    // already exhausted the cheaper detail reductions. For a cap, carry the
    // fractional deadline forward so 144 Hz can still average 60 or 30 fps.
    if (this.auto && !this.fallback && this.limit === undefined && !f.reduced) return true
    const interval = 1000 / (f.reduced ? 30 : this.fps)
    if (changed || this.deadline === undefined || f.now - this.deadline > interval) {
      this.deadline = f.now + interval
      return true
    }
    if (f.now < this.deadline - 0.75) {
      return f.t >= -10000 && f.t < 30000 && Math.floor(f.t / 1000) !== Math.floor(prev.t / 1000)
    }
    this.deadline += interval
    return true
  }

  density(width: number, height: number, device: number) {
    const limit = this.level >= 2 ? 8_400_000 : 4_200_000
    return Math.min(clamp(device, 0.25, this.tier.dpr), Math.sqrt(limit / Math.max(1, width * height)))
  }
}
