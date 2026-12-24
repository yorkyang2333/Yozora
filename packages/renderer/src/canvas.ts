import type { Backend, Layers } from './backend'
import { turnAt, catchingSnow } from './backend'
import type { Lights } from './fx/lights'
import { stride } from './fx/lights'
import { clamp, mix, mod, noise, smooth } from './math'
import type { Shot } from './scenes/layout'
import { coaches } from './scenes/train'

const colors = new Map<number, string>()
const colorOf = (n: number) => {
  const cached = colors.get(n)
  if (cached) return cached
  const hex = '#' + n.toString(16).padStart(6, '0')
  if (colors.size < 100) colors.set(n, hex)
  return hex
}

function lights(c: CanvasRenderingContext2D, lights: Lights) {
  c.save()
  c.globalCompositeOperation = 'lighter'
  c.lineCap = 'round'
  const p = lights.data
  for (let i = 0; i < lights.count * stride; i += stride) {
    const x = p[i],
      y = p[i + 1],
      u = p[i + 2],
      v = p[i + 3],
      r = p[i + 4],
      color = colorOf(p[i + 5]),
      a = p[i + 6],
      shine = p[i + 7]
    c.globalAlpha = clamp(a)
    if (shine === -3) {
      c.fillStyle = color
      c.fillRect(x - r, y - r, 2 * r, 2 * r)
    } else if (shine === -1) {
      const g = c.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, color)
      g.addColorStop(1, color + '00')
      c.fillStyle = g
      c.fillRect(x - r, y - r, r * 2, r * 2)
    } else if (Math.abs(u) + Math.abs(v) > 0.4) {
      c.strokeStyle = color
      c.lineWidth = r * (shine < -1 ? 1.43 : 1.24)
      c.beginPath()
      c.moveTo(x, y)
      c.lineTo(x + u, y + v)
      c.stroke()
      if (shine < -1) {
        c.globalAlpha = clamp(a * 0.18)
        c.lineWidth = r * 4
        c.stroke()
      }
    } else {
      c.fillStyle = color
      c.beginPath()
      c.arc(x, y, r * 0.8, 0, Math.PI * 2)
      c.fill()
      if (shine > 0) {
        c.globalAlpha = clamp(a * 0.65)
        c.fillRect(x - r * shine * 4, y - 0.45, r * shine * 8, 0.9)
        c.fillRect(x - 0.45, y - r * shine * 4, 0.9, r * shine * 8)
      }
    }
  }
  c.restore()
}

function plate(c: CanvasRenderingContext2D, image: HTMLImageElement, s: Shot) {
  const { rect: r } = s
  if (r.y <= 0) return c.drawImage(image, r.x, r.y, r.w, r.h)
  const seam = r.y + r.h * 0.47
  const { naturalWidth: w, naturalHeight: h } = image
  c.drawImage(image, 0, 0, w, h * 0.47, r.x, 0, r.w, seam + 0.5)
  c.drawImage(image, 0, h * 0.47, w, h * 0.53, r.x, seam, r.w, r.h * 0.53)
}

// Coordinates are in the original paintings. Canvas2D groups nearby windows
// into a single glow instead of scanning the background pixels every frame.
const windows = {
  winter: [
    [0.17, 0.658],
    [0.21, 0.678],
    [0.326, 0.732],
    [0.36, 0.74],
    [0.437, 0.69],
    [0.59, 0.791],
    [0.65, 0.824],
    [0.663, 0.752],
    [0.703, 0.751],
    [0.872, 0.694],
    [0.16, 0.586],
  ],
  'winter-mobile': [
    [0.214, 0.606],
    [0.277, 0.612],
    [0.251, 0.645],
    [0.44, 0.595],
    [0.493, 0.702],
    [0.556, 0.735],
    [0.62, 0.696],
    [0.798, 0.61],
    [0.942, 0.62],
  ],
  coast: [
    [0.033, 0.54],
    [0.065, 0.611],
    [0.126, 0.58],
    [0.039, 0.695],
    [0.138, 0.741],
    [0.2, 0.813],
    [0.33, 0.923],
    [0.949, 0.53],
  ],
  'coast-mobile': [
    [0.023, 0.623],
    [0.09, 0.667],
    [0.064, 0.721],
    [0.133, 0.817],
    [0.32, 0.931],
    [0.94, 0.585],
  ],
}

function glow(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha: number) {
  if (alpha < 0.002) return
  c.globalAlpha = clamp(alpha)
  const g = c.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, color)
  g.addColorStop(0.36, color + '66')
  g.addColorStop(1, color + '00')
  c.fillStyle = g
  c.fillRect(x - r, y - r, r * 2, r * 2)
}

