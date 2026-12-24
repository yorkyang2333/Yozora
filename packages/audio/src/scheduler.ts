import type { ShowFrame } from '@yozora/show'

export type Track = 'ambient' | 'effects' | 'countdown' | 'music'
export interface MusicOptions {
  climaxMs?: number
  loopStartMs?: number
  loopEndMs?: number
  fadeMs?: number
}
export type Effect = 'firework' | 'train'
export type Sound = Effect | 'tick' | 'bell'

/** Calculate on the original source timeline, not the time when downloading finished. */
export function musicPosition(t: number, durationMs: number, options: MusicOptions = {}) {
  const start = options.loopStartMs ?? 0,
    end = options.loopEndMs ?? 0
  const position = t + (options.climaxMs ?? 0)
  if (![start, end, position, durationMs].every(Number.isFinite) || position < 0 || durationMs <= 0) return
  const loop = start >= 0 && end > start && end <= durationMs
  if (!loop && position >= durationMs) return
  const atMs = loop && position >= end ? start + ((position - start) % (end - start)) : position
  return { atMs, loop, loopStartMs: start, loopEndMs: end }
}

interface Hit {
  sound: Sound
  volume: number
}
const MAX_LATE = 100
/** One-shot sound dispatch is edge-triggered. A seek never replays skipped or previously heard cues. */
export class SoundLedger {
  private runs = new Map<string, Set<string>>()
  private last?: { id: string; t: number }
  resetPosition() {
    this.last = undefined
  }
  step(frame: ShowFrame, id = frame.eventKey): Hit[] {
    const hits: Hit[] = []
    const { t } = frame
    const from = this.last?.id === id ? this.last.t : undefined
    this.last = { id, t }
    if (from === undefined || t <= from || t - from > 350 || t < -120000 || t >= 60000) return hits
    let played = this.runs.get(id)
    if (!played) {
      if (this.runs.size >= 64) this.runs.delete(this.runs.keys().next().value!)
      played = new Set<string>()
      this.runs.set(id, played)
    }
    const emit = (sound: Sound, at: number, key: string, volume: number) => {
      if (at <= from || t < at || t - at >= MAX_LATE || played.has(key)) return
      played.add(key)
      if (!hits.some((h) => h.sound === sound)) hits.push({ sound, volume })
    }
    const sec = Math.floor(t / 1000)
    if (sec >= -60 && sec < 0) emit('tick', sec * 1000, 'tick:' + sec, sec >= -5 ? 0.9 : 0.48)
    if (sec === 0) emit('bell', 0, 'midnight', 1)
    if (sec >= 3 && sec < 30 && sec % 2 === 1) emit('firework', sec * 1000, 'relay:' + sec, 0.42)
    for (const cue of frame.active) {
      const action = cue.action
      if (action === 'tick' || action === 'bell' || action === 'firework') {
        emit(action, cue.atMs - 120000, 'cue:' + cue.id, Number(cue.args.value ?? 1))
      }
    }
    return hits
  }
}
