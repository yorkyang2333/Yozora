import { expect, test } from 'vitest'
import { baseline, midnight } from './index'
test('reference time until Shanghai New Year', () =>
  expect(midnight - baseline).toBe((7 * 86400 + 3 * 3600 + 18 * 60 + 32) * 1000))

import type { RenderFrame, Stage } from '@yozora/contracts'
import { legacyFrame, afternoonFrame } from './index'

test('existing and daylight frames use the same stage and optional loading inputs', () => {
  const frames: RenderFrame[] = [legacyFrame, afternoonFrame]
  const inputs: Parameters<Stage['loadScene']>[] = [
    ['winter', true],
    ['coast', false, undefined, undefined, { hour: 15, staticPortrait: true }],
  ]
  expect(frames.map((f) => f.hour)).toEqual([undefined, 15])
  expect(inputs[1][4]?.staticPortrait).toBe(true)
})
