export type Scene = 'winter' | 'coast'
export type Weather = 'snow' | 'rain' | 'clear'
export type Quality = 'auto' | 'low' | 'standard' | 'high' | 'ultra'
export type Locale = 'zh-CN' | 'zh-TW' | 'en' | 'ja'
export type Shape = 'chrysanthemum' | 'willow' | 'star' | 'heart'
export interface EventConfig {
  id: string
  mode: 'annual' | 'fixed'
  zone: string
  name?: string
  targetMs?: number
  endText?: string
  scriptRev?: number
}
export interface Settings {
  revision: number
  event: EventConfig
  defaults: { scene: Scene; weather: Weather; character: boolean; sound: boolean }
  features: { interaction: boolean; wishes: boolean; fireworks: boolean }
  moderation?: 'manual' | 'keyword'
  keywords?: string[]
  script?: Script
  assets?: Record<string, string>
}
export interface Cue {
  id: string
  atMs: number
  durationMs: number
  track: string
  action: string
  args: Record<string, unknown>
}
export interface Script {
  id: string
  version: number
  durationMs: number
  cues: Cue[]
}
export interface Post {
  id: string
  kind: 'wish' | 'blessing'
  alias: string
  body: string
  trajectory?: string
  state: string
  createdAt: number
  liked: boolean
  count: number
  mine: boolean
}
export interface Firework {
  x: number
  y: number
  power: number
  shape: Shape
  color: string
  seed: number
  clientId?: string
}
export interface SceneLighting {
  /** Local wall time as fractional hours. Omit for the original night art. */
  hour?: number
  /** Still portraits are composed by the client, separately from the scene. */
  staticPortrait?: boolean
}
export interface RenderFrame extends SceneLighting {
  now: number
  t: number
  year: number
  seed: number
  reduced: boolean
  weather: Weather
  character: boolean
  map: boolean
  snowAt?: number
  digits?: string
  camera?: number
  flash?: number
}
export interface Stage {
  init(canvas: HTMLCanvasElement): Promise<void>
  loadScene(
    scene: Scene,
    portrait: boolean,
    assets?: Record<string, string>,
    existing?: HTMLImageElement,
    additions?: SceneLighting,
  ): Promise<void>
  resize(width: number, height: number, dpr: number): void
  render(frame: RenderFrame): void
  setQuality(level: Quality): void
  pointer(x: number, y: number): void
  fire(fw: Firework, now: number): void
  meteor(now: number): void
  dispose(): void
}
