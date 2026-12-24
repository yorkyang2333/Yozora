import type { Firework, Quality, RenderFrame, Scene, Stage } from '@yozora/contracts'
import type { Backend, Layers } from './backend'
import { CanvasBackend } from './canvas'
import { clamp, mix } from './math'
import { AdaptiveQuality } from './quality'
import { shot, type Scenery } from './scenes/layout'
import { createSky } from './scenes/sky'
import { createCoach } from './scenes/train'
import { Lights } from './fx/lights'
import { meteors, stars, weather } from './fx/atmosphere'
import { ParticleType } from './fx/digits'
import { Pyrotechnics } from './fx/fireworks'

export function assetURL(id: string, assets?: Record<string, string>) {
  const builtin = '/art/' + id + '.webp'
  const src = assets?.[id]
  return src && /^\/(?:art|uploads)\/[a-zA-Z0-9._/-]+$/.test(src) && !src.includes('..') ? src : builtin
}

async function loadImage(src: string) {
  const image = new Image()
  image.decoding = 'async'
  image.crossOrigin = 'anonymous'
  image.src = src
  await image.decode()
  if (!image.naturalWidth || !image.naturalHeight) throw Error('Invalid scene image')
  return image
}

class NightStage implements Stage {
  private canvas!: HTMLCanvasElement
  private backend!: Backend
  private art?: Scenery
  private layers!: Layers
  private adaptive = new AdaptiveQuality()
  private quality: Quality = 'auto'
  private pyro = new Pyrotechnics()
  private type = new ParticleType()
  private rains: number[] = []
  private width = 1
  private height = 1
  private dpr = 1
  private x = 0
  private y = 0
  private targetX = 0
  private targetY = 0
  private map = 0
  private generation = 0
  private last?: RenderFrame
  private dirty = true
  private disposed = false
  private chartRequested = false
  private turnRequested = false

  async init(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.backend = new CanvasBackend(canvas)
    this.adaptive.set(this.quality, true)
    this.layers = {
      coaches: [createCoach(false), createCoach(true)],
      sky: new Lights(60000),
      front: new Lights(60000),
      glow: [],
      density: 1,
      post: false,
      tier: this.adaptive.tier,
    }
    this.resize(
      canvas.clientWidth || canvas.width,
      canvas.clientHeight || canvas.height,
      window.devicePixelRatio || 1,
    )
  }

  async loadScene(scene: Scene, portrait: boolean, assets?: Record<string, string>) {
    if (this.disposed) return
    const key = ++this.generation
    const name = scene + (portrait ? '-mobile' : '')
    const char = scene === 'winter' ? 'girl' : 'girl-coast'
    const main = assetURL(name, assets)
    const [image, girl] = await Promise.all([
      loadImage(main).catch((error) => {
        if (main !== assetURL(name)) return loadImage(assetURL(name))
        throw error
      }),
      loadImage(assetURL(char, assets)).catch(() => undefined),
    ])
    if (key !== this.generation || this.disposed) return
    this.art = { image, scene, portrait, girl }
    this.dirty = true
  }

  resize(width: number, height: number, dpr: number) {
    this.width = Math.max(1, width)
    this.height = Math.max(1, height)
    this.dpr = dpr
    this.dirty = true
  }
  setQuality(level: Quality) {
    this.quality = level
    this.adaptive.set(level, true)
    this.dirty = true
  }
  pointer(x: number, y: number) {
    this.targetX = clamp(x) * 2 - 1
    this.targetY = clamp(y) * 2 - 1
  }
  fire(fw: Firework, now: number) {
    this.pyro.fire(fw, now)
    this.dirty = true
  }
  meteor(now: number) {
    this.rains = [...this.rains.slice(-2), now]
    this.dirty = true
  }

  private prepare(f: RenderFrame) {
    if (f.map && !this.chartRequested) {
      this.chartRequested = true
      loadImage(assetURL('map'))
        .then((img) => {
          if (!this.disposed) {
            this.layers.chart = img
            this.dirty = true
          }
        })
        .catch(() => {
          if (!this.disposed) {
            this.layers.skybox ??= createSky()
            this.dirty = true
          }
        })
    }
    if (f.character && this.art?.scene === 'winter' && f.t >= -120000 && f.t < 30000 && !this.turnRequested) {
      this.turnRequested = true
      loadImage(assetURL('girl-turn'))
        .then((img) => {
          if (!this.disposed) {
            this.layers.turn = img
            this.dirty = true
          }
        })
        .catch(() => undefined)
    }
  }
  render(f: RenderFrame) {
    if (!this.backend || this.disposed) return
    const prev = this.last
    const dt = prev ? f.now - prev.now : Infinity
    const skip =
      prev &&
      !this.dirty &&
      dt >= 0 &&
      dt < 1000 / this.adaptive.tier.fps - 1 &&
      Math.abs(f.t - prev.t) < 1000 / this.adaptive.tier.fps &&
      Math.ceil(f.t / 1000) === Math.ceil(prev.t / 1000) &&
      f.digits === prev.digits &&
      prev.map === f.map &&
      prev.reduced === f.reduced &&
      prev.character === f.character &&
      prev.weather === f.weather
    if (skip) return
    this.prepare(f)
    this.dirty = false
    this.last = { ...f }
    this.adaptive.measure(performance.now())
    const l = this.layers
    l.density = this.adaptive.density(this.width, this.height, this.dpr)
    l.tier = this.adaptive.tier
    l.post = this.adaptive.post
    const w = Math.round(this.width * l.density),
      h = Math.round(this.height * l.density)
    if (this.canvas.width !== w) this.canvas.width = w
    if (this.canvas.height !== h) this.canvas.height = h
    const seek = !prev || dt < 0 || dt > 500 || f.reduced
    const ease = seek ? 1 : 1 - Math.exp(-dt / 205)
    this.x = mix(this.x, f.reduced ? 0 : this.targetX, ease)
    this.y = mix(this.y, f.reduced ? 0 : this.targetY, ease)
    const direction = f.map ? 1 : -1
    this.map = seek ? Number(f.map) : clamp(this.map + (direction * dt) / 750)
    const s = shot(
      this.width,
      this.height,
      this.art,
      f,
      this.map * this.map * (3 - 2 * this.map),
      this.x,
      this.y,
    )
    const count = l.tier.particles
    l.front.reset(count)
    l.sky.reset(count)
    this.type.draw(l.front, s, l.tier)
    weather(l.front, s, l.tier)
    l.sky.reset(count - l.front.count)
    stars(l.sky, s)
    this.rains = this.rains.filter((at) => f.now - at < 6500)
    meteors(l.sky, s, this.rains)
    l.glow = this.pyro.draw(l.sky, s, l.tier)
    this.backend.draw(s, l)
  }

  dispose() {
    this.disposed = true
    ++this.generation
    this.backend?.dispose()
    this.art = undefined
    this.pyro.clear()
    this.rains = []
    this.last = undefined
  }
}

export function createStage(): Stage {
  return new NightStage()
}
