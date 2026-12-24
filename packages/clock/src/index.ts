export * from './calendar'
export * from './sync'

/** A rehearsal has no network or event bus. Seeking affects this instance alone. */
export class VirtualClock {
  private base: number
  private at: number
  private active: boolean
  constructor(
    readonly targetMs: number,
    t = -60000,
    playing = true,
    private mono = () => performance.now(),
  ) {
    this.base = t
    this.at = mono()
    this.active = playing
  }
  get playing() {
    return this.active
  }
  now() {
    return this.targetMs + this.base + (this.active ? this.mono() - this.at : 0)
  }
  seek(t: number) {
    if (!Number.isFinite(t)) throw new RangeError('Invalid playhead')
    this.base = t
    this.at = this.mono()
  }
  pause() {
    if (!this.active) return
    this.base = this.now() - this.targetMs
    this.active = false
  }
  play() {
    if (this.active) return
    this.at = this.mono()
    this.active = true
  }
}
