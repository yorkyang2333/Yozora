import type { Backend, Layers } from './backend'
import { turnAt, catchingSnow } from './backend'
import type { Lights } from './fx/lights'
import { stride } from './fx/lights'
import { clamp } from './math'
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

export class CanvasBackend implements Backend {
  private c: CanvasRenderingContext2D
  private image?: HTMLImageElement
  private masked?: HTMLCanvasElement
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
    const { width: w, height: h, rect: r, art, girl } = s
    const c = this.c
    c.imageSmoothingQuality = 'medium'
    c.setTransform(l.density, 0, 0, l.density, 0, 0)
    c.fillStyle = '#030f28'
    c.fillRect(0, 0, w, h)
    if (art) {
      const image = art.image
      if (r.y > 0) {
        const seam = r.y + r.h * 0.46
        c.drawImage(image, 0, 0, image.naturalWidth, image.naturalHeight * 0.46, r.x, 0, r.w, seam + 0.5)
        c.drawImage(
          image,
          0,
          image.naturalHeight * 0.46,
          image.naturalWidth,
          image.naturalHeight * 0.54,
          r.x,
          seam,
          r.w,
          r.h * 0.54,
        )
      } else c.drawImage(image, r.x, r.y, r.w, r.h)
      if (art.scene === 'coast') {
        const u = art.portrait ? 0.888 : 0.922
        const v = art.portrait ? 0.554 : 0.473
        const x = r.x + r.w * u,
          y = r.y + r.h * v
        const dx = Math.cos((s.seconds - 45688) * 0.65) * Math.min(0.31 * r.w, 0.29 * r.h)
        const gradient = c.createLinearGradient(x, y, x - dx, y + 1)
        gradient.addColorStop(0, '#fff9dbdd')
        gradient.addColorStop(1, '#89bdff00')
        c.fillStyle = gradient
        c.beginPath()
        c.moveTo(x, y)
        c.lineTo(x - dx, y - 0.027 * h)
        c.lineTo(x - dx, y + 0.029 * h)
        c.fill()
      }
      const cars = coaches(s)
      cars.forEach((car) => {
        c.save()
        c.globalAlpha = car.alpha
        c.translate(car.x + car.w / 2, car.y + car.h / 2)
        c.transform(Math.cos(car.angle), Math.sin(car.angle), 0, 1, 0, 0)
        if (car.flip) c.scale(-1, 1)
        c.drawImage(l.coaches[+car.head], -car.w / 2, -car.h / 2, car.w, car.h)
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
    const glow = l.glow.reduce((sum, p) => sum + p[3], 0)
    if (glow > 0 || s.flash > 0) {
      c.fillStyle = 'rgba(255,199,143,' + clamp(s.flash * 0.23 + glow * 0.056, 0, 0.31) + ')'
      c.fillRect(0, 0, w, h)
    }
    if (l.dust) {
      const { image, x, y, w, h, alpha } = l.dust
      c.globalAlpha = alpha
      c.drawImage(image, x, y, w, h)
      c.globalAlpha = 1
    }
    lights(c, l.front)
  }
  dispose() {
    this.c.clearRect(0, 0, this.c.canvas.width, this.c.canvas.height)
  }
}