function atmosphere(c: CanvasRenderingContext2D, s: Shot, l: Layers) {
  const { rect: r, width: w, height: h, sun, art } = s
  if (!art) return
  const { day, dusk, lamps, artwork } = sun
  const unit = Math.min(r.w, r.h)
  if (!art.dayImage || artwork < 1) plate(c, art.image, s)
  if (art.dayImage && artwork) {
    c.globalAlpha = artwork
    plate(c, art.dayImage, s)
    c.globalAlpha = 1
  }
  c.save()
  if (l.twilight) {
    c.fillStyle = '#0b0d2b'
    c.globalAlpha = 0.39 * dusk
    c.fillRect(0, 0, w, h)
    c.globalAlpha = dusk
    c.drawImage(l.twilight, r.x, r.y, r.w, r.h)
  }
  c.globalCompositeOperation = 'lighter'
  if (day) {
    const x = r.x + r.w * sun.sunX
    const y = r.y + r.h * sun.sunY
    const power = day * 0.23 + dusk * 0.59
    const g = c.createRadialGradient(x, y, 0, x, y, 0.32 * unit)
    g.addColorStop(0, '#fff9ea')
    g.addColorStop(0.048, '#fff1ce')
    g.addColorStop(0.059, '#ffb161df')
    g.addColorStop(0.18, '#ffb16192')
    g.addColorStop(0.47, '#ffb16129')
    g.addColorStop(1, '#ffb16100')
    c.fillStyle = g
    c.globalAlpha = power
    c.fillRect(x - 0.32 * unit, y - 0.32 * unit, 0.64 * unit, 0.64 * unit)
  }
  c.globalAlpha = s.cloudAlpha * 0.86
  const cloudWidth = r.w / (art.portrait ? 0.68 : 1)
  for (const offset of [s.cloudX - 1, s.cloudX]) {
    c.drawImage(
      l.clouds,
      r.x + cloudWidth * offset,
      r.y + r.h * (art.portrait ? 0.21 : 0.1),
      cloudWidth,
      r.h * (art.portrait ? 0.19 : 0.38),
    )
  }
  if (s.f.weather === 'rain') {
    c.globalCompositeOperation = 'source-over'
    c.globalAlpha = 0.11 + 0.19 * day
    c.fillStyle = '#182b47'
    c.fillRect(0, 0, w, h)
    c.globalCompositeOperation = 'lighter'
  }
  const { scene, portrait } = art
  if (scene === 'coast') {
    // Keep a little movement on the water without a second full-size canvas.
    c.fillStyle = '#fff1db'
    for (let i = 0; i < 38; i++) {
      const key = (i * 31) ^ s.f.seed
      const depth = noise(key)
      const phase = s.seconds * (1.4 + depth) + noise(key + 1) * Math.PI * 2
      const u = (portrait ? 0.725 : 0.736) + (noise(key + 2) - 0.5) * (0.035 + 0.106 * depth)
      const v = (portrait ? 0.625 : 0.59) + depth * 0.152
      c.globalAlpha = 0.08 + 0.19 * (0.5 + 0.5 * Math.cos(phase))
      c.fillRect(
        r.x + r.w * (u + 0.006 * Math.sin(phase)),
        r.y + r.h * v,
        r.w * (0.006 + 0.008 * depth),
        0.85,
      )
    }
  }
  if (lamps) {
    const group = portrait ? windows[`${scene}-mobile` as const] : windows[scene]
    group.forEach(([u, v], i) => {
      const key = noise(i ^ s.f.seed)
      const lit = smooth(key * 0.57, key * 0.57 + 0.43, lamps)
      const pulse = 0.11 + 0.09 * Math.sin(s.seconds * 0.58 + key * 6.28)
      glow(c, r.x + r.w * u, r.y + r.h * v, unit * 0.044, '#ff9948', lit * (pulse + dusk * 0.4))
    })
    if (scene === 'winter') {
      const x = r.x + r.w * (portrait ? 0.085 : 0.068)
      const y = r.y + r.h * (portrait ? 0.51 : 0.35)
      glow(c, x, y, unit * 0.115, '#ff9f44', lamps * (0.08 + 0.04 * Math.sin(s.seconds * 2.13) + 0.55 * dusk))
    } else {
      const x = r.x + r.w * (portrait ? 0.888 : 0.922)
      const y = r.y + r.h * (portrait ? 0.554 : 0.47)
      const dx = Math.cos(((s.seconds - 45688) * Math.PI) / 6) * (portrait ? 0.15 : 0.252) * r.h
      const gradient = c.createLinearGradient(x, y, x - dx, y + 1)
      gradient.addColorStop(0, '#fff9dbdd')
      gradient.addColorStop(1, '#89bdff00')
      c.globalAlpha = s.sun.stars
      c.fillStyle = gradient
      c.beginPath()
      c.moveTo(x, y)
      c.lineTo(x - dx, y - 0.017 * h)
      c.lineTo(x - dx, y + 0.017 * h)
      c.fill()
    }
  }
  for (const [x, y, rgb, power] of l.glow) {
    const color = colorOf(rgb)
    glow(c, x * w, y * h, h * 0.51, color, power * 0.11)
    glow(c, x * w, r.y + r.h * 0.76, h * 0.56, color, power * (scene === 'winter' ? 0.18 : 0.08))
    if (scene === 'coast') {
      const u = clamp((x * w - r.x) / r.w, portrait ? 0.47 : 0.42, portrait ? 0.645 : 0.75)
      for (let i = 0; i < 18; i++) {
        const wave = mod(i * 0.069 + s.seconds * 0.032, 1)
        const center = r.x + r.w * mix(u, 0.58, wave * 0.28)
        const width = r.w * (0.013 + noise(i) * 0.057)
        c.globalAlpha = clamp(power * 0.75 * Math.sin(wave * Math.PI))
        c.fillStyle = color
        c.fillRect(
          center - width * 0.5 + Math.sin(s.seconds * 1.2 + i) * r.w * 0.018,
          r.y + r.h * ((portrait ? 0.62 : 0.582) + wave * 0.151),
          width,
          r.h * 0.002,
        )
      }
    }
  }
  c.restore()
}

