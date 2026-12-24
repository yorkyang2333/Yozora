import type { Lights } from './fx/lights'
import type { Shot } from './scenes/layout'
import type { Tier } from './quality'

export interface Layers {
  coaches: HTMLCanvasElement[]
  clouds: HTMLCanvasElement
  twilight?: HTMLCanvasElement
  capture: boolean
  fade: number
  sky: Lights
  front: Lights
  glow: Array<[number, number, number, number]>
  density: number
  post: boolean
  tier: Tier
  chart?: HTMLImageElement
  turn?: HTMLImageElement
  catching?: HTMLImageElement
  skybox?: HTMLCanvasElement
  dust?: { image: HTMLCanvasElement; x: number; y: number; w: number; h: number; alpha: number }
}
export interface Backend {
  draw(s: Shot, layers: Layers): void
  dispose(): void
}

export function turnAt(s: Shot) {
  return (
    s.art?.scene === 'winter' &&
    !s.f.staticPortrait &&
    !s.art.girl?.src.includes('/uploads/') &&
    !s.f.reduced &&
    s.f.t >= 20000 &&
    s.f.t < 30000
  )
}

export function catchingSnow(s: Shot) {
  const f = s.f
  return (
    s.art?.scene === 'winter' &&
    !f.staticPortrait &&
    !s.art.girl?.src.includes('/uploads/') &&
    f.character &&
    !f.reduced &&
    f.weather === 'snow' &&
    f.snowAt !== undefined &&
    f.now >= f.snowAt &&
    f.now - f.snowAt < 4300 &&
    f.t < -60000
  )
}
