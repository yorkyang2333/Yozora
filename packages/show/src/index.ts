import type { ClockSnapshot } from '@yozora/clock'
import type { Cue, Script } from '@yozora/contracts'

export const actions: Record<string, readonly string[]> = {
  camera: ['pan'],
  light: ['flash'],
  fx: ['firework', 'meteor'],
  audio: ['bell', 'tick'],
  text: ['caption'],
}
const id = /^[A-Za-z0-9._-]{1,64}$/
const validId = (value: unknown) => typeof value === 'string' && id.test(value)
const record = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x)
const keys = (x: Record<string, unknown>, allowed: string[]) =>
  Object.keys(x).every((k) => allowed.includes(k))

/** The script format is deliberately data-only. Scripts never inject DOM or executable code. */
export function validScript(script: unknown): script is Script {
  if (
    !record(script) ||
    !keys(script, ['version', 'id', 'durationMs', 'cues']) ||
    script.version !== 1 ||
    script.durationMs !== 180000 ||
    !validId(script.id) ||
    !Array.isArray(script.cues) ||
    script.cues.length > 256
  )
    return false
  const ids = new Set<string>()
  const tracks = new Map<string, number>()
  if (!script.cues.every(record)) return false
  for (const cue of [...script.cues].sort((a, b) => Number(a.atMs) - Number(b.atMs))) {
    if (!keys(cue, ['id', 'durationMs', 'atMs', 'track', 'action', 'args'])) return false
    const { id, track, action, args, atMs, durationMs } = cue as unknown as Cue
    if (
      !validId(id) ||
      ids.has(id) ||
      typeof track !== 'string' ||
      !Object.hasOwn(actions, track) ||
      !actions[track].includes(action) ||
      !Number.isInteger(atMs) ||
      !Number.isInteger(durationMs) ||
      atMs < 0 ||
      atMs >= 180000 ||
      durationMs < 0 ||
      atMs + durationMs > 180000 ||
      (tracks.get(track) ?? 0) > atMs ||
      !record(args)
    )
      return false
    if (action === 'caption') {
      if (
        !keys(args, ['text']) ||
        typeof args.text !== 'string' ||
        !args.text.trim() ||
        [...args.text].length > 80 ||
        /\p{Cc}/u.test(args.text)
      )
        return false
    } else if (
      !keys(args, ['value']) ||
      ('value' in args &&
        (typeof args.value !== 'number' || !Number.isFinite(args.value) || args.value < 0 || args.value > 1))
    )
      return false
    ids.add(id)
    tracks.set(track, atMs + Math.max(1, durationMs))
  }
  return true
}

export function seedFor(eventKey: string, revision: string | number = 1, cueId = 'main') {
  let seed = 2166136261
  for (const c of [eventKey, revision, cueId].join('|')) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619)
  return seed >>> 0
}

const phases = [
  [-3600000, 'ordinary'],
  [-300000, 'lights'],
  [-120000, 'warmup'],
  [-60000, 'stars'],
  [-30000, 'clock'],
  [-15000, 'memories'],
  [-10000, 'farewell'],
  [-1000, 'countdown'],
  [0, 'last'],
  [3000, 'burst'],
  [10000, 'relay'],
  [20000, 'year'],
  [30000, 'greeting'],
  [60000, 'return'],
  [86400000, 'celebration'],
  [Infinity, 'ended'],
] as const
export interface ShowFrame extends ClockSnapshot {
  phase: (typeof phases)[number][1]
  seed: number
  digits?: string
  hideControls: boolean
  protected: boolean
  happy: boolean
  camera: number
  flash: number
  ambient: number
  active: Cue[]
}

const ease = (x: number) => {
  const y = Math.max(0, Math.min(1, x))
  return y * y * (3 - 2 * y)
}
function at(s: ClockSnapshot, script?: Script, revision?: number): ShowFrame {
  const { t } = s
  const elapsed = t + 120000
  const active =
    script && elapsed >= 0 && elapsed < 180000
      ? script.cues.filter((cue) => {
          const age = elapsed - cue.atMs
          return age >= 0 && age < Math.max(cue.durationMs, 100)
        })
      : []
  const protectedView = t >= -60000 && t < 30000
  const value = (action: string, fallback: number) =>
    Number(active.find((c) => c.action === action)?.args.value ?? fallback)
  return {
    ...s,
    phase: phases.find(([until]) => t < until)![1],
    seed: seedFor(s.eventKey, revision ?? script?.id ?? 1),
    digits: t >= -10000 && t < 0 ? String(Math.ceil(-t / 1000)) : undefined,
    hideControls: protectedView,
    protected: protectedView,
    happy: t >= 10000 && t < 60000,
    camera: value('pan', ease((t + 60000) / 30000) * (1 - ease((t - 30000) / 30000))),
    flash: value('flash', t >= 0 ? 1 - ease(t / 1350) : 0),
    ambient: 1 - ease((t + 120000) / 115000) + ease((t - 20000) / 20000),
    active,
  }
}
export function evaluate(s: ClockSnapshot, script?: Script, revision?: number) {
  return at(s, validScript(script) ? script : undefined, revision)
}

/** Freeze a private copy at T−120. Local rehearsal uses a separate runner from live. */
export class ShowRunner {
  private frozen?: { eventKey: string; script?: Script; revision?: number }
  frame(s: ClockSnapshot, script?: Script, revision?: number) {
    if (s.t < -120000 || s.t >= 60000) {
      this.frozen = undefined
      return at(s, undefined, revision)
    }
    if (this.frozen?.eventKey !== s.eventKey) {
      const copy: Script | undefined = validScript(script)
        ? { ...script, cues: script.cues.map((c) => ({ ...c, args: { ...c.args } })) }
        : undefined
      this.frozen = { eventKey: s.eventKey, script: copy, revision }
    }
    return at(s, this.frozen.script, this.frozen.revision)
  }
  reset() {
    this.frozen = undefined
  }
}
