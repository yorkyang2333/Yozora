import { paths } from '../../../contracts/src/digits'
import { clamp, mix, noise, sequence, smooth, TAU } from '../math'
import type { Tier } from '../quality'
import type { Shot } from '../scenes/layout'
import type { Lights } from './lights'

const palette = [0xffa25c, 0xffbe86, 0xffefdc, 0xffc078, 0xffd198, 0xfff6ee, 0xffd59c]
const stride = 7

export function glyph(s: Shot) {
  const t = s.f.t
  if (t < -10000 || t >= 30000 || s.map === 1) return ''
  return t >= 0 ? String(s.f.year) : String(Math.ceil(-t / 1000))
}

const coordinates = new Map<string, Uint16Array>()
function samplePath(text: string) {
  let cached = coordinates.get(text)
  if (cached) return cached
  const canvas = document.createElement('canvas')
  const w = (canvas.width = 82 * text.length)
  canvas.height = 100
  const c = canvas.getContext('2d', { willReadFrequently: true })!
  for (const char of text) {
    if (paths[char]) c.fill(new Path2D(paths[char]), 'evenodd')
    c.translate(82, 0)
  }
  const pixels = c.getImageData(0, 0, w, 100).data
  const points: number[] = []
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue
    points.push((i / 4) % w, Math.floor(i / 4 / w))
  }
  cached = new Uint16Array(points)
  if (coordinates.size > 18) coordinates.clear()
  coordinates.set(text, cached)
  return cached
}

// The low-frequency halo is rasterized just once for the current year, separately from
// the animated particle pool. Keep fine golden grains even on the 3,000-particle tier.
function yearHalo(text: string, seed: number) {
  const surface = document.createElement('canvas')
  const w = (surface.width = 1230)
  const h = (surface.height = 510)
  const c = surface.getContext('2d')!
  const random = sequence(seed ^ (Number(text) * 439))
  const points = samplePath(text)
  c.save()
  c.translate(w / 2, h / 2)
  c.transform(3.195, 0, -0.63261, 3, 0, 0)
  c.translate(-(text.length * 82 - 6) / 2, -50)
  c.shadowColor = '#ff9136'
  c.shadowBlur = 29
  c.fillStyle = '#ffa33b'
  c.globalAlpha = 0.24
  for (const d of text) {
    c.fill(new Path2D(paths[d]), 'evenodd')
    c.translate(82, 0)
  }
  c.restore()
  c.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 17500; i++) {
    const p = Math.floor(random() * points.length * 0.5) * 2
    const y = points[p + 1] + random() - 50
    const x = points[p] + random() - (text.length * 82 - 6) / 2 - y * 0.198
    const size = 0.66 + random() ** 2 * 1.6
    const spread = 2.9 + random() ** 5 * 96
    const px = w * 0.5 + x * 3.195 + (random() - 0.5) * spread,
      py = h * 0.5 + y * 3 + (random() - 0.5) * spread
    c.globalAlpha = (0.36 + 0.63 * random()) * (1 - 0.006 * spread)
    c.fillStyle = i % 3 ? '#ffb054' : '#fff7dc'
    c.fillRect(px, py, size, size)
  }
  return surface
}

function particleCount(tier: Tier, year: boolean) {
  return Math.round(Math.min(tier.particles * (year ? 0.349 : 0.7), year ? 8400 : 8000))
}

// A single stable assignment per character lets replay seek directly to any instant.
export class ParticleType {
  private key = ''
  private halo?: HTMLCanvasElement
  private haloKey = ''
  private anchors = new Float32Array()

  private prepared = new Map<string, Float32Array<ArrayBuffer>>()
  private warmed = ''

  // Populate one digit per frame, outside the last ten seconds. Replays and
  // late arrivals can still compute any missing assignment on demand.
  warm(year: number, seed: number, tier: Tier) {
    const id = [year, seed, tier.name].join(':')
    if (this.warmed !== id) {
      this.warmed = id
      this.prepared.clear()
    }
    if (this.prepared.size === 11) return
    const isYear = this.prepared.size === 0
    const text = isYear ? String(year) : String(11 - this.prepared.size)
    const count = particleCount(tier, isYear)
    this.assign(text, count, seed)
    this.prepared.set(this.key, this.anchors)
    if (isYear) {
      this.halo = yearHalo(text, seed)
      this.haloKey = text + ':' + seed
    }
  }

  private assign(text: string, count: number, seed: number) {
    const key = text + '-' + count + '-' + seed
    if (key === this.key) return
    const cached = this.prepared.get(key)
    if (cached) {
      this.key = key
      this.anchors = cached
      return
    }
    const points = samplePath(text)
    const rand = sequence(seed + Number(text) * 4321)
    this.anchors = new Float32Array(count * stride)
    for (let i = 0; i < count; i++) {
      const j = 2 * Math.floor(rand() * points.length * 0.5)
      const offset = i * stride
      this.anchors[offset] = points[j] + rand() - (82 * text.length - 6) / 2
      this.anchors[offset + 1] = points[j + 1] + rand() - 50
      this.anchors[offset + 2] = rand()
      this.anchors[offset + 3] = rand() * TAU
      this.anchors[offset + 4] = rand()
      this.anchors[offset + 5] = rand() * TAU
      this.anchors[offset + 6] = rand()
    }
    this.key = key
  }

