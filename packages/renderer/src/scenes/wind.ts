import type { Lights } from '../fx/lights'
import { smooth } from '../math'
import type { Shot } from './layout'

// Light on free strands is drawn separately from the character cel. A delayed
// travelling gust reaches the hair tips first and the heavier wool more slowly.
const strands = [
  [0.54, 0.144, 0.78, 0.286, 0.96, 0.06, 0.916, 0.261],
  [0.53, 0.157, 0.81, 0.292, 0.977, 0.127, 0.934, 0.298],
  [0.53, 0.21, 0.737, 0.358, 1.11, 0.198, 0.982, 0.391],
  [0.565, 0.226, 0.798, 0.298, 1.127, 0.258, 0.977, 0.438],
  [0.561, 0.257, 0.728, 0.328, 1.078, 0.344, 0.881, 0.48],
  [0.506, 0.248, 0.684, 0.397, 0.937, 0.324, 0.766, 0.513],
]
function bezier(a: number, b: number, c: number, d: number, p: number) {
  const q = 1 - p
  return a * q * q * q + 3 * b * p * q * q + 3 * c * p * p * q + d * p * p * p
}
function gust(t: number, lag: number) {
  return (
    Math.sin(t * 1.39 - lag) * 0.61 +
    Math.sin(t * 0.67 - lag * 0.8) * 0.34 +
    Math.sin(t * 3.09 - lag * 2.1) * 0.12
  )
}

export function characterWind(out: Lights, s: Shot, turn: boolean, low: boolean) {
  const { girl, art, seconds: t, unit } = s
  if (!girl || !art || s.f.reduced || girl.alpha === 0 || !art.girl?.src.includes('/art/')) return
  const { x, y, w, h } = girl
  const coast = art.scene === 'coast'
  const alpha = girl.alpha * (1 - s.dark)
  const phase = (s.f.t / 1000) % 17
  const glint = (0.5 + 0.5 * Math.cos(phase * 0.7392)) ** 32
  const pinX = x + w * (turn ? 0.492 : coast ? 0.496 : 0.483)
  const pinY = y + h * (turn ? 0.109 : coast ? 0.117 : 0.127)
  out.add(pinX, pinY, unit * 10, 0xffc052, alpha * glint * 0.5, -1)
  out.add(pinX, pinY, unit * 1.4, 0xffcc7e, alpha * glint * 0.94, 0.75)
  const n = low ? 11 : 20
  const count = low ? 3 : strands.length
  for (let i = 0; i < count; i++) {
    const d = strands[i]
    let xx = 0,
      yy = 0
    for (let j = 0; j <= n; j++) {
      const p = j / n
      const bend = gust(t + 0.24 * i, p * 2.6)
      const xx1 = x + w * (bezier(d[0], d[2], d[4], d[6], p) + bend * 0.037 * p * p)
      const yy1 =
        y + h * (bezier(d[1], d[3], d[5], d[7], p) + bend * 0.039 * p * p - (turn || coast ? 0.021 : 0))
      if (j > 0) {
        const taper = smooth(0.0, 0.25, p) * smooth(1.05, 0.48, p)
        out.add(
          xx,
          yy,
          unit * (0.42 + taper * 0.41),
          0xc5cefa,
          alpha * taper * (0.29 + 0.19 * bend),
          0,
          xx1 - xx,
          yy1 - yy,
        )
      }
      xx = xx1
      yy = yy1
    }
  }
  if (coast || turn) return
  for (let j = 0; j < 13; j++) {
    const p = j / 12
    const x0 = x + w * (0.535 + 0.258 * p)
    const y0 = y + h * (0.587 - 0.057 * p)
    const lag = gust(t - 0.82, p * 1.46)
    out.add(
      x0,
      y0,
      unit * 1.26,
      0xffdbbb,
      0.22 * alpha,
      0,
      (0.014 + p * 0.036 + lag * 0.015) * w,
      (0.028 + 0.003 * lag) * h,
    )
  }
}
