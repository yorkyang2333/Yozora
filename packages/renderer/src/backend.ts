import type { Lights } from './fx/lights'
import type { Shot } from './scenes/layout'
import type { Tier } from './quality'

export interface Layers {
  coaches: HTMLCanvasElement[]
  sky: Lights
  front: Lights
  glow: Array<[number, number, number, number]>
  density: number
  post: boolean
  tier: Tier
  chart?: HTMLImageElement
  turn?: HTMLImageElement
  skybox?: HTMLCanvasElement
  dust?: { image: HTMLCanvasElement; x: number; y: number; w: number; h: number; alpha: number }
}
export interface Backend {
  draw(s: Shot, layers: Layers): void
  dispose(): void
}

export function turnAt(s: Shot) {
  return s.art?.scene === 'winter' && !s.f.reduced && s.f.t >= 20000 && s.f.t < 30000
}