  draw(out: Lights, s: Shot, tier: Tier) {
    const text = glyph(s)
    if (!text) return
    const { width: w, height: h, f } = s
    const year = f.t >= 0
    const portrait = w < h
    const count = particleCount(tier, year)
    this.assign(text, count, f.seed)
    const pct = year ? 0.221 : 0.278
    const target = year
      ? Math.min(h * pct, (w * (portrait ? 0.79 : 0.468)) / 3.57)
      : Math.min(h * pct, w * 0.285)
    const unit = target / 100
    const sx = year ? unit * 1.065 : unit
    const cx = w / 2
    const cy = h * (year ? (portrait ? 0.362 : 0.334) : 0.375)
    const fade = (1 - s.map) * (year ? smooth(30000, 27800, f.t) : 1)
    const clock = f.reduced ? 12 : f.t * 0.001
    const implode = year || f.reduced ? 1 : smooth(0, -180, f.t)
    const form = year ? 0 : clamp(1 - (Math.ceil(-clock) + clock) / 0.16)
    if (year && !f.reduced && tier.name !== 'low') orbit(out, s, unit, fade * smooth(1700, 3600, f.t))
    const radiusScale = Math.max(
      0.54,
      unit * Math.min(year ? 1.035 : 1.53, Math.sqrt((year ? 4300 : 2110) / count)),
    )
    const p = this.anchors
    for (let i = 0; i < count; i++) {
      const j = i * stride
      const v = p[j + 2],
        angle = p[j + 3],
        freq = p[j + 4],
        spin = p[j + 5],
        pick = p[j + 6]
      const drift = Math.sin(spin + clock * (2 + freq * 2.9))
      const intensity = 0.5 + 0.5 * Math.cos(spin * 0.7 + clock * (3 + v * 5))
      const scatter = v > 0.86 ? (v - 0.86) * 152 : 1.37
      const xx = (p[j] - (year ? p[j + 1] * 0.198 : 0)) * sx
      const yy = p[j + 1] * unit
      let x = xx,
        y = yy
      if (year && clock < 3) {
        const t = smooth(0.08 + v * 0.31, 1.57 + freq * 1.27, clock)
        const length = (0.018 + (0.26 + 0.73 * pick) * smooth(0, 0.61, clock)) * Math.min(h, w * 0.65) * 0.48
        x = mix(Math.cos(angle) * length, xx, t)
        y = mix(Math.sin(angle) * length, yy, t)
      } else if (!year) {
        const expand = implode * (1 + form * 0.055)
        x = xx * expand
        y = yy * expand
      }
      x += unit * scatter * (0.72 + 0.27 * drift) * Math.cos(angle) * implode
      y += unit * scatter * (0.72 + 0.27 * drift) * Math.sin(angle) * implode
      const r = radiusScale * (0.39 + freq ** 3 * 1.1) * (1 + 0.16 * drift)
      const brightness = (0.38 + 1.55 * intensity) * fade * (v > 0.86 ? 0.63 : 1) * (year ? 0.81 : 1)
      const color = palette[Math.floor(pick * palette.length)]
      const flare = freq > 0.95 && intensity > 0.67 ? 0.47 : 0
      out.add(cx + x, cy + y, r, color, brightness, flare)
      if (i % 8 === 0) out.add(cx + x, cy + y, r * 4.2, 0xff923d, 0.116 * brightness, -1)
    }
    if (!year && !f.reduced) {
      const power = (1 - implode) * 0.67 + (f.t > -5000 ? 0.14 * form : 0)
      out.add(cx, cy, unit * 90, 0xffc88f, power, -1)
      out.add(cx, cy, unit * 8, 0xffe1a3, (1 - implode) * 1.6, 1)
    }
    if (year && clock > 1) {
      const key = text + ':' + f.seed
      if (!this.halo || this.haloKey !== key) {
        this.halo = yearHalo(text, f.seed)
        this.haloKey = key
      }
      const w = (this.halo.width * unit) / 3
      const h = (this.halo.height * unit) / 3
      return {
        image: this.halo,
        x: cx - w * 0.5,
        y: cy - h * 0.5,
        w,
        h,
        alpha: fade * smooth(1.2, 2.8, clock),
      }
    }
  }
}

function orbit(out: Lights, s: Shot, unit: number, a: number) {
  if (a === 0) return
  const t = (s.f.t - 10000) * 0.00024
  const n = 900
  for (let i = 0; i < n; i++) {
    const p = i / n
    const theta = TAU * (0.438 - 0.615 * p)
    const z = noise(i + 31)
    const offset = (z - 0.5) * 3.7 * unit
    const x = Math.cos(theta) * 207 * unit + offset
    const y = (Math.sin(theta) * 23 + 47) * unit + offset - x * 0.082
    const strength = a * (0.62 + 0.37 * Math.cos(t * 6 + i * 19)) * (1 - smooth(0.71, 1, p))
    const cx = s.width * 0.5 + x,
      cy = s.height * (s.width < s.height ? 0.362 : 0.334) + y
    out.add(cx, cy, unit * (0.31 + z * 0.39), 0xffcb77, strength)
  }
  const theta = 0.49 - 0.12 * Math.sin(t)
  const x = Math.cos(theta) * 207 * unit
  const y = (Math.sin(theta) * 23 + 47) * unit - x * 0.082
  const cx = s.width * 0.5 + x,
    cy = s.height * (s.width < s.height ? 0.362 : 0.334) + y
  out.add(cx, cy, unit * 12, 0xffad58, 0.6 * a, -1)
  out.add(cx, cy, unit * 2.45, 0xffdb99, 1.86 * a, 1.2)
}