export class CanvasBackend implements Backend {
  private c: CanvasRenderingContext2D
  private image?: HTMLImageElement
  private masked?: HTMLCanvasElement
  private previous?: HTMLCanvasElement
  private portrait(image: HTMLImageElement) {
    if (this.image === image && this.masked) return this.masked
    const cel = document.createElement('canvas')
    const w = (cel.width = image.naturalWidth)
    const h = image.naturalHeight
    cel.height = Math.round(h * 1.31)
    const ctx = cel.getContext('2d')!
    ctx.drawImage(image, 0, 0)
    ctx.drawImage(image, 0, h - 4, w, 4, 0, h, w, h * 0.31)
    const alpha = ctx.createLinearGradient(0, h * 1.11, 0, h * 1.31)
    alpha.addColorStop(0, '#000')
    alpha.addColorStop(1, '#0000')
    ctx.globalCompositeOperation = 'destination-in'
    ctx.fillStyle = alpha
    ctx.fillRect(0, 0, w, cel.height)
    this.image = image
    this.masked = cel
    return cel
  }
  constructor(canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) throw Error('Canvas2D unavailable')
    this.c = ctx
  }
  draw(s: Shot, l: Layers) {
    const { width: w, height: h, art, girl } = s
    const c = this.c
    if (l.capture) {
      this.previous ??= document.createElement('canvas')
      this.previous.width = c.canvas.width
      this.previous.height = c.canvas.height
      this.previous.getContext('2d')!.drawImage(c.canvas, 0, 0)
    } else if (!l.fade) this.previous = undefined
    c.imageSmoothingQuality = 'medium'
    c.setTransform(l.density, 0, 0, l.density, 0, 0)
    c.fillStyle = '#030f28'
    c.fillRect(0, 0, w, h)
    if (art) {
      atmosphere(c, s, l)
      const cars = coaches(s)
      cars.forEach((car) => {
        c.save()
        c.globalAlpha = car.alpha
        c.translate(car.x + car.w / 2, car.y + car.h / 2)
        c.transform(Math.cos(car.angle), Math.sin(car.angle), 0, 1, 0, 0)
        if (car.flip) c.scale(-1, 1)
        if (s.sun.lamps > 0) c.drawImage(l.coaches[+car.head], -car.w / 2, -car.h / 2, car.w, car.h)
        if (s.sun.lamps < 1) {
          c.globalAlpha = car.alpha * (1 - s.sun.lamps)
          c.drawImage(l.coaches[2 + +car.head], -car.w / 2, -car.h / 2, car.w, car.h)
        }
        c.restore()
      })
    } else if (l.skybox) c.drawImage(l.skybox, 0, 0, w, h)
    if (s.map > 0) {
      c.globalAlpha = s.map
      if (l.chart) c.drawImage(l.chart, 0, 0, w, h)
      else if (l.skybox) c.drawImage(l.skybox, 0, 0, w, h * 0.814)
      c.globalAlpha = 1
    }
    lights(c, l.sky)
    if (girl && art?.girl) {
      c.globalAlpha = girl.alpha
      const frame = turnAt(s) && l.turn ? l.turn : catchingSnow(s) && l.catching ? l.catching : art.girl
      c.drawImage(
        art.portrait ? this.portrait(frame) : frame,
        girl.x,
        girl.y,
        girl.w,
        girl.h * (art.portrait ? 1.31 : 1),
      )
      c.globalAlpha = 1
    }
    if (s.dark > 0) {
      c.fillStyle = 'rgba(1,5,16,' + s.dark * 0.68 + ')'
      c.fillRect(0, 0, w, h)
    }
    if (s.flash > 0) {
      c.fillStyle = 'rgba(255,199,143,' + s.flash * 0.23 + ')'
      c.fillRect(0, 0, w, h)
    }
    if (l.dust) {
      const { image, x, y, w, h, alpha } = l.dust
      c.globalAlpha = alpha
      c.drawImage(image, x, y, w, h)
      c.globalAlpha = 1
    }
    lights(c, l.front)
    if (this.previous && l.fade) {
      c.globalAlpha = l.fade
      c.drawImage(this.previous, 0, 0, w, h)
      c.globalAlpha = 1
    }
  }
  dispose() {
    this.previous = this.masked = this.image = undefined
    this.c.clearRect(0, 0, this.c.canvas.width, this.c.canvas.height)
  }
}
