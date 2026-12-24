import { expect, test } from 'vitest'
import { portraitViews, portraitIds } from '../portraits'
import { appearance, chargedPower, localHour, phaseOpacity, portraitBox, sceneImage } from './presentation'
import { midnight } from '@yozora/fixtures'
test('choosing a view overrides a legacy scene default without changing identity', () => {
  for (const companion of portraitIds)
    for (const facing of portraitViews) {
      const pref = { companion, facing, coast: false, showCompanion: true }
      const winter = appearance(pref, 'winter', true)
      expect(appearance(pref, 'coast', false, '/uploads/other.webp')).toEqual(winter)
      expect(winter).toEqual({ id: companion, facing, visible: true, custom: false })
      expect(appearance({ ...pref, showCompanion: false }, 'coast', true)).toEqual({
        ...winter,
        visible: false,
      })
    }
  const legacy = { companion: '', facing: 'back', winter: false } as const
  expect(appearance(legacy, 'winter', true).visible).toBe(false)
  expect(appearance(legacy, 'coast', true, '/uploads/character.webp').custom).toBe(true)
})
test.each([
  [320, 568],
  [390, 844],
  [844, 390],
  [1440, 810],
  [1920, 1080],
])('the portrait stays out of the clock at %i × %i', (w, h) => {
  for (const ratio of [0.28, 0.46, 0.54, 0.83, 1.05]) {
    const box = portraitBox(w, h, ratio)
    expect(h - box.height - box.bottom).toBeGreaterThanOrEqual(h * 0.49)
    expect(box.width / box.height).toBeCloseTo(ratio)
    expect(w - box.right - box.width * 0.5).toBeGreaterThan(w * 0.69)
  }
})
test('wall hour and direction-specific image follow the selected zone without moving the target', () => {
  expect(localHour(midnight, 'Asia/Shanghai')).toBe(0)
  expect(localHour(midnight, 'Asia/Tokyo')).toBe(1)
  expect(localHour(midnight + 500, 'UTC')).toBeCloseTo(16 + 0.5 / 3600, 6)
  expect(sceneImage('winter', true, true)).toBe('/art/winter-day-mobile.webp')
  expect(sceneImage('coast', false, false)).toBe('/art/coast.webp')
})
test('virtual jumps sample phase opacity and charging has fixed end stops', () => {
  expect(phaseOpacity(-15000)).toBe(0)
  expect(phaseOpacity(-13000)).toBe(1)
  expect(phaseOpacity(-10750)).toBeCloseTo(0.5)
  expect(phaseOpacity(12000)).toBe(1)
  expect(chargedPower(-1)).toEqual(chargedPower(300))
  expect(chargedPower(900)).toBeCloseTo(0.71)
  expect(chargedPower(4000)).toBe(1)
})
