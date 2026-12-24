import type { Firework, Quality, RenderFrame, Scene, SceneLighting, Stage } from '@yozora/contracts'
import type { Backend, Layers } from './backend'
import { GLBackend } from './gl'
import { CanvasBackend } from './canvas'
import { clamp, mix, smooth } from './math'
import { AdaptiveQuality } from './quality'
import { shot, type Scenery } from './scenes/layout'
import { createClouds, createSky, twilight } from './scenes/sky'
import { lighting } from './scenes/lighting'
import { characterWind } from './scenes/wind'
import { turnAt, catchingSnow } from './backend'
import { createCoach } from './scenes/train'
import { Lights } from './fx/lights'
import { meteors, stars, weather } from './fx/atmosphere'
import { ParticleType } from './fx/digits'
import { Pyrotechnics } from './fx/fireworks'

export { lighting }

export function assetURL(id: string, assets?: Record<string, string>) {
  const builtin = '/art/' + id + '.webp'
  const src = assets?.[id]
  return src && /^\/(?:art|uploads)\/[a-zA-Z0-9._/-]+$/.test(src) && !src.includes('..') ? src : builtin
}

async function loadImage(src: string, existing?: HTMLImageElement) {
  // Adopt the first painted image, including an in-flight fetch. Keep the
  // reference until a subsequent scene is decoded and ready to swap.
  if (existing && existing.src === new URL(src, location.origin).href) {
    await existing.decode()
    if (existing.naturalWidth && existing.naturalHeight) return existing
  }
  const image = new Image()
  image.decoding = 'async'
  image.crossOrigin = 'anonymous'
  image.src = src
  await image.decode()
  if (!image.naturalWidth || !image.naturalHeight) throw Error('Invalid scene image')
  return image
}

async function loadPlate(src: string, fallback: string, existing?: HTMLImageElement) {
  try {
    return await loadImage(src, existing)
  } catch (error) {
    if (src === fallback) throw error
    return loadImage(fallback, existing)
  }
}

class SceneStage implements Stage {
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
  private switchPending = false
  private switchAt?: number
  private generation = 0
  private last?: RenderFrame
  private dirty = true
  private disposed = false
  private chartRequested = false
  private turnRequested = false
  private catchRequested = false

  private active!: HTMLCanvasElement
  private gl?: WebGL2RenderingContext

