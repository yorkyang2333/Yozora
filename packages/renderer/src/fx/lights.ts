// Position and trail are in CSS pixels. Flare modes use −1 for halos, −2 for textured tails and −3 for pixel art.
// Both backends consume this contiguous buffer, including trajectories with long tails.
export const stride = 8

export class Lights {
  readonly data: Float32Array
  count = 0
  limit: number

  constructor(capacity: number) {
    this.limit = capacity
    this.data = new Float32Array(capacity * stride)
  }

  reset(limit: number) {
    this.count = 0
    this.limit = Math.min(this.data.length / stride, limit)
  }

  add(x: number, y: number, r: number, color: number, a: number, flare = 0, u = 0, v = 0) {
    if (this.count >= this.limit || a < 0.002 || r <= 0) return
    const i = this.count++ * stride
    const out = this.data
    out[i] = x
    out[i + 1] = y
    out[i + 2] = u
    out[i + 3] = v
    out[i + 4] = r
    out[i + 5] = color
    out[i + 6] = a
    out[i + 7] = flare
  }
}
