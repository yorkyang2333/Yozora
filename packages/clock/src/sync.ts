export interface Sample {
  m0: number
  s1: number
  s2: number
  m3: number
}
export interface Diagnostics {
  source: 'device' | 'server' | 'holdover'
  rtt: number
  spread: number
  drift: number
  lastSync: number
  uncertain: boolean
}

const TIMEOUT = 2000
export function measure({ m0, s1, s2, m3 }: Sample) {
  const rtt = m3 - m0 - (s2 - s1)
  if (
    !Number.isSafeInteger(s1) ||
    !Number.isSafeInteger(s2) ||
    s2 < s1 ||
    !Number.isFinite(rtt) ||
    rtt < 0 ||
    m3 - m0 > TIMEOUT
  )
    return
  return { rtt, offset: (s1 - m0 + (s2 - m3)) / 2 }
}

export function estimate(samples: Sample[]) {
  const top = samples
    .map(measure)
    .filter((s) => s !== undefined)
    .sort((a, b) => a.rtt - b.rtt)
    .slice(0, 3)
  if (top.length < 3) return
  const rtt = top[1].rtt
  top.sort((a, b) => a.offset - b.offset)
  const spread = top[2].offset - top[0].offset
  return { offset: top[1].offset, rtt, spread, uncertain: rtt / 2 + spread > 50 }
}

export interface ClockOptions {
  offline?: boolean
  mono?: () => number
  wall?: () => number
  sample?: (signal: AbortSignal) => Promise<{ s1: number; s2: number }>
}

async function requestTime(signal: AbortSignal) {
  const response = await fetch('/api/v1/time', { cache: 'no-store', signal })
  if (!response.ok) throw new Error('Clock unavailable')
  return response.json() as Promise<{ s1: number; s2: number }>
}

export function createClock({
  offline = false,
  mono = () => performance.now(),
  wall = Date.now,
  sample = requestTime,
}: ClockOptions = {}) {
  let anchor = mono(),
    wallAnchor = wall(),
    offset = wallAnchor - anchor,
    desired = offset
  let target = Infinity,
    nextThreshold = -1
  let lastServerInstant = -Infinity
  let interrupted = 0
  let running = false,
    disposed = false
  let job: Promise<void> | undefined,
    cancel: AbortController | undefined,
    timeout: ReturnType<typeof setTimeout> | undefined
  let state: Diagnostics = { source: 'device', rtt: 0, spread: 0, lastSync: 0, drift: 0, uncertain: true }
  const thresholds = [120_000, 20_000]
  function locked(at: number) {
    return state.lastSync > 0 && at >= target - 10_000 && at < target
  }
  function now() {
    const m = mono()
    const delta = Math.max(0, m - anchor)
    const wallNow = wall()
    const paused = wallNow - wallAnchor - delta
    anchor = m
    wallAnchor = wallNow
    if (
      paused > 2000 &&
      (delta > 1000 || typeof document === 'undefined' || document.hidden || state.source === 'device')
    ) {
      // WebKit and some platforms pause the monotonic timer during system sleep.
      offset += paused
      desired = offset
      if (running) void sync()
    } else if (!locked(m + offset)) {
      const step = delta * 0.01 // at most 10 ms correction each second
      offset += Math.max(-step, Math.min(step, desired - offset))
    }
    // Initial calibration can replace an incorrect device clock. Subsequent backward
    // corrections re-anchor the mapping immediately but hold the last displayed instant
    // until the corrected mapping catches up, so the final countdown cannot rewind.
    const instant = state.lastSync ? Math.max(lastServerInstant, m + offset) : m + offset
    if (state.lastSync) lastServerInstant = instant
    if (
      running &&
      nextThreshold >= 0 &&
      nextThreshold < thresholds.length &&
      instant >= target - thresholds[nextThreshold]
    ) {
      nextThreshold++
      void sync()
    }
    return instant
  }
  function setTarget(ms: number) {
    if (ms === target) return
    target = ms
    nextThreshold = thresholds.findIndex((t) => target - t > mono() + offset)
  }
  async function sampleBatch() {
    const epoch = interrupted
    const samples: Sample[] = []
    for (let i = 0; i < 7 && !disposed && epoch === interrupted; i++) {
      const controller = new AbortController()
      cancel = controller
      const timer = setTimeout(() => controller.abort(), TIMEOUT)
      const start = wall(),
        m0 = mono()
      try {
        const { s1, s2 } = await sample(controller.signal)
        const m3 = mono()
        if (!controller.signal.aborted && Math.abs(wall() - start - (m3 - m0)) < 100)
          samples.push({ m0, m3, s1, s2 })
      } catch {
        if (disposed || controller.signal.aborted || (typeof navigator !== 'undefined' && !navigator.onLine))
          break
      } finally {
        clearTimeout(timer)
      }
    }
    if (disposed || epoch !== interrupted) return
    const result = estimate(samples)
    if (!result) {
      state = { ...state, source: state.lastSync ? 'holdover' : 'device', uncertain: true }
      return
    }
    const drift = result.offset - offset
    const m = mono()
    if (!state.lastSync || Math.abs(drift) >= 250) offset = desired = result.offset
    else if (!locked(m + offset)) desired = result.offset
    anchor = m
    wallAnchor = wall()
    state = {
      source: 'server',
      lastSync: m + result.offset,
      rtt: result.rtt,
      spread: result.spread,
      drift,
      uncertain: result.uncertain,
    }
  }
  function sync(): Promise<void> {
    if (disposed || offline) return Promise.resolve()
    job ??= sampleBatch().finally(() => {
      job = undefined
    })
    return job
  }
  function schedule() {
    if (disposed || !running || offline) return
    timeout = setTimeout(
      () => {
        if (typeof document === 'undefined' || !document.hidden) void sync()
        schedule()
      },
      55_000 + Math.random() * 10_000,
    )
  }
  function onWake() {
    if (typeof document !== 'undefined' && document.hidden) {
      interrupted++
      cancel?.abort()
      return
    }
    const gap = wall() - wallAnchor - (mono() - anchor)
    if (gap > 2000) {
      offset += gap
      desired = offset
      anchor = mono()
      wallAnchor = wall()
    }
    if (job && cancel?.signal.aborted) void job.then(() => sync())
    else void sync()
  }
  function onOffline() {
    interrupted++
    state = { ...state, source: state.lastSync ? 'holdover' : 'device', uncertain: true }
    cancel?.abort()
  }
  function start() {
    if (disposed || running) return
    running = true
    if (typeof window !== 'undefined') {
      document.addEventListener('visibilitychange', onWake)
      window.addEventListener('pageshow', onWake)
      window.addEventListener('online', onWake)
      window.addEventListener('offline', onOffline)
    }
    void sync()
    schedule()
  }
  function dispose() {
    disposed = true
    running = false
    cancel?.abort()
    clearTimeout(timeout)
    if (typeof window !== 'undefined') {
      document.removeEventListener('visibilitychange', onWake)
      window.removeEventListener('pageshow', onWake)
      window.removeEventListener('online', onWake)
      window.removeEventListener('offline', onOffline)
    }
  }
  return { now, start, setTarget, sync, dispose, diagnostics: (): Diagnostics => ({ ...state }) }
}
