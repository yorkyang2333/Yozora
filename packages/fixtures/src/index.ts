import type { Settings } from '@yozora/contracts'
export const baseline = Date.parse('2026-12-24T20:41:28+08:00')
export const midnight = Date.parse('2027-01-01T00:00:00+08:00')
export const defaults: Settings = {
  revision: 1,
  event: { id: 'ny', mode: 'annual', zone: 'Asia/Shanghai' },
  defaults: { scene: 'winter', weather: 'snow', character: true, sound: false },
  features: { interaction: true, wishes: true, fireworks: true },
}

// Existing recordings without an hour keep the original night palette.
export const legacyFrame = {
  now: baseline,
  t: baseline - midnight,
  year: 2027,
  seed: 42,
  reduced: false,
  weather: 'snow',
  character: true,
  map: false,
} as const
export const afternoonFrame = { ...legacyFrame, hour: 15, staticPortrait: true } as const
