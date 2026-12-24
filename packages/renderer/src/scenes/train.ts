import { clamp, mix, mod, smooth } from '../math'
import type { Pose, Shot } from './layout'

// Rails are registered to each painting. Samples are on the wheel contact line.
type Rail = readonly (readonly [number, number])[]
export const rails: Record<string, Rail> = {
  winter: [
    [0.527, 0.682],
    [0.505, 0.688],
    [0.496, 0.695],
    [0.504, 0.707],
    [0.54, 0.728],
    [0.561, 0.746],
    [0.564, 0.76],
    [0.552, 0.775],
    [0.526, 0.792],
    [0.49, 0.806],
    [0.446, 0.823],
    [0.38, 0.839],
  ],
  'winter-mobile': [
    [0.546, 0.599],
    [0.528, 0.606],
    [0.534, 0.614],
    [0.59, 0.627],
    [0.644, 0.641],
    [0.645, 0.65],
    [0.592, 0.666],
    [0.5, 0.68],
    [0.37, 0.692],
    [0.2, 0.71],
  ],
  coast: [
    [0.272, 0.631],
    [0.222, 0.644],
    [0.19, 0.654],
    [0.162, 0.669],
    [0.159, 0.685],
    [0.182, 0.706],
    [0.234, 0.733],
    [0.308, 0.774],
    [0.397, 0.815],
    [0.49, 0.864],
    [0.576, 0.901],
  ],
  'coast-mobile': [
    [0.325, 0.675],
    [0.254, 0.685],
    [0.178, 0.706],
    [0.156, 0.732],
    [0.207, 0.763],
    [0.296, 0.786],
    [0.416, 0.816],
    [0.542, 0.846],
    [0.61, 0.88],
    [0.662, 0.926],
  ],
}

export function railPoint(rail: Rail, t: number) {
  const p = clamp(t) * (rail.length - 1)
  const i = Math.floor(p)
  const a = rail[Math.max(0, i - 1)],
    b = rail[i],
    c = rail[Math.min(rail.length - 1, i + 1)],
    d = rail[Math.min(rail.length - 1, i + 2)]
  const z = p - i
  const at = (k: number) =>
    b[k] +
    0.5 *
      z *
      (c[k] - a[k] + z * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + z * (3 * b[k] - a[k] - 3 * c[k] + d[k])))
  return [at(0), at(1)]
}

export function coaches(s: Shot) {
  const poses: (Pose & { head: boolean })[] = []
  if (!s.art || s.map > 0.9) return poses
  const { scene, portrait } = s.art
  const coast = scene === 'coast'
  const rail = rails[scene + (portrait ? '-mobile' : '')]
  const { rect } = s
  const period = coast ? 36 : 48
  const travel = mod((s.seconds - 45688) / period + (coast ? 0.578 : 0.702), 1)
  const lead = travel * 1.235
  const spacing = coast ? 0.093 : 0.071
  const visible = (1 - s.map) * (coast ? smooth(1.07, 0.96, lead) : 1)
  if (!visible) return poses
  for (let i = 0; i < (coast ? 3 : 4); i++) {
    const t = lead - i * spacing
    if (t <= 0 || t >= 1) continue
    const [x1, y1] = railPoint(rail, t)
    const [x0, y0] = railPoint(rail, t - spacing * 0.986)
    const dx = (x1 - x0) * rect.w
    const dy = (y1 - y0) * rect.h
    const flip = dx < 0
    const w = Math.hypot(dx, dy)
    if (w < 0.3) continue
    const h = rect.h * (coast ? (portrait ? 0.036 : 0.064) : portrait ? 0.015 : 0.019) * mix(0.16, 1.3, t)
    const angle = Math.atan2(flip ? -dy : dy, Math.abs(dx))
    const x = rect.x + (rect.w * (x0 + x1)) / 2
    const y = rect.y + (rect.h * (y0 + y1)) / 2 - h * 0.47
    poses.push({
      x: x - w / 2,
      y: y - h / 2,
      w,
      h,
      flip,
      head: i === 0,
      angle,
      alpha: smooth(0.025, 0.14, t) * smooth(1, 0.91, t) * visible * smooth(0.19, 0.59, Math.abs(dx) / w),
    })
  }
  return poses.reverse()
}

