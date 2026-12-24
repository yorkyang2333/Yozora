import { expect, test } from 'vitest'
import { baseline, midnight } from './index'
test('reference time until Shanghai New Year', () =>
  expect(midnight - baseline).toBe((7 * 86400 + 3 * 3600 + 18 * 60 + 32) * 1000))
