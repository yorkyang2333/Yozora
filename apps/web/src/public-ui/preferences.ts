import { reactive, watch } from 'vue'
import { read, save } from '../locales'
import type { Scene, Weather, Quality, Shape } from '@yozora/contracts'
export const preferences = reactive({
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
watch(preferences, (p) => save('preferences', p))
export type Panel =
  'settings' | 'scene' | 'wish' | 'blessing' | 'history' | 'memory' | 'share' | 'sound' | 'pack' | ''
