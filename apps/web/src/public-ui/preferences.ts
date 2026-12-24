import { proxy } from 'valtio/vanilla'
import type { PortraitId, PortraitView } from '../portraits'
import { read } from '../locales'
import type { Scene, Weather, Quality, Shape } from '@yozora/contracts'
export const preferences = proxy({
  companion: '' as PortraitId | '',
  facing: 'back' as PortraitView,
  showCompanion: undefined as boolean | undefined,
  scene: '' as Scene | '',
  weather: '' as Weather | '',
  winter: undefined as boolean | undefined,
  coast: undefined as boolean | undefined,
  zone: '',
  quality: 'auto' as Quality,
  projection: false,
  reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
  follow: true,
  activity: 'standard' as 'standard' | 'quiet' | 'lively',
  color: '#ffd08a',
  shape: 'chrysanthemum' as Shape,
  gains: { ambient: 0.52, countdown: 0.8, effects: 0.58, music: 0.65 },
  extras: true,
  birthday: '',
  alias: '',
  anonymous: false,
  trajectory: 'left',
  remember: false,
  watermark: true,
  ...read('preferences', {}),
})

export type Panel =
  | 'settings'
  | 'scene'
  | 'wish'
  | 'blessing'
  | 'history'
  | 'memory'
  | 'share'
  | 'sound'
  | 'pack'
  | 'companion'
  | ''
