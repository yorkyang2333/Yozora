import { clamp, mix, smooth } from '../math'

// hour is wall time in the selected zone. The show clock remains absolute,
// including when a fixed event crosses midnight or the visitor changes zones.
export function lighting(hour: number | undefined, t: number) {
  const h = hour !== undefined && Number.isFinite(hour) && hour >= 0 && hour < 24 ? hour : 0
  const natural = smooth(5, 7.5, h) * smooth(19, 16.5, h)
  const eclipse = smooth(-120000, -60000, t) * smooth(60000, 30000, t)
  const day = natural * (1 - eclipse)
  const dusk = 4 * day * (1 - day)
  const eventHour = h - t / 3600000
  const morning = eclipse && eventHour >= 7.5 && eventHour <= 16.5 ? t > 0 : h < 12
  // At a daytime show, lower the sun to the west and bring it back up in
  // the east. A show at dawn or dusk continues the existing colour gradient.
  const progress = clamp((h - 6) / 12)
  const arc = mix(progress, morning ? 0 : 1, 1 - (1 - eclipse) ** 3)
  return {
    day,
    dusk,
    morning,
    sunX: 0.19 + arc * 0.62,
    sunY: 0.485 - 0.61 * Math.sin(arc * Math.PI),
    lamps: smooth(0.78, 0.14, day),
    stars: smooth(0.43, 0.025, day),
    // Fade the painted moon before sunrise and keep its bloom out of daylight.
    artwork: smooth(0.035, 0.59, day),
  }
}
