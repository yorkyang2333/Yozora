import type { Scene } from '@yozora/contracts'
import type { ShowFrame } from '@yozora/show'
import {
  musicPosition,
  SoundLedger,
  type Track,
  type Sound,
  type Effect,
  type MusicOptions,
} from './scheduler'
export * from './scheduler'

interface Voice {
  source: AudioBufferSourceNode
  volume: GainNode
}
const levels: Record<Track, number> = { ambient: 0.52, countdown: 0.8, effects: 0.58, music: 0.65 }
const clamp = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0)

/** No network traffic and no AudioContext creation until unlock() is called from a gesture. */
export function createAudio() {
  let ctx: AudioContext | undefined, master: GainNode | undefined
  const tracks = new Map<Track, GainNode>()
  const gains = { ...levels }
  const mutedTracks = new Set<Track>()
  const buffers = new Map<Scene | Sound, AudioBuffer>()
  const requests = new Set<string>()
  const voices = new Set<Voice>()
  const ledger = new SoundLedger()
  const controller = new AbortController()
  let ambient: Voice | undefined,
    currentScene: Scene = 'winter',
    audibleScene: Scene | undefined
  let muted = false,
    disposed = false,
    enabled = false,
    hidden = false
  let ambience = 1
  let musicSource: File | string | null = null,
    musicOptions: MusicOptions = {}
  let musicBuffer: AudioBuffer | undefined,
    playing: Voice | undefined,
    musicVersion = 0
  let lastPlayhead = 0,
    scheduledAt = 0,
    playRun = ''
  const visible = () => typeof document === 'undefined' || !document.hidden
  function ramp(node: GainNode | undefined, gain: number, duration = 0.04) {
    if (!node || !ctx) return
    const param = node.gain
    const when = ctx.currentTime
    const current = param.value
    param.cancelScheduledValues(when)
    param.setValueAtTime(current, when)
    param.linearRampToValueAtTime(clamp(gain), when + duration)
  }
  function updateTrack(track: Track) {
    ramp(tracks.get(track), mutedTracks.has(track) ? 0 : gains[track] * (track === 'ambient' ? ambience : 1))
  }
  function setGain(track: Track, gain: number) {
    gains[track] = clamp(gain)
    updateTrack(track)
  }
  function muteTrack(track: Track, mute: boolean) {
    if (mute) mutedTracks.add(track)
    else mutedTracks.delete(track)
    updateTrack(track)
  }
  function mute(value: boolean) {
    muted = value
    ramp(master, muted || hidden ? 0 : 1)
    if (muted) ledger.resetPosition()
  }
  function voice(buffer: AudioBuffer, track: Track, volume: number): Voice | undefined {
    if (!ctx || disposed || !tracks.has(track)) return
    const source = ctx.createBufferSource()
    source.buffer = buffer
    const level = ctx.createGain()
    level.gain.value = clamp(volume)
    source.connect(level)
    level.connect(tracks.get(track)!)
    const v = { source, volume: level }
    voices.add(v)
    source.onended = () => {
      source.disconnect()
      level.disconnect()
      voices.delete(v)
    }
    return v
  }
  function stop(v: Voice | undefined, fade = 0.05) {
    if (!ctx || !v || !voices.has(v)) return
    ramp(v.volume, 0, fade)
    v.source.stop(ctx.currentTime + fade + 0.01)
  }
  function switchScene() {
    if (!enabled || !ctx || disposed || audibleScene === currentScene) return
    const buffer = buffers.get(currentScene)
    if (!buffer) return
    const next = voice(buffer, 'ambient', 0)
    if (!next) return
    next.source.loop = true
    next.source.start()
    ramp(next.volume, 1, 1.2)
    stop(ambient, 1.2)
    ambient = next
    audibleScene = currentScene
  }
  async function load(name: Scene | Sound) {
    if (!ctx || !enabled || disposed || requests.has(name) || buffers.has(name)) return
    requests.add(name)
    try {
      const res = await fetch('/sounds/' + name + '.mp3', { signal: controller.signal })
      if (!res.ok) return
      const buffer = await ctx.decodeAudioData(await res.arrayBuffer())
      if (disposed) return
      buffers.set(name, buffer)
      if (name === currentScene) switchScene()
    } catch {
      /* A missing optional file never interrupts the visual show. */
    } finally {
      requests.delete(name)
    }
  }
  function scene(name: Scene) {
    currentScene = name
    if (!enabled) return
    switchScene()
    void load(name)
  }
  function hit(sound: Sound, gain = 1) {
    if (!enabled || muted || hidden || disposed || !ctx || ctx.state !== 'running' || voices.size >= 32)
      return
    const buffer = buffers.get(sound)
    if (!buffer) return
    const channel = sound === 'bell' || sound === 'tick' ? 'countdown' : 'effects'
    voice(buffer, channel, gain)?.source.start()
  }
  function effect(sound: Effect) {
    hit(sound)
  }

  async function decodeMusic(version: number) {
    const source = musicSource
    if (!source || !enabled || !ctx || disposed) return true
    try {
      let data: ArrayBuffer
      if (typeof source === 'string') {
        const url = new URL(source, location.origin)
        if (url.origin !== location.origin || !url.pathname.startsWith('/uploads/')) return false
        const res = await fetch(url, { signal: controller.signal, redirect: 'error' })
        if (!res.ok) return false
        data = await res.arrayBuffer()
      } else {
        if (source.size > 64 * 1024 * 1024) return false
        data = await source.arrayBuffer()
      }
      if (version !== musicVersion || disposed) return false
      const buffer = await ctx.decodeAudioData(data)
      if (version !== musicVersion || disposed) return false
      musicBuffer = buffer
      return true
    } catch {
      return false
    }
  }
  async function music(file: File | string | null, options: MusicOptions = {}) {
    if (disposed) return false
    const version = ++musicVersion
    stop(playing, 0.15)
    playing = undefined
    musicBuffer = undefined
    musicSource = file
    musicOptions = { ...options }
    return decodeMusic(version)
  }
  function alignMusic(t: number, id: string) {
    if (!ctx || !musicBuffer) return
    const position = musicPosition(t, musicBuffer.duration * 1000, musicOptions)
    const fade = Math.min(10, Math.max(0, musicOptions.fadeMs ?? 600) / 1000)
    if (!position) {
      if (playing) stop(playing)
      playing = undefined
      return
    }
    if (
      playing &&
      id === playRun &&
      Math.abs(t - lastPlayhead - (ctx.currentTime - scheduledAt) * 1000) < 180
    )
      return
    stop(playing)
    playing = voice(musicBuffer, 'music', 0)
    if (!playing) return
    const { source, volume } = playing
    source.loop = position.loop
    if (position.loop) {
      source.loopStart = position.loopStartMs / 1000
      source.loopEnd = position.loopEndMs / 1000
    }
    scheduledAt = ctx.currentTime
    lastPlayhead = t
    playRun = id
    const remaining = musicBuffer.duration - position.atMs / 1000
    const duration = position.loop ? fade : Math.min(fade, remaining / 2)
    source.start(scheduledAt, position.atMs / 1000)
    ramp(volume, 1, duration)
    if (!position.loop) {
      volume.gain.setValueAtTime(1, scheduledAt + remaining - duration)
      volume.gain.linearRampToValueAtTime(0, scheduledAt + remaining)
    }
  }
  function frame(show: ShowFrame, runId = show.eventKey) {
    if (!enabled || muted || hidden || disposed || !ctx || ctx.state !== 'running') return
    if (
      Math.abs(ambience - show.ambient) > 0.001 ||
      (ambience !== show.ambient && (show.ambient === 1 || show.ambient === 0))
    ) {
      ambience = show.ambient
      updateTrack('ambient')
    }
    for (const cue of ledger.step(show, runId)) hit(cue.sound, cue.volume)
    alignMusic(show.t, runId)
  }
  function onVisibility() {
    hidden = !visible()
    ledger.resetPosition()
    if (!ctx) return
    ramp(master, muted || hidden ? 0 : 1)
    if (hidden) {
      stop(playing)
      playing = undefined
    } else if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {})
    }
  }
  async function unlock() {
    if (disposed || typeof AudioContext === 'undefined') return false
    try {
      if (!ctx) {
        ctx = new AudioContext()
        master = ctx.createGain()
        hidden = !visible()
        master.gain.value = muted || hidden ? 0 : 1
        master.connect(ctx.destination)
        for (const track of Object.keys(gains) as Track[]) {
          const gain = ctx.createGain()
          gain.gain.value = mutedTracks.has(track) ? 0 : gains[track]
          gain.connect(master)
          tracks.set(track, gain)
        }
        if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility)
      }
      await ctx.resume()
      if (disposed || ctx.state !== 'running') return false
      const initial = !enabled
      enabled = true
      if (initial) void decodeMusic(musicVersion)
      for (const name of ['bell', 'tick', currentScene, 'firework', 'train'] as const) void load(name)
      return true
    } catch {
      return false
    }
  }
  function dispose() {
    disposed = true
    enabled = false
    controller.abort()
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility)
    for (const { source, volume } of voices) {
      source.onended = null
      source.stop()
      source.disconnect()
      volume.disconnect()
    }
    voices.clear()
    for (const gain of tracks.values()) gain.disconnect()
    tracks.clear()
    master?.disconnect()
    buffers.clear()
    musicSource = null
    musicBuffer = undefined
    if (ctx && ctx.state !== 'closed') void ctx.close().catch(() => {})
    ctx = undefined
  }
  return { unlock, mute, setGain, muteTrack, scene, effect, frame, music, dispose }
}
