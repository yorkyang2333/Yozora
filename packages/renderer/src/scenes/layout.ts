import type { RenderFrame, Scene } from '@yozora/contracts'
import { clamp, mix, mod, noise, smooth } from '../math'
import { lighting } from './lighting'

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}
export interface Pose extends Rect {
  angle: number
  alpha: number
  flip?: boolean
}

export interface Scenery {
  scene: Scene
  portrait: boolean
  image: HTMLImageElement
  dayImage?: HTMLImageElement
  daySrc?: { url: string; fallback: string }
  twilight?: { morning: boolean; image: HTMLCanvasElement }
  girl?: HTMLImageElement
}

export interface Shot {
  width: number
  height: number
  unit: number
  seconds: number
  dark: number
  rise: number
  map: number
  light: number
  flash: number
  sun: ReturnType<typeof lighting>
  horizon: number
  cloudX: number
  cloudAlpha: number
  rect: Rect
  girl: Pose | null
  art: Scenery | undefined
  f: RenderFrame
}

// The four environment paintings keep their horizon and important edge details across aspect ratios.
export function viewport(width: number, height: number, portrait: boolean) {
  const aspect = width / height
  const safe = portrait ? clamp(aspect, 0.455, 0.71) : clamp(aspect, 1.39, 2.25)
  const w = Math.max(width, height * safe)
  const h = Math.max(height, width / safe)
  return { x: (width - w) / 2, y: (height - h) * 0.53, w, h }
}

export function shot(
  width: number,
  height: number,
  art: Scenery | undefined,
  f: RenderFrame,
  map: number,
  px: number,
  py: number,
  fade = 0,
): Shot {
  const portrait = art?.portrait ?? width < height
  const base = viewport(width, height, portrait)
  const unit = Math.max(0.52, Math.min(width / 1500, height / 870) * (portrait ? 1.4 : 1))
  const rise = f.reduced ? 0 : clamp(f.camera ?? smooth(-60000, -16000, f.t) * smooth(60000, 30000, f.t))
  const camera = mix(rise * 0.084, 0.282, map)
  const scale = 1.014 + 0.024 * fade
  const dx = px * base.w * 0.005
  const dy = py * base.h * 0.004
  const seconds = f.reduced ? 45688 : f.now / 1000
  const rect = {
    x: base.x - base.w * (scale - 1) * 0.5 + dx,
    y: base.y - base.h * (scale - 1) * 0.5 + dy + camera * base.h,
    w: base.w * scale,
    h: base.h * scale,
  }
  const dark = f.reduced ? 0 : smooth(-15000, -10000, f.t) * smooth(1400, 0, f.t)
  const light = smooth(-3600000, -3300000, f.t) * smooth(60000, 30000, f.t)
  const flash = f.reduced ? 0 : clamp(f.flash ?? (f.t >= 0 ? Math.exp(-f.t / 410) : 0))
  let girl: Pose | null = null
  if (f.character && !f.staticPortrait && art?.girl && map < 1) {
    const h = portrait ? Math.min(height * 0.35, width * 0.558) : height * 0.514
    const w = (h * art.girl.naturalWidth) / Math.max(1, art.girl.naturalHeight)
    const x = width * (portrait ? 1.008 : 0.955) - w + dx * 2.2
    const breath = f.reduced ? 0 : Math.sin(seconds * 1.9) * unit * 1.45
    const y = height * (portrait ? 0.575 : 0.503) + dy * 1.9 + height * map * 0.49 + breath
    girl = { x, y, w, h, angle: 0, alpha: 1 - smooth(0.03, 0.67, map) }
  }
  const sun = lighting(art && !art.dayImage ? undefined : f.hour, f.t)
  const coast = art?.scene === 'coast'
  const horizon = coast ? (portrait ? 0.573 : 0.531) : portrait ? 0.516 : 0.539
  const cloudX = mod(noise(f.seed) + seconds / (coast ? 147 : 215), 1)
  const cloudAlpha = 0.042 + 0.31 * sun.day + 0.17 * sun.dusk + (f.weather === 'rain' ? 0.19 : 0)
  return {
    width,
    height,
    unit,
    seconds,
    dark,
    rise,
    map,
    flash,
    light,
    rect,
    girl,
    art,
    f,
    sun,
    horizon,
    cloudX,
    cloudAlpha,
  }
}
