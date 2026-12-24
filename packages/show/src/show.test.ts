import { expect, test } from 'vitest'
import { defaults, midnight } from '@yozora/fixtures'
import { snapshot } from '@yozora/clock'
import { evaluate, ShowRunner, validScript } from './index'
const snap = (t: number) => snapshot(midnight + t, defaults.event)
const cue = {
  track: 'camera',
  action: 'pan',
  args: { value: 0.4 },
  atMs: 120000,
  id: 'cam',
  durationMs: 3000,
}
const script = { id: 'scene', version: 1, durationMs: 180000, cues: [cue] }

test('A06 seek to each boundary directly', () => {
  expect(evaluate(snap(-10000)).digits).toBe('10')
  expect(evaluate(snap(-1000)).digits).toBe('1')
  expect(evaluate(snap(-1)).digits).toBe('1')
  expect(evaluate(snap(0)).digits).toBeUndefined()
  expect(evaluate(snap(3000)).phase).toBe('relay')
  expect(evaluate(snap(12000))).toMatchObject({ phase: 'year', happy: true, hideControls: true })
  expect(evaluate(snap(30000)).protected).toBe(false)
  expect(evaluate(snap(60000)).phase).toBe('celebration')
})
test('script parser rejects unknown fields, invalid ranges and conflicts', () => {
  expect(validScript(script)).toBe(true)
  for (const invalid of [
    { code: 'alert()' },
    { action: 'constructor' },
    { track: '__proto__' },
    { durationMs: 999999 },
    { atMs: -1 },
    { args: { value: 1.1 } },
    { args: { code: 'js' } },
  ]) {
    expect(validScript({ ...script, cues: [{ ...cue, ...invalid }] })).toBe(false)
  }
  expect(validScript({ ...script, cues: [cue, { ...cue, id: 'overlap' }] })).toBe(false)
})
test('script and seed freeze through the live run, separately from rehearsals', () => {
  const runner = new ShowRunner()
  const draft = { ...script, cues: [{ ...cue, args: { value: 0.71 } }] }
  const before = runner.frame(snap(-120000), draft, 1)
  draft.cues[0].args.value = 0.99
  const live = runner.frame(snap(10), draft, 2)
  expect(live.camera).toBe(0.71)
  expect(live.seed).toBe(before.seed)
  expect(new ShowRunner().frame(snap(10), draft).camera).toBe(0.99)
  expect(runner.frame(snap(3000), draft).active).toHaveLength(0)
})
