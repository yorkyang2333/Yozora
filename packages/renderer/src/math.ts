export const TAU = 2 * Math.PI
export const clamp = (x: number, low = 0, high = 1) => Math.max(low, Math.min(x, high))
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const mod = (x: number, period: number) => x - period * Math.floor(x / period)
export function smooth(start: number, end: number, value: number) {
  const t = clamp((value - start) / (end - start))
  return t * t * (3 - 2 * t)
}

// Integer hash, so all animated layers can seek by index without advancing a global generator.
export function noise(key: number) {
  let x = key | 0
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d)
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b)
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296
}

export function sequence(seed: number) {
  let i = seed
  return () => noise(++i)
}

export const seconds = (now: number) => mod(now, 86400000) / 1000
