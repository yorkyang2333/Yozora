import { clamp, mix, noise, sequence, smooth } from '../math'

function cloud(x: number, y: number) {
  const i = Math.floor(x)
  const j = Math.floor(y)
  const offset = i + j * 1543
  const dx = smooth(0, 1, x - i)
  const dy = smooth(0, 1, y - j)
  return mix(
    mix(noise(offset), noise(offset + 1), dx),
    mix(noise(offset + 1543), noise(offset + 1544), dx),
    dy,
  )
}

// Generate the continuation above the illustration for the crane-up and the wish map.
export function createSky() {
  const canvas = document.createElement('canvas')
  const w = (canvas.width = 1024)
  const h = (canvas.height = 640)
  const ctx = canvas.getContext('2d')!
  const img = ctx.createImageData(w, h)
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const u = i / w
      const v = j / h
      const h1 = v * v
      const h2 = h1 * h1 * h1
      const grain = noise(i + j * w)
      let r = 3 + 6 * h1 + 30 * h2 + 2 * grain
      let g = 12 + 20 * h1 + 76 * h2 + 3 * grain
      let b = 32 + 54 * h1 + 104 * h2 + 6 * grain
      const d = u + v * 0.55 - 0.39
      if (Math.abs(d) < 0.32) {
        const f = cloud(i / 64, j / 64)
        const distance = Math.abs(d + 0.04 * (f - 0.5))
        const s = Math.exp(-Math.pow(distance * 8, 1.35))
        const core = Math.exp(-Math.pow(distance * 38, 1.25))
        const dust =
          f * 0.23 +
          cloud(i / 32, j / 32) * 0.22 +
          cloud(i / 12, j / 12) * 0.2 +
          cloud(i / 5, j / 5) * 0.14 +
          cloud(i / 2, j / 2) * 0.11 +
          grain * 0.1
        const hot = Math.pow(clamp((dust - 0.365) * 3.5), 3) * core
        r += s * dust * 23 + hot * 200
        g += s * dust * 49 + hot * 156
        b += s * dust * 95 + hot * 132
      }
      const k = 4 * (i + j * w)
      img.data[k] = r
      img.data[k + 1] = g
      img.data[k + 2] = b
      img.data[k + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  const random = sequence(2321)
  ctx.globalCompositeOperation = 'lighter'
  for (let n = 0; n < 8100; n++) {
    const y = random() * h
    const x = n < 3400 ? random() * w : w * (0.39 - (y / h) * 0.55 + (random() + random() - 1) * 0.2)
    const radius = 0.25 + Math.pow(random(), 9) * 0.86
    ctx.globalAlpha = (0.07 + random() * 0.68) * smooth(0.95, 0.46, y / h)
    ctx.fillStyle = n % 5 === 1 ? '#f6caac' : '#a8c4ff'
    ctx.fillRect(x, y, radius, radius)
  }
  return canvas
}
