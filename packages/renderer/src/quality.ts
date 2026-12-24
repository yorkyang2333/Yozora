import type { Quality } from '@yozora/contracts'
import { clamp } from './math'

export const tiers = [
  { name: 'low', dpr: 1, particles: 3000, shells: 3, sky: 0.55, fps: 30 },
  { name: 'standard', dpr: 1.5, particles: 12000, shells: 6, sky: 0.8, fps: 60 },
  { name: 'high', dpr: 2, particles: 30000, shells: 10, sky: 1, fps: 60 },
  { name: 'ultra', dpr: 3, particles: 60000, shells: 16, sky: 1, fps: 120 },
] as const

export type Tier = (typeof tiers)[number]

export class AdaptiveQuality {
  private level = 1
  private auto = true
  private previous = 0
  private sum = 0
  private count = 0
  private slow = 0
  private good = 0
  private fallback = false
  private simple = false

  get tier() {
    return tiers[this.level]
  }
  get post() {
    return this.level > 0 && !this.simple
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
    this.previous = this.sum = this.count = this.slow = this.good = 0
  }

  measure(stamp: number) {
    const dt = stamp - this.previous
    this.previous = stamp
    if (!this.auto || this.fallback || dt <= 0 || dt > 350) return
    this.sum += dt
    ++this.count
    if (this.sum < 500) return
    const over = this.sum / this.count > 1250 / this.tier.fps
    this.slow = over ? this.slow + this.sum : 0
    this.good = over ? 0 : this.good + this.sum
    this.sum = this.count = 0
    if (this.slow >= 3000) {
      if (this.simple) this.level = Math.max(0, this.level - 1)
      this.simple = true
      this.slow = 0
    } else if (this.good >= 20000) {
      if (this.level < 1) this.level++
      else this.simple = false
      this.good = 0
    }
  }

  density(width: number, height: number, device: number) {
    const limit = this.level >= 2 ? 8_400_000 : 4_200_000
    return Math.min(clamp(device, 0.25, this.tier.dpr), Math.sqrt(limit / Math.max(1, width * height)))
  }
}
