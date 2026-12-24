import { createClock } from './src'

export interface Simulation {
  skew: number
  asymmetric: boolean
  trials: number
  p50: number
  p95: number
  uncertain: number
}

export function percentile(values: number[], fraction: number) {
  const ordered = [...values].sort((a, b) => a - b)
  const k = Math.max(0, Math.ceil(fraction * ordered.length) - 1)
  return ordered[k]
}

/** Independent mathematical reference for tests only. Time never comes from the measured device. */
export async function simulate(skew: number, asymmetric: boolean, trials = 60): Promise<Simulation> {
  let seed = 2027
  const sample = (max: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return Math.floor((seed / 2 ** 32) * max)
  }
  const errors: number[] = []
  let uncertain = 0
  for (let i = 0; i < trials; i++) {
    let elapsed = 0
    const reference = () => 1798732800000 + elapsed
    const clock = createClock({
      wall: () => reference() + skew,
      mono: () => elapsed,
      sample: async () => {
        elapsed += 4 + sample(30)
        const s1 = reference()
        elapsed += sample(8)
        const s2 = reference()
        elapsed += 4 + sample(30) + (asymmetric ? 130 : 0)
        return { s1, s2 }
      },
    })
    await clock.sync()
    if (clock.diagnostics().uncertain) uncertain++
    errors.push(Math.abs(clock.now() - reference()))
    clock.dispose()
  }
  return { skew, asymmetric, trials, p50: percentile(errors, 0.5), p95: percentile(errors, 0.95), uncertain }
}
