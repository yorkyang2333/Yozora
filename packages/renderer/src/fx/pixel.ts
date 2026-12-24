import { mod, noise, smooth, TAU } from '../math'
import type { Shot } from '../scenes/layout'
import type { Lights } from './lights'
import type { Firework } from '@yozora/contracts'

const star = [
  '.......*.......',
  '......***......',
  '......***......',
  '.....*****.....',
  '.....*****.....',
  '***************',
  '.*************.',
  '..***********..',
  '...*********...',
  '...*********...',
  '...*********...',
  '..*****.*****..',
  '..***.....***..',
  '..*.........*..',
]
const colors = [0xffcc64, 0xff85a4, 0x96ddff, 0x96f9cd]

export function pixels(out: Lights, s: Shot, fw: Firework, age: number) {
  const cx = fw.x * s.width,
    cy = fw.y * s.height
  const unit = Math.max(3, Math.floor(s.unit * 8))
  const expand = 1 - Math.exp(-age * 5)
  const flare = smooth(2.17, 1.15, age) * (1 - s.map)
  const drop = smooth(0.92, 2.11, age)
  out.add(cx, cy, unit * 13, 0xf89047, flare * 0.62, -1)
  for (let j = 0; j < star.length; j++) {
    const row = star[j]
    for (let i = 0; i < row.length; i++) {
      if (row[i] !== '*') continue
      const key = fw.seed + j * row.length + i
      const x = (i - 7) * (expand + drop * 0.44)
      const y = (j - 6.6) * expand + drop * noise(key) * 10
      const sparkle = mod(Math.floor(age * 9) - i - j, 13)
      const tint = sparkle < 2 ? 0xfff7c4 : i + j < 12 ? 0xffdf77 : 0xffa646
      out.add(cx + Math.round(x) * unit, cy + Math.round(y) * unit, unit * 0.463, tint, flare, -3)
    }
  }
  for (let i = 0; i < 31; i++) {
    const theta = (i / 31) * TAU
    const radius = expand * (9 + noise(fw.seed + i) * 6)
    const x = Math.cos(theta) * radius,
      y = Math.sin(theta) * radius + age * age * 2
    out.add(cx + Math.round(x) * unit, cy + Math.round(y) * unit, unit * 0.31, colors[i % 4], flare, -3)
  }
}
