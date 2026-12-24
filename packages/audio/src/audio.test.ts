import { expect, test, vi } from 'vitest'
import { snapshot } from '@yozora/clock'
import { evaluate } from '@yozora/show'
import { defaults, midnight } from '@yozora/fixtures'
import { createAudio, SoundLedger, musicPosition } from './index'
const frame = (t: number) => evaluate(snapshot(midnight + t, defaults.event))

test('A02 midnight is heard once per run even across a backward clock correction', () => {
  const ledger = new SoundLedger()
  expect(ledger.step(frame(-1100))).toEqual([])
  expect(ledger.step(frame(-995))[0].sound).toBe('tick')
  ledger.step(frame(-15))
  expect(ledger.step(frame(15))[0].sound).toBe('bell')
  expect(ledger.step(frame(35))).toEqual([])
  ledger.step(frame(-15))
  expect(ledger.step(frame(15))).toEqual([])
  ledger.step(frame(-15), 'new-run')
  expect(ledger.step(frame(15), 'new-run')[0].sound).toBe('bell')
})
test('A04 late arrivals and seeking across the boundary are silent', () => {
  const ledger = new SoundLedger()
  expect(ledger.step(frame(0))).toHaveLength(0)
  ledger.step(frame(-5000))
  expect(ledger.step(frame(12000))).toHaveLength(0)
  ledger.step(frame(-5000))
  expect(ledger.step(frame(1))).toHaveLength(0)
})
test('music waits, aligns to the climax, ends or loops a selected region', () => {
  const opts = { climaxMs: 3000 }
  expect(musicPosition(-4000, 10000, opts)).toBeUndefined()
  expect(musicPosition(0, 10000, opts)?.atMs).toBe(3000)
  expect(musicPosition(7000, 10000, opts)).toBeUndefined()
  expect(musicPosition(7000, 10000, { ...opts, loopStartMs: 2000, loopEndMs: 8000 })?.atMs).toBe(4000)
})
test('silent fallback never fetches audio before a gesture or without Web Audio', async () => {
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  vi.stubGlobal('AudioContext', undefined)
  try {
    const engine = createAudio()
    engine.scene('coast')
    await engine.music('/uploads/music')
    engine.frame(frame(-1))
    expect(await engine.unlock()).toBe(false)
    expect(request).not.toHaveBeenCalled()
    engine.dispose()
  } finally {
    vi.unstubAllGlobals()
  }
})
