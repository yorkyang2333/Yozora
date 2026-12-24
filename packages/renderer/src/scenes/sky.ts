import { clamp, mix, noise, sequence, smooth } from '../math'
import type { Scenery } from './layout'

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

// Bake the foreground mask into the colour ramp once per sunrise or sunset.
// Dark branches, the near lamp and the lighthouse should silhouette against
// the sky. Use the bluest part of each row as the clear-sky reference:
// the winter branches can cross the centre of the portrait painting.
export function twilight(art: Scenery, morning: boolean, horizon: number) {
  if (art.twilight?.morning === morning) return art.twilight.image
  const canvas = document.createElement('canvas')
  const w = (canvas.width = art.portrait ? 320 : 640)
  const h = (canvas.height = art.portrait ? 512 : 360)
  const c = canvas.getContext('2d', { willReadFrequently: true })!
  const g = c.createLinearGradient(0, 0, 0, h * 2 * horizon)
  g.addColorStop(0, morning ? '#3a487ec1' : '#2a205bbe')
  g.addColorStop(0.17, morning ? '#83659eb8' : '#774381bf')
  g.addColorStop(0.31, morning ? '#e9849ad1' : '#e96169db')
  g.addColorStop(0.414, morning ? '#ffb68fe5' : '#ff8845ed')
  g.addColorStop(0.475, morning ? '#ffdaa6eb' : '#ffca73ed')
  g.addColorStop(0.56, morning ? '#f9a6ae85' : '#ff916071')
  g.addColorStop(0.65, morning ? '#d3619a42' : '#da474344')
  g.addColorStop(1, morning ? '#71398a36' : '#46145345')
  c.fillStyle = g
  c.fillRect(0, 0, w, h)
  if (art.dayImage) {
    const tint = c.getImageData(0, 0, w, h)
    c.drawImage(art.dayImage, 0, 0, w, h)
    const rgb = c.getImageData(0, 0, w, h).data
    for (let y = 0; y < (horizon + 0.04) * h; y++) {
      // The central mountain breaks the horizon. Keep using the sky just
      // above the summit while feathering the mask into the foothills.
      const clearY = Math.min(y, Math.floor((horizon - 0.025) * h))
      let ref = (clearY * w + w / 2) * 4
      if (y < 0.32 * h) {
        for (let x = w / 4; x < w * 0.8; x += 3) {
          const k = 4 * (y * w + x)
          if (rgb[k + 2] - rgb[k] > rgb[ref + 2] - rgb[ref]) ref = k
        }
      }
      const height = smooth(horizon + 0.04, horizon - 0.035, y / h)
      for (let x = 0; x < w; x++) {
        const k = 4 * (y * w + x)
        const diff =
          Math.abs(rgb[k] - rgb[ref]) +
          Math.abs(rgb[k + 1] - rgb[ref + 1]) +
          Math.abs(rgb[k + 2] - rgb[ref + 2])
        const edge = smooth(0.23, 0.37, Math.abs(x / w - 0.5))
        const silhouette = Math.max(edge, smooth(0.26, 0.14, y / h))
        tint.data[k + 3] *= 1 - 0.84 * height * silhouette * smooth(89, 232, diff)
      }
    }
    c.putImageData(tint, 0, 0)
  }
  art.twilight = { morning, image: canvas }
  return canvas
}

// Periodic value noise with a tapered, wind-sheared profile. Only the sample
// offset changes each frame. Both the GPU and Canvas2D use this same tile.
export function createClouds() {
  const canvas = document.createElement('canvas')
  const w = (canvas.width = 512)
  const h = (canvas.height = 128)
  const ctx = canvas.getContext('2d')!
  const pixels = ctx.createImageData(w, h)
  for (let y = 0; y < h; y++) {
    const v = y / h
    const envelope = smooth(0, 0.32, v) * smooth(1, 0.74, v)
    for (let x = 0; x < w; x++) {
      const u = x / w
      const edge = smooth(0, 1, u)
      let density = 0
      for (let octave = 1; octave <= 16; octave *= 2) {
        const i = (u * 6 + v * 0.84) * octave
        const j = v * 4.6 * octave
        density += mix(cloud(i, j), cloud(i - 6 * octave, j), edge) / octave
      }
      const k = 4 * (y * w + x)
      pixels.data[k] = 255
      pixels.data[k + 1] = 246
      pixels.data[k + 2] = 240
      pixels.data[k + 3] = 255 * smooth(0.92, 1.63, density) * envelope
    }
  }
  ctx.putImageData(pixels, 0, 0)
  return canvas
}
