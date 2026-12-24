import type { Scene } from '@yozora/contracts'
import { wallDateTime } from '@yozora/clock'
import { isPortraitId, isPortraitView, type PortraitId, type PortraitView } from '../portraits'

export type Appearance = {
  companion: PortraitId | ''
  facing: PortraitView
  showCompanion?: boolean
  winter?: boolean
  coast?: boolean
}
export function appearance(p: Appearance, scene: Scene, enabled: boolean, custom?: string) {
  const chosen = isPortraitId(p.companion)
  const id: PortraitId = (chosen && p.companion) || 'kimi'
  const facing = isPortraitView(p.facing) ? p.facing : 'back'
  const visible = p.showCompanion ?? p[scene] ?? (chosen || enabled)
  return { id, facing, visible, custom: !!custom && !chosen }
}

export function localHour(ms: number, zone: string) {
  const hms = wallDateTime(ms, zone).slice(11).split(':').map(Number)
  return hms[0] + hms[1] / 60 + hms[2] / 3600 + (ms - Math.floor(ms / 1000) * 1000) / 3600000
}

/** Shape and opacity of show captions follow the playhead, including a paused preview. */
export function phaseOpacity(t: number) {
  if (t >= -15000 && t < -10000) return Math.min(1, (t + 15000) / 1000, (-10000 - t) / 1500)
  if (t >= 10000 && t < 30000) return Math.min(1, (t - 9400) / 1200)
  return 1
}
export function sceneImage(scene: Scene, vertical: boolean, daylight: boolean) {
  return '/art/' + scene + (daylight ? '-day' : '') + (vertical ? '-mobile' : '') + '.webp'
}
export function chargedPower(elapsed: number) {
  return 0.42 + 0.58 * Math.min(1, Math.max(0, (elapsed - 300) / 1200))
}

/** Frame the upper body in the foreground, leaving the sky and central clock open.
 * The lower hem extends past the screen edge rather than floating over the scenery. */
export function portraitBox(w: number, h: number, ratio: number) {
  const tall = h > w
  const visible = Math.min(h * (tall ? 0.468 : 0.5), (w * 0.78) / (ratio * 1.06))
  const height = Math.max(
    visible * 1.06,
    Math.min(h * (tall ? 0.64 : 0.86), (w * (tall ? 0.57 : 0.28)) / ratio),
  )
  const width = height * ratio
  const right = Math.max(-width * 0.2, w * (tall ? 0.165 : 0.131) - width * 0.5)
  return { width, height, right, bottom: visible - height }
}
