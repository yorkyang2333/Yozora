import type { Firework, Shape } from '@yozora/contracts'
import { pixels } from './pixel'
import { clamp, mix, noise, smooth, TAU } from '../math'
import type { Tier } from '../quality'
import type { Shot } from '../scenes/layout'
import type { Lights } from './lights'

const hues: Record<string, number> = {
  gold: 0xffb668,
  blue: 0x8bbcff,
  ice: 0x88baff,
  pink: 0xff8397,
  rose: 0xff727d,
  violet: 0xc2a7ff,
  purple: 0xcba4ff,
  white: 0xffefd7,
  red: 0xff575a,
  green: 0x7bfec3,
}

export function tint(name: string) {
  if (/^#[\da-f]{6}$/i.test(name)) return Number.parseInt(name.slice(1), 16)
  return Object.hasOwn(hues, name) ? hues[name] : hues.gold
}

type Shell = Firework & { at: number; choreographed: boolean }
type Cue = [number, number, number, number, Shape, string]

// The launch cue precedes each detonation, so even a late join sees the right trail age.
const cues: Cue[] = [
  [0, 0.5, 0.335, 1, 'chrysanthemum', 'gold'],
  [2750, 0.141, 0.286, 0.71, 'willow', 'ice'],
  [3110, 0.883, 0.285, 0.67, 'chrysanthemum', 'pink'],
  [4450, 0.178, 0.211, 0.87, 'willow', 'gold'],
  [4980, 0.948, 0.37, 0.36, 'chrysanthemum', 'violet'],
  [5650, 0.802, 0.34, 0.48, 'chrysanthemum', 'ice'],
  [6030, 0.12, 0.45, 0.58, 'chrysanthemum', 'rose'],
  [7240, 0.232, 0.313, 0.56, 'chrysanthemum', 'gold'],
  [7980, 0.096, 0.456, 0.33, 'chrysanthemum', 'ice'],
  [8540, 0.889, 0.163, 1, 'willow', 'gold'],
  [8800, 0.138, 0.246, 0.67, 'chrysanthemum', 'violet'],
  [9110, 0.205, 0.202, 0.31, 'chrysanthemum', 'gold'],
  [9120, 0.914, 0.365, 0.46, 'chrysanthemum', 'violet'],
  [9430, 0.14, 0.425, 0.29, 'chrysanthemum', 'rose'],
  [9610, 0.217, 0.36, 0.22, 'chrysanthemum', 'ice'],
  [10270, 0.825, 0.438, 0.27, 'chrysanthemum', 'rose'],
  [10630, 0.932, 0.22, 0.56, 'willow', 'gold'],
  [10810, 0.123, 0.175, 0.75, 'willow', 'gold'],
  [11180, 0.865, 0.352, 0.4, 'chrysanthemum', 'ice'],
  [11500, 0.164, 0.43, 0.43, 'chrysanthemum', 'violet'],
  [11770, 0.241, 0.313, 0.29, 'chrysanthemum', 'ice'],
  [12310, 0.89, 0.292, 0.81, 'willow', 'violet'],
  [12910, 0.113, 0.29, 0.58, 'chrysanthemum', 'rose'],
  [13450, 0.82, 0.362, 0.33, 'chrysanthemum', 'gold'],
  [14000, 0.18, 0.185, 0.91, 'willow', 'gold'],
  [14560, 0.932, 0.43, 0.37, 'chrysanthemum', 'rose'],
  [15010, 0.125, 0.389, 0.41, 'chrysanthemum', 'ice'],
  [15500, 0.826, 0.158, 0.62, 'chrysanthemum', 'violet'],
  [15980, 0.928, 0.23, 0.68, 'willow', 'gold'],
  [16380, 0.215, 0.338, 0.39, 'chrysanthemum', 'violet'],
  [17030, 0.152, 0.161, 0.76, 'willow', 'ice'],
  [17600, 0.843, 0.401, 0.51, 'chrysanthemum', 'ice'],
  [18100, 0.115, 0.417, 0.41, 'chrysanthemum', 'rose'],
  [18830, 0.886, 0.18, 0.9, 'willow', 'gold'],
  [19280, 0.236, 0.285, 0.54, 'chrysanthemum', 'violet'],
  [20050, 0.142, 0.28, 0.77, 'heart', 'rose'],
  [20540, 0.857, 0.266, 0.79, 'star', 'gold'],
  [21810, 0.174, 0.295, 0.68, 'star', 'ice'],
  [22330, 0.881, 0.242, 0.63, 'heart', 'pink'],
  [23130, 0.842, 0.424, 0.45, 'willow', 'violet'],
  [23880, 0.125, 0.18, 0.77, 'willow', 'gold'],
  [24400, 0.204, 0.412, 0.53, 'heart', 'rose'],
  [25000, 0.845, 0.258, 0.86, 'star', 'ice'],
  [26110, 0.113, 0.282, 0.7, 'star', 'gold'],
  [27060, 0.932, 0.316, 0.47, 'heart', 'rose'],
  [27460, 0.172, 0.302, 0.62, 'chrysanthemum', 'violet'],
  [28300, 0.871, 0.18, 0.92, 'willow', 'gold'],
  [28520, 0.123, 0.241, 0.76, 'willow', 'gold'],
  [29850, 0.785, 0.392, 0.43, 'chrysanthemum', 'ice'],
]

function lifetime(shape: Shape) {
  return shape === 'willow' ? 3270 : 2210
}

export class Pyrotechnics {
  private interactive: Shell[] = []

  fire(fw: Firework, now: number) {
    if (this.interactive.length >= 32) this.interactive.shift()
    if (!Number.isFinite(now)) return
    this.interactive.push({
      x: Number.isFinite(fw.x) ? clamp(fw.x) : 0.37,
      y: Number.isFinite(fw.y) ? clamp(fw.y, 0, 0.57) : 0.27,
      power: Number.isFinite(fw.power) ? clamp(fw.power) : 0.76,
      shape: fw.shape ?? 'chrysanthemum',
      color: fw.color ?? 'gold',
      seed: Number.isFinite(fw.seed) ? fw.seed : now | 0,
      at: now + 590,
      choreographed: false,
    })
  }

  clear() {
    this.interactive = []
  }

  draw(out: Lights, s: Shot, tier: Tier) {
    const { f } = s
    while (this.interactive.length && f.now - this.interactive[0].at > 4000) this.interactive.shift()
    if (f.reduced || s.map === 1) return []
    const active: Shell[] = []
    if (f.t >= 0 && f.t < 33000) {
      for (let i = 0; i < cues.length; i++) {
        const [at, x, y, power, shape, color] = cues[i]
        if (f.t - at < -880 || f.t - at > lifetime(shape)) continue
        const age = f.t - at
        const side = s.width < s.height && at !== 0
        const cx = side ? (x < 0.5 ? x * 0.7 : 1 - (1 - x) * 0.7) : x
        const cy = side ? y * 0.81 - 0.03 : y
        active.push({
          x: cx,
          y: cy,
          at: f.now - age,
          power,
          shape,
          color,
          seed: f.seed ^ (i * 311),
          choreographed: true,
        })
      }
      if (active.length > tier.shells) {
        const score = (sh: Shell) =>
          sh.power * (f.now < sh.at ? 0.24 : 1) * (1 - smooth(1050, lifetime(sh.shape), f.now - sh.at))
        active.sort((a, b) => score(b) - score(a))
        // Always keep a visible burst on each side when reducing shell count.
        const primary = active[0]
        const companion = active.findIndex(
          (shell, i) => i > 0 && f.now >= shell.at && (shell.x - 0.5) * (primary.x - 0.5) < 0,
        )
        if (companion >= tier.shells) active[tier.shells - 1] = active[companion]
        active.length = tier.shells
      }
    }
    for (let i = this.interactive.length - 1; i >= 0 && active.length < tier.shells; i--) {
      const shell = this.interactive[i]
      if (f.now - shell.at < lifetime(shell.shape) && f.now - shell.at >= -590) active.push(shell)
    }
    const total = active.reduce((n, sh) => n + 0.32 + sh.power, 0)
    const available = out.limit - out.count
    const reflections: Array<[number, number, number, number]> = []
    for (const shell of active) {
      const n = Math.floor((available * (0.32 + shell.power)) / total)
      const age = (s.f.now - shell.at) / 1000
      if (age < 0) launch(out, s, shell, age)
      else {
        const light = (0.35 + 0.65 * shell.power) * Math.exp(-age * 1.85)
        reflections.push([shell.x, shell.y, tint(shell.color), light])
        if (shell.color === 'pixel') pixels(out, s, shell, age)
        else bloom(out, s, shell, age, n)
      }
    }
    return reflections
  }
}

function launch(out: Lights, s: Shot, shell: Shell, age: number) {
  const { width: w, height: h, unit } = s
  const duration = shell.choreographed ? 0.88 : 0.59
  const u = clamp(1 + age / duration)
  const center = shell.x * w
  const bottom = h * (0.555 + 0.078 * s.rise)
  const dx = (noise(shell.seed + 89) - 0.5) * w * 0.07
  const top = h * shell.y
  for (let i = 0; i < 25; i++) {
    const p = u - i * 0.018
    if (p <= 0) break
    const x = center + dx * (1 - p)
    const y = mix(bottom, top, 1.46 * p - 0.46 * p * p)
    const a = 1 - i / 25
    out.add(
      x,
      y,
      (i === 0 ? 2.3 : 0.97) * unit,
      0xffbd77,
      a * 1.48,
      i === 0 ? 0.62 : 0,
      dx * 0.019,
      (bottom - top) * 0.019 * (1.46 - 0.92 * p),
    )
    if (i === 0) out.add(x, y, 8 * unit, 0xffc380, 0.71, -1)
    if (i % 2 === 0) out.add(x + unit * (noise(i + shell.seed) - 0.5) * 8, y, unit * 0.94, 0xffdca8, a * 0.74)
  }
}

function bloom(out: Lights, s: Shot, shell: Shell, age: number, budget: number) {
  const { width: w, height: h, unit } = s
  const { shape, power, seed } = shell
  const willow = shape === 'willow'
  const stencil = shape === 'heart' || shape === 'star'
  const tintRgb = tint(shell.color)
  const main = shell.choreographed && shell.x === 0.5
  const x0 = shell.x * w
  const y0 = shell.y * h
  const r = Math.min(h, w * 1.08) * (main ? 0.345 : 0.034 + power * (willow ? 0.19 : 0.166))
  const burn = (1 - smooth(willow ? 1.12 : 0.77, lifetime(shape) / 1000, age)) * (1 - s.map)
  const flash = Math.exp(-age * 7)
  out.add(x0, y0, r * 0.79, tintRgb, (0.24 + flash * 0.36) * burn, -1)
  out.add(x0, y0, r * 0.155, tintRgb, flash * 1.24, -1)
  out.add(x0, y0, r * 0.042, 0xfff6da, flash * 1.84, 1.22)
  const segments = willow ? (budget > 740 ? 14 : 9) : stencil ? 2 : 5
  const n = Math.min(willow ? 116 : stencil ? 200 : 125, Math.floor((budget - 3) / (segments + 2)))
  const max = willow ? 1.28 : stencil ? 0.08 : 1.16
  const tail = Math.min(age, max)
  for (let i = 0; i < n; i++) {
    const base = seed + 19 * i
    const flicker = noise(base + 3)
    const u = noise(base + 4)
    const rr = noise(base + 5)
    const z = noise(base + 6)
    // Golden-angle indexing keeps surviving sparks in place if another shell consumes budget.
    const a = TAU * ((i * 0.61803398875 + u * 0.004) % 1)
    const dx = Math.cos(a),
      dy = Math.sin(a)
    const glow = 0.44 + 0.56 * noise(base + 7)
    const energy = (stencil ? 1 : 0.73 + 0.27 * Math.sin(flicker * 6 + age * (9 + z * 12))) * burn
    const bright = rr > 0.9 ? 0xffe8cb : tintRgb
    const rad = unit * (0.62 + 0.66 * flicker + 0.31 * power)
    const mass = willow ? 0.29 + 0.17 * u : stencil ? 0.069 : 0.109 + 0.053 * z
    const drag = willow ? 1.95 : stencil ? 4.1 : 2.65
    const size = r * (willow ? 0.91 + 0.26 * rr : 0.91 + 0.22 * rr) * (stencil ? 1 : Math.sqrt(1 - z * z))
    let vx = dx * size
    let vy = dy * size
    if (shape === 'heart') {
      vx = size * dy * dy * dy
      vy = (-size * (13 * dx - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a))) / 16
    } else if (shape === 'star') {
      const edge = (a / TAU) * 10
      const k = Math.floor(edge)
      const ra = k % 2 === 0 ? 1 : 0.43
      const rb = 1.43 - ra
      const angle = (k * TAU) / 10
      vx = size * mix(ra * Math.sin(angle), rb * Math.sin(angle + TAU / 10), edge - k)
      vy = -size * mix(ra * Math.cos(angle), rb * Math.cos(angle + TAU / 10), edge - k)
    }
    let x = 0,
      y = 0
    for (let j = 0; j <= segments; j++) {
      const u = j / segments
      const t = age - u * tail
      const pos = 1 - Math.exp(-drag * t)
      const tx = x0 + vx * pos
      const ty = y0 + vy * pos + r * mass * t * t
      if (j === 0) {
        out.add(tx, ty, rad * 1.46, bright, energy * (0.87 + flicker), i % 17 === 0 ? 0.46 : 0)
        out.add(tx, ty, rad * 4.9, tintRgb, energy * 0.129, -1)
      } else {
        const glitter = willow ? 0.69 + 0.6 * noise(base + 9 + j + ((age * 21) | 0)) : 1
        out.add(
          x,
          y,
          rad * (willow ? 1.43 : 1.17),
          tintRgb,
          energy * glow * (willow ? 1.12 + 0.54 * u : 2.01 - u * 1.47) * glitter,
          willow ? -2 : 0,
          tx - x,
          ty - y,
        )
      }
      x = tx
      y = ty
    }
  }
}