  private lost = (event: Event) => {
    event.preventDefault()
    this.fallback()
    if (this.last) this.render(this.last)
  }
  private restore = () => {
    if (this.disposed || !this.gl) return
    try {
      const primary = new GLBackend(this.gl)
      this.backend?.dispose()
      if (this.active !== this.canvas) this.active.remove()
      this.active = this.canvas
      this.backend = primary
      this.canvas.dataset.renderer = 'webgl2'
      this.setQuality(this.quality)
    } catch (error) {
      console.warn('WebGL2 unavailable', error)
      this.fallback()
    }
    if (this.last) this.render(this.last)
  }
  private fallback() {
    if (this.backend instanceof CanvasBackend) return
    this.backend?.dispose()
    if (this.gl) {
      // A WebGL canvas cannot also have a Canvas2D context. Match its CSS in a temporary sibling.
      const replacement = this.canvas.cloneNode(false) as HTMLCanvasElement
      replacement.removeAttribute('id')
      replacement.style.pointerEvents = 'none'
      replacement.style.position = 'absolute'
      replacement.style.inset = '0'
      this.canvas.after(replacement)
      this.active = replacement
    }
    this.canvas.dataset.renderer = 'canvas2d'
    this.active.dataset.renderer = 'canvas2d'
    this.backend = new CanvasBackend(this.active)
    this.setQuality(this.quality)
  }
  async init(canvas: HTMLCanvasElement) {
    this.canvas = this.active = canvas
    this.gl =
      canvas.getContext('webgl2', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        preserveDrawingBuffer: true,
      }) ?? undefined
    if (this.gl) {
      canvas.addEventListener('webglcontextlost', this.lost)
      canvas.addEventListener('webglcontextrestored', this.restore)
      this.restore()
    } else this.fallback()
    this.layers = {
      coaches: [createCoach(false), createCoach(true), createCoach(false, true), createCoach(true, true)],
      clouds: createClouds(),
      capture: false,
      fade: 0,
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

  async loadScene(
    scene: Scene,
    portrait: boolean,
    assets?: Record<string, string>,
    existing?: HTMLImageElement,
    additions?: SceneLighting,
  ) {
    if (this.disposed) return
    const key = ++this.generation
    const name = scene + (portrait ? '-mobile' : '')
    const char = scene === 'winter' ? 'girl' : 'girl-coast'
    const main = assetURL(name, assets)
    const dayName = scene + '-day' + (portrait ? '-mobile' : '')
    const daySrc = assetURL(dayName, assets)
    const builtin = assetURL(name)
    const daylight = assetURL(dayName)
    const wantsDay = lighting(additions?.hour, -120000).day > 0
    // Keep the old art attached until the replacement is ready. When opening
    // from an upload, wait to see whether its geometry really is custom.
    const plate = loadPlate(main, builtin, existing)
    const daySource = (image?: HTMLImageElement) => {
      const builtIn = main === builtin || image?.src === new URL(builtin, location.origin).href
      if (!builtIn && daySrc === daylight) return
      return { url: daySrc, fallback: builtIn ? daylight : daySrc }
    }
    const dayPlate = async () => {
      if (!wantsDay) return
      const source = daySource(main === builtin ? undefined : await plate)
      if (source) return loadPlate(source.url, source.fallback, existing).catch(() => undefined)
    }
    const [image, girl, dayImage] = await Promise.all([
      plate,
      additions?.staticPortrait ? undefined : loadImage(assetURL(char, assets)).catch(() => undefined),
      dayPlate(),
    ])
    if (key !== this.generation || this.disposed) return
    this.switchPending = !!this.art && this.art.portrait === portrait && this.art.image.src !== image.src
    this.art = { image, scene, portrait, girl, dayImage, daySrc: wantsDay ? undefined : daySource(image) }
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
    this.adaptive.set(level, this.backend instanceof CanvasBackend)
    this.publishQuality()
    this.dirty = true
  }
  private publishQuality() {
    const data = this.canvas.dataset
    const post = this.adaptive.post ? 'on' : 'off'
    if (data.quality !== this.adaptive.tier.name) data.quality = this.adaptive.tier.name
    if (data.post !== post) data.post = post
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
    if (f.t >= -120000 && f.t < -10500) this.type.warm(f.year, f.seed, this.adaptive.tier)
    const art = this.art
    if (art?.daySrc && f.hour !== undefined && f.hour >= 4.9 && f.hour < 19) {
      const src = art.daySrc
      art.daySrc = undefined
      loadPlate(src.url, src.fallback)
        .then((image) => {
          if (this.art === art && !this.disposed) {
            art.dayImage = image
            art.twilight = undefined
            this.dirty = true
          }
        })
        .catch(() => undefined)
    }
    const poses =
      !f.staticPortrait &&
      f.character &&
      art?.scene === 'winter' &&
      !!art.girl &&
      !art.girl.src.includes('/uploads/') &&
      !f.reduced
    if (poses && f.snowAt !== undefined && !this.catchRequested) {
      this.catchRequested = true
      loadImage(assetURL('girl-snow'))
        .then((img) => {
          if (!this.disposed) {
            this.layers.catching = img
            this.dirty = true
          }
        })
        .catch(() => undefined)
    }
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
    if (poses && f.t >= -120000 && f.t < 30000 && !this.turnRequested) {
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
    if (!this.adaptive.shouldDraw(f, prev, this.dirty, performance.now())) return
    this.publishQuality()
    this.prepare(f)
    this.dirty = false
    this.last = { ...f }
    const l = this.layers
    l.density = this.adaptive.density(this.width, this.height, this.dpr)
    l.tier = this.adaptive.tier
    l.post = this.adaptive.post
    const w = Math.max(1, Math.round(this.width * l.density)),
      h = Math.max(1, Math.round(this.height * l.density))
    const resized = this.active.width !== w || this.active.height !== h
    if (this.active.width !== w) this.active.width = w
    if (this.active.height !== h) this.active.height = h
    const seek = !prev || dt < 0 || dt > 500 || Math.abs(f.t - prev.t - dt) > 100 || f.reduced
    const portraitChanged = prev?.staticPortrait !== f.staticPortrait || prev?.character !== f.character
    const snap = seek || portraitChanged || resized || (this.switchPending && !dt)
    l.capture = this.switchPending && !snap
    this.switchPending = false
    if (snap) this.switchAt = undefined
    else if (l.capture) this.switchAt = f.now
    l.fade = this.switchAt === undefined ? 0 : smooth(690, 0, f.now - this.switchAt)
    if (!l.fade) this.switchAt = undefined
    const ease = seek ? 1 : 1 - Math.exp(-dt / 205)
    this.x = mix(this.x, f.reduced ? 0 : this.targetX, ease)
    this.y = mix(this.y, f.reduced ? 0 : this.targetY, ease)
    const direction = f.map ? 1 : -1
    this.map = seek || (!dt && prev?.map !== f.map) ? Number(f.map) : clamp(this.map + (direction * dt) / 750)
    const s = shot(
      this.width,
      this.height,
      this.art,
      f,
      this.map * this.map * (3 - 2 * this.map),
      this.x,
      this.y,
      l.fade,
    )
    const count = l.tier.particles
    l.twilight = this.art && s.sun.dusk ? twilight(this.art, s.sun.morning, s.horizon) : undefined
    l.front.reset(count)
    l.sky.reset(count)
    l.dust = this.type.draw(l.front, s, l.tier)
    characterWind(l.front, s, turnAt(s) && !!l.turn, l.tier.name === 'low')
    if (s.girl && l.catching && catchingSnow(s)) {
      const { x, y, w, h } = s.girl
      const age = (f.now - (f.snowAt ?? 0)) / 1000
      const u = Math.max(0, 1 - age / 2.45)
      const px = x + w * (0.103 + 0.18 * u * Math.sin(age * 3.5))
      const py = y + h * ((this.art?.portrait ? 0.412 : 0.311) - u * 0.58)
      const alpha = Math.min(1, 4.3 - age)
      l.front.add(px, py, s.unit * 11, 0xf9e4ce, 0.46 * alpha, -1)
      l.front.add(px, py, s.unit * 2.6, 0xfff9f0, alpha, 1)
    }
    weather(l.front, s, l.tier)
    l.sky.reset(count - l.front.count)
    stars(l.sky, s)
    this.rains = this.rains.filter((at) => f.now - at < 6500)
    meteors(l.sky, s, this.rains)
    l.glow = this.pyro.draw(l.sky, s, l.tier)
    try {
      this.backend.draw(s, l)
    } catch (error) {
      if (this.backend instanceof CanvasBackend) throw error
      console.warn('Canvas2D fallback', error)
      this.fallback()
      this.render(f)
    }
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    ++this.generation
    this.backend?.dispose()
    this.canvas?.removeEventListener('webglcontextlost', this.lost)
    this.canvas?.removeEventListener('webglcontextrestored', this.restore)
    if (this.active !== this.canvas) this.active?.remove()
    this.gl = undefined
    this.art = undefined
    this.pyro.clear()
    this.rains = []
    this.last = undefined
  }
}

export function createStage(): Stage {
  return new SceneStage()
}
