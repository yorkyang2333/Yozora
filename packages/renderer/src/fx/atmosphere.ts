import { clamp, mod, noise, smooth, TAU } from '../math'
import type { Tier } from '../quality'
import type { Shot } from '../scenes/layout'
import type { Lights } from './lights'

export function stars(out: Lights, s: Shot) {
  const { width: w, height: h, unit, seconds: time, f, map } = s
  const visible = s.sun.stars + (1 - s.sun.stars) * map
  if (!visible) return
  const close = smooth(-5000, -1000, f.t) * smooth(700, 0, f.t)
  const count = Math.round(clamp((w * h) / 3900, 105, 440))
  for (let i = 0; i < count; i++) {
    const id = (i * 29) ^ f.seed
    const u = noise(id),
      v = noise(id + 1)
    const depth = noise(id + 2)
    const x = u * w
    const y = v * h * (0.5 + 0.08 * s.rise + 0.27 * map)
    const energy = 0.5 + 0.5 * Math.sin(time * (0.61 + depth) + id)
    const a = visible * (0.16 + 0.55 * energy) * (u > 0.2 && u < 0.8 && v > 0.29 ? 0.57 : 1)
    const size = 0.48 + depth ** 5 * 1.58
    const tint = i % 5 === 2 ? 0xffdfb2 : 0xb7ccff
    out.add(x, y, size * unit, tint, a * (1 + close), depth > 0.985 ? 0.5 : 0)
    if (depth > 0.975) out.add(x, y, 9 * unit, 0x7a97fb, a * 0.16, -1)
  }
}

function meteor(out: Lights, s: Shot, x: number, y: number, scale: number, a: number, angle: number) {
  const { unit } = s
  const length = Math.min(s.width * 0.13, s.height * 0.16) * scale
  const dx = Math.cos(angle) * length
  const dy = -Math.sin(angle) * length
  out.add(x, y, unit * 0.99, 0x99baff, a * 0.74, 0, dx, dy)
  out.add(x, y, unit * 0.63, 0xffeee3, a * 1.14, 0, dx * 0.31, dy * 0.31)
  out.add(x, y, unit * 2.6, 0xffd4bb, a * 1.1, 0.4)
  out.add(x, y, unit * 8, 0xe2c7ff, a * 0.24, -1)
}

export function meteors(out: Lights, s: Shot, rains: number[]) {
  if (s.f.reduced) return
  const { width: w, height: h, seconds: time, f } = s
  const approaching = f.t >= -120000 && f.t < -15000
  const cycle = approaching ? 2.65 : 8
  const phase = (time - 45688) / cycle + 0.32
  const age = mod(phase, 1)
  const seed = Math.floor(phase) ^ f.seed
  if (age < 0.64) {
    const a = smooth(0, 0.1, age) * smooth(0.64, 0.35, age) * Math.max(s.sun.stars, s.map)
    const x = (0.906 + noise(seed ^ 730) * 0.057 - age * 0.58) * w
    const y = (0.014 + 0.055 * noise(seed ^ 968) + age * 0.35) * h
    meteor(out, s, x, y, 0.8 + age * 0.42, a, 0.4 + 0.15 * noise(seed ^ 123))
  }
  for (const at of rains) {
    const elapsed = (f.now - at) / 1000
    for (let i = 0; i < 32; i++) {
      const key = (at + i * 29) ^ f.seed
      const age = elapsed - noise(key) * 4.5
      if (age < 0 || age >= 2) continue
      const x = (noise(key + 2) * 1.22 - age * 0.18) * w
      const y = (0.03 + noise(key + 3) * 0.17 + age * 0.17) * h
      const scale = 0.4 + noise(key + 1) * 0.82
      meteor(out, s, x, y, scale, smooth(0, 0.22, age) * smooth(2, 1.1, age), 0.48 + 0.13 * noise(key + 5))
    }
  }
}

export function weather(out: Lights, s: Shot, tier: Tier) {
  const { width: w, height: h, unit, seconds: t, f } = s
  if (f.weather === 'clear' || s.map >= 1 || f.reduced) return
  const rain = f.weather === 'rain'
  const n = Math.floor(clamp((w * h) / (rain ? 3200 : 7000), 55, tier.name === 'low' ? 140 : 510))
  const vis = (1 - s.map) * (1 - s.dark * 0.86) * (f.t >= 0 && f.t < 30000 ? 0.32 : 1)
  for (let i = 0; i < n; i++) {
    const id = (i * 31 + 149) ^ f.seed
    const z = noise(id) ** 2
    const q = noise(id + 2)
    const phase = t * (0.7 + q * 0.24) + id
    const wind = (0.45 + z) * (0.48 * Math.sin(t * 0.39) + 0.65 * Math.cos(phase))
    const y = mod(noise(id + 3) + t * (rain ? 0.47 + 0.5 * z : 0.021 + 0.078 * z), 1.06) - 0.03
    const x = mod(q + t * (rain ? -0.085 : 0.004 + z * 0.009) + 0.017 * wind, 1.06) - 0.03
    const alpha = (0.35 + 0.5 * noise(id + 4)) * (0.28 + 0.72 * z) * vis
    if (rain) {
      out.add(
        x * w,
        y * h,
        (0.46 + z * 0.73) * unit,
        0xb1ceff,
        alpha * (0.48 + s.sun.day * 0.14),
        0,
        unit * (1 + z * 3),
        -unit * (6 + z * 21),
      )
    } else {
      const r = unit * (0.78 + z * 2.54)
      if (z > 0.9 && tier.name !== 'low')
        out.add(x * w, y * h, r * 3.5, 0xe0ebff, alpha * 0.25 * s.sun.stars, -1)
      out.add(
        x * w,
        y * h,
        r,
        s.sun.dusk > 0.55 ? 0xffe4d2 : 0xc6d8ff,
        alpha * (0.86 + 0.12 * Math.sin(TAU * t * 0.21 + i)),
        z > 0.96 ? -0.4 : 0,
      )
    }
  }
}