// One pair of carriage textures catches daylight. The other pair has a lit
// cabin, glowing windows and headlights for the evening commute.
export function createCoach(head: boolean, day = false) {
  const canvas = document.createElement('canvas')
  canvas.width = 480
  canvas.height = 144
  const c = canvas.getContext('2d')!
  const g = c.createLinearGradient(0, 10, 0, 137)
  g.addColorStop(0, day ? '#f2fbff' : '#657da6')
  g.addColorStop(0.16, day ? '#68778e' : '#172238')
  g.addColorStop(0.2, day ? '#fff5e6' : '#b7a285')
  g.addColorStop(0.75, day ? '#d2d8d7' : '#987359')
  g.addColorStop(0.77, day ? '#30959f' : '#193436')
  g.addColorStop(0.93, day ? '#114352' : '#18292f')
  g.addColorStop(1, '#080f1e')
  c.fillStyle = '#10172a'
  c.fillRect(32, 118, 82, 26)
  c.fillRect(372, 118, 80, 26)
  c.fillRect(75, 4, 74, 24)
  c.fillRect(219, 4, 79, 22)
  c.fillRect(330, 4, 58, 22)
  c.fillStyle = g
  c.strokeStyle = '#0c1727'
  c.lineWidth = 4
  c.beginPath()
  if (c.roundRect) c.roundRect(2, 12, 476, 119, [15, 20, 6, 5])
  else c.rect(2, 12, 476, 119)
  c.fill()
  c.stroke()
  const lit = c.createLinearGradient(0, 45, 0, 88)
  lit.addColorStop(0, day ? '#567b9c' : '#fffccf')
  lit.addColorStop(0.25, day ? '#84afc7' : '#ffe7af')
  lit.addColorStop(1, day ? '#142e4b' : '#ffae50')
  for (let i = 0; i < (head ? 9 : 12); i++) {
    const x = 13 + i * 38
    if (i % 4 === 0) {
      c.strokeStyle = '#534434'
      c.lineWidth = 2
      c.strokeRect(x - 3, 39, 35, 83)
    }
    c.fillStyle = lit
    c.strokeStyle = '#41301e'
    c.shadowBlur = day ? 0 : 10
    c.shadowColor = '#ffbb64'
    c.fillRect(x, 47, 29, 40)
    c.shadowBlur = 0
    c.strokeRect(x, 47, 29, 40)
    c.fillStyle = '#9d7143'
    c.fillRect(x + 13, 47, 2, 40)
    c.fillStyle = i % 3 === 1 ? '#54291d99' : '#5d342347'
    c.fillRect(x + 4, 77 - (i % 3) * 3, 21, 10 + (i % 3) * 3)
  }

  c.fillStyle = '#b8c5c245'
  c.fillRect(9, 15, 463, 7)
  c.fillStyle = '#221e21'
  c.fillRect(4, 95, 469, 5)
  if (head) {
    const cab = c.createLinearGradient(373, 0, 477, 0)
    cab.addColorStop(0, day ? '#93a2a1' : '#5c513f')
    cab.addColorStop(0.34, day ? '#e1ebe6' : '#948369')
    cab.addColorStop(0.95, day ? '#bac2c2' : '#706153')
    c.fillStyle = cab
    c.beginPath()
    if (c.roundRect) c.roundRect(365, 29, 111, 96, [10, 15, 7, 4])
    else c.rect(365, 29, 111, 96)
    c.fill()
    c.strokeStyle = '#232031'
    c.lineWidth = 5
    c.stroke()
    c.fillStyle = '#172639'
    for (let j = 0; j < 3; j++) {
      const x = 373 + 33 * j
      c.fillRect(x, 46, 27, 43)
      c.fillStyle = '#335376'
      c.fillRect(x + 1, 47, 25, 8)
      c.fillStyle = '#141e2c'
      c.fillRect(x + 1, 72, 25, 16)
      c.fillStyle = '#172639'
    }
    c.fillRect(404, 33, 38, 9)
    c.fillStyle = '#ffa04f'
    c.fillRect(411, 34, 22, 5)
    c.fillStyle = '#332a26'
    c.fillRect(408, 95, 27, 28)
    c.shadowColor = '#ffad45'
    c.shadowBlur = day ? 0 : 19
    c.fillStyle = day ? '#415365' : '#fffbd8'
    for (const x of [386, 457]) {
      c.beginPath()
      c.arc(x, 106, 8, 0, Math.PI * 2)
      c.fill()
    }
  }
  return canvas
}
