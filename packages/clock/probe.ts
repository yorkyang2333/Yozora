import type { Stage } from '@yozora/contracts'
import { createClock, snapshot } from './src'
import { evaluate } from '../show/src'
export { percentile, simulate } from './simulation'
export interface Measurement {
  trial: number
  skew: number
  chosenRtt: number
  spread: number
  uncertain: boolean
  signedClockError: number
  callbackError: number
  submissionError: number | null
  elementPaintError: number | null
}

/**
 * Use a real clock and live Go time samples. A fresh, large DOM label at the burst
 * transition lets Chromium report paint separately from the JS callback.
 */
export async function measurePaint(trials: number, stage?: Stage) {
  const rows: Measurement[] = []
  const targets: number[] = []
  const painted = new Map<string, number>()
  let observer: PerformanceObserver | undefined
  if (PerformanceObserver.supportedEntryTypes.includes('element')) {
    observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const { identifier, renderTime } = entry as PerformanceEntry & {
          identifier: string
          renderTime: number
        }
        if (renderTime > 0) painted.set(identifier, performance.timeOrigin + renderTime)
      }
    })
    observer.observe({ type: 'element', buffered: true })
  }
  const output = document.createElement('main')
  document.body.append(output)
  try {
    for (let trial = 1; trial <= trials; trial++) {
      const skew = trial % 2 === 0 ? 300000 : -300000
      const clock = createClock({ wall: () => Date.now() + skew })
      try {
        await clock.sync()
        const { source, rtt, spread, uncertain } = clock.diagnostics()
        if (source !== 'server') throw Error('Too few valid /time samples')
        const signedClockError = clock.now() - Date.now()
        const targetMs = Date.now() + 125
        const event = { id: 'bench', mode: 'fixed' as const, zone: 'Asia/Shanghai', targetMs }
        targets[trial] = targetMs
        clock.setTarget(targetMs)
        const started = performance.now()
        let submissionError: number | null = null
        const callbackError = await new Promise<number>((resolve, reject) => {
          function render() {
            const frame = evaluate(snapshot(clock.now(), event))
            const callback = Date.now() - targetMs
            if (stage) {
              try {
                stage.render({ ...frame, reduced: false, weather: 'snow', character: true, map: false })
                if (frame.t >= 0) submissionError = Date.now() - targetMs
              } catch (error) {
                reject(error)
                return
              }
            }
            if (performance.now() - started > 2500) {
              reject(Error('No visible show frame'))
              return
            }
            if (frame.t < 0) {
              requestAnimationFrame(render)
              return
            }
            if (frame.phase !== 'burst') {
              reject(Error('Skipped burst phase'))
              return
            }
            const label = document.createElement('div')
            label.setAttribute('elementtiming', 'burst-' + trial)
            label.textContent = frame.year + ' · ' + trial
            output.replaceChildren(label)
            resolve(callback)
          }
          requestAnimationFrame(render)
        })
        rows.push({
          trial,
          skew,
          chosenRtt: rtt,
          spread,
          uncertain,
          signedClockError,
          callbackError,
          submissionError,
          elementPaintError: null,
        })
      } finally {
        clock.dispose()
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 350))
    for (const row of rows) {
      const timestamp = painted.get('burst-' + row.trial)
      if (timestamp !== undefined) row.elementPaintError = timestamp - targets[row.trial]
    }
    return rows
  } finally {
    observer?.disconnect()
    output.remove()
  }
}
