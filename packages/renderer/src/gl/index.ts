import type { Backend, Layers } from '../backend'
import { turnAt, catchingSnow } from '../backend'
import type { Lights } from '../fx/lights'
import { stride } from '../fx/lights'
import type { Pose, Shot } from '../scenes/layout'
import { coaches } from '../scenes/train'
import { clamp, mod, noise, TAU } from '../math'
import { lightFS, lightVS, spriteFS, spriteVS, worldFS, worldVS } from './shaders'

type GL = WebGL2RenderingContext
type Source = HTMLCanvasElement | HTMLImageElement

function compile(gl: GL, type: number, source: string) {
  const obj = gl.createShader(type)!
  gl.shaderSource(obj, source)
  gl.compileShader(obj)
  if (!gl.getShaderParameter(obj, gl.COMPILE_STATUS)) {
    const why = gl.getShaderInfoLog(obj)
    gl.deleteShader(obj)
    throw Error('GL shader ' + why)
  }
  return obj
}

function program(gl: GL, vs: string, fs: string) {
  const handle = gl.createProgram()!
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ] as const) {
    const part = compile(gl, type, source)
    gl.attachShader(handle, part)
    gl.deleteShader(part)
  }
  gl.linkProgram(handle)
  if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) {
    const why = gl.getProgramInfoLog(handle)
    gl.deleteProgram(handle)
    throw Error('GL link ' + why)
  }
  const uniforms: Record<string, WebGLUniformLocation> = {}
  for (let i = 0; i < gl.getProgramParameter(handle, gl.ACTIVE_UNIFORMS); i++) {
    const key = gl.getActiveUniform(handle, i)!.name
    uniforms[key] = gl.getUniformLocation(handle, key)!
  }
  return { handle, uniforms }
}

function texture(gl: GL) {
  const handle = gl.createTexture()!
  gl.bindTexture(gl.TEXTURE_2D, handle)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  return handle
}

function glowAt(x: number, y: number, s: Shot, l: Layers) {
  const color = [s.flash * 0.89, s.flash * 0.72, s.flash * 0.6]
  for (const [cx, cy, rgb, a] of l.glow) {
    const power = (a * 1.17) / (1 + ((x - cx) ** 2 + (y - cy) ** 2) * 5.8)
    color[0] += (power * (rgb >> 16)) / 255
    color[1] += (power * ((rgb >> 8) & 255)) / 255
    color[2] += (power * (rgb & 255)) / 255
  }
  return color.map((v) => clamp(v, 0, 0.82))
}

export class GLBackend implements Backend {
  private world: ReturnType<typeof program>
  private sprite: ReturnType<typeof program>
  private particles: ReturnType<typeof program>
  private vao: WebGLVertexArrayObject
  private vbo: WebGLBuffer
  private images = new Map<Source, WebGLTexture>()
  private skyBuffer: WebGLFramebuffer
  private skyTexture: WebGLTexture
  private previous?: WebGLTexture
  private sw = 0
  private sh = 0
  private maxTexture: number

  constructor(private gl: GL) {
    this.world = program(gl, worldVS, worldFS)
    this.sprite = program(gl, spriteVS, spriteFS)
    this.particles = program(gl, lightVS, lightFS)
    this.maxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE)
    this.skyBuffer = gl.createFramebuffer()!
    this.skyTexture = texture(gl)
    this.vao = gl.createVertexArray()!
    this.vbo = gl.createBuffer()!
    gl.bindVertexArray(this.vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo)
    gl.bufferData(gl.ARRAY_BUFFER, 60000 * stride * 4, gl.DYNAMIC_DRAW)
    for (let i = 0; i < 2; i++) {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, stride * 4, i * 16)
      gl.vertexAttribDivisor(i, 1)
    }
    gl.bindVertexArray(null)
    gl.disable(gl.DEPTH_TEST)
    gl.disable(gl.CULL_FACE)
    gl.disable(gl.STENCIL_TEST)
  }

  private bind(unit: number, source: Source, repeat = false) {
    const gl = this.gl
    gl.activeTexture(gl.TEXTURE0 + unit)
    let tex = this.images.get(source)
    if (!tex) {
      tex = texture(gl)
      if (repeat) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT)
      let img = source
      const width = source instanceof HTMLImageElement ? source.naturalWidth : source.width
      const height = source instanceof HTMLImageElement ? source.naturalHeight : source.height
      const ratio = this.maxTexture / Math.max(width, height)
      if (ratio < 1) {
        const resized = document.createElement('canvas')
        resized.width = Math.max(1, Math.round(width * ratio))
        resized.height = Math.max(1, Math.round(height * ratio))
        resized.getContext('2d')!.drawImage(source, 0, 0, resized.width, resized.height)
        img = resized
      }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
      gl.generateMipmap(gl.TEXTURE_2D)
      this.images.set(source, tex)
    } else gl.bindTexture(gl.TEXTURE_2D, tex)
  }

  private lights(s: Shot, batch: Lights) {
    if (!batch.count) return
    const gl = this.gl
    gl.useProgram(this.particles.handle)
    gl.uniform2f(this.particles.uniforms.viewport, s.width, s.height)
    gl.bindVertexArray(this.vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo)
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, batch.data, 0, batch.count * stride)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE)
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, batch.count)
    gl.bindVertexArray(null)
    gl.disable(gl.BLEND)
  }

  private overhead(s: Shot, l: Layers) {
    const gl = this.gl
    if (!l.sky.count) {
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight)
      return
    }
    const w = Math.max(1, Math.round(gl.drawingBufferWidth * l.tier.sky))
    const h = Math.max(1, Math.round(gl.drawingBufferHeight * l.tier.sky))
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.skyBuffer)
    if (this.sw !== w || this.sh !== h) {
      this.sw = w
      this.sh = h
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D, this.skyTexture)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.skyTexture, 0)
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
        throw Error('Sky texture unavailable')
    }
    gl.viewport(0, 0, w, h)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    this.lights(s, l.sky)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight)
  }

  private environment(s: Shot, l: Layers) {
    const gl = this.gl
    const { rect: r, width: w, height: h, art } = s
    if (!art) return
    const u = this.world.uniforms
    gl.useProgram(this.world.handle)
    const { sun } = s
    const daytime = sun.lamps === 0 ? art.dayImage : undefined
    this.bind(0, daytime ?? art.image)
    gl.uniform1i(u.baseImage, 0)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, this.skyTexture)
    gl.uniform1i(u.sparks, l.sky.count ? 1 : 0)
    const map = l.chart ?? l.skybox
    if (map && s.map) this.bind(2, map)
    gl.uniform1i(u.mapImage, map && s.map ? 2 : 0)
    const blend = sun.artwork > 0 && !daytime && art.dayImage
    if (blend) this.bind(3, blend)
    gl.uniform1i(u.dayImage, blend ? 3 : 0)
    this.bind(4, l.clouds, true)
    gl.uniform1i(u.clouds, 4)
    if (l.twilight) this.bind(5, l.twilight)
    gl.uniform1i(u.twilight, l.twilight ? 5 : 0)
    gl.uniform4f(u.sun, blend ? sun.artwork : 0, sun.dusk, sun.lamps, sun.day)
    gl.uniform4f(u.air, s.cloudX, s.cloudAlpha, s.horizon, +(s.f.weather === 'rain'))
    gl.uniform2f(u.orb, sun.sunX, sun.sunY)
    gl.uniform4f(u.plate, r.x / w, r.y / h, r.w / w, r.h / h)
    gl.uniform4f(u.phases, s.map, s.dark, s.flash, s.light)
    gl.uniform4f(u.opts, +art.portrait, +(art.scene === 'coast'), +l.post, l.chart ? 1 : l.skybox ? -1 : 0)
    gl.uniform4f(u.view, w, h, l.sky.count, sun.stars)
    gl.uniform3fv(u.radianceL, glowAt(0.14, 0.56, s, l))
    gl.uniform3fv(u.radianceR, glowAt(0.86, 0.56, s, l))
    gl.uniform1f(u.time, mod(s.seconds, TAU * 100))
    gl.uniform1f(u.seed, noise(s.f.seed))
    gl.uniform1f(u.sweep, Math.cos(((s.seconds - 45688) * Math.PI) / 6))
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }

  private foreground(s: Shot, l: Layers) {
    const { art, width: w, height: h, rect: r, girl } = s
    if (!art || s.map === 1) return
    const gl = this.gl
    const u = this.sprite.uniforms
    gl.useProgram(this.sprite.handle)
    gl.uniform1i(u.cel, 0)
    gl.uniform1f(u.dark, s.dark)
    gl.uniform4f(u.plate, r.x / w, r.y / h, r.w / w, r.h / h)
    gl.uniform2f(u.place, +(art.scene === 'coast'), +art.portrait)
    gl.uniform3fv(u.glow, glowAt(0.83, 0.53, s, l))
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
    const paint = (source: Source, p: Pose, layer: number, head = false) => {
      this.bind(0, source)
      gl.uniform4f(u.rect, p.x, p.y, p.w, p.h * (layer === 2 ? 1.31 : 1))
      gl.uniform4f(u.pose, Math.cos(p.angle), Math.sin(p.angle), w, h)
      gl.uniform4f(u.controls, p.flip ? -1 : 1, p.alpha, layer, +head)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }
    const cars = coaches(s)
    cars.forEach((car) => {
      const head = car.head
      if (s.sun.lamps > 0) paint(l.coaches[+head], car, 0, head)
      if (s.sun.lamps < 1) paint(l.coaches[2 + +head], { ...car, alpha: car.alpha * (1 - s.sun.lamps) }, 0)
    })
    if (girl && art.girl) {
      const current = turnAt(s) && l.turn ? l.turn : catchingSnow(s) && l.catching ? l.catching : art.girl
      paint(current, girl, art.portrait ? 2 : 1)
    }
    if (l.dust) paint(l.dust.image, { ...l.dust, angle: 0 }, 3)
    gl.disable(gl.BLEND)
  }

  private transition(s: Shot, fade: number) {
    if (!this.previous) return
    const gl = this.gl
    const u = this.sprite.uniforms
    gl.useProgram(this.sprite.handle)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.previous)
    gl.uniform1i(u.cel, 0)
    gl.uniform4f(u.rect, 0, 0, s.width, s.height)
    gl.uniform4f(u.pose, 1, 0, s.width, s.height)
    gl.uniform4f(u.controls, 1, fade, 4, 0)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    gl.disable(gl.BLEND)
  }

  draw(s: Shot, l: Layers) {
    const gl = this.gl
    if (gl.isContextLost()) return
    // Copy the already composited back buffer, even if the previous dissolve
    // was interrupted. Only one full-size texture survives between frames.
    if (l.capture) {
      gl.activeTexture(gl.TEXTURE0)
      this.previous ??= texture(gl)
      gl.bindTexture(gl.TEXTURE_2D, this.previous)
      gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGB, 0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, 0)
    } else if (!l.fade && this.previous) {
      gl.deleteTexture(this.previous)
      this.previous = undefined
    }
    for (const [img, tex] of this.images) {
      if (
        img !== s.art?.image &&
        img !== s.art?.dayImage &&
        img !== l.clouds &&
        img !== l.twilight &&
        img !== s.art?.girl &&
        img !== l.turn &&
        img !== l.catching &&
        img !== l.chart &&
        img !== l.dust?.image &&
        img !== l.skybox &&
        !l.coaches.some((c) => c === img)
      ) {
        gl.deleteTexture(tex)
        this.images.delete(img)
      }
    }
    if (s.art) {
      this.overhead(s, l)
      this.environment(s, l)
      this.foreground(s, l)
    } else {
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight)
      gl.clearColor(0.013, 0.056, 0.145, 1)
      gl.clear(gl.COLOR_BUFFER_BIT)
      this.lights(s, l.sky)
    }
    this.lights(s, l.front)
    if (l.fade) this.transition(s, l.fade)
  }

  dispose() {
    const gl = this.gl
    for (const tex of this.images.values()) gl.deleteTexture(tex)
    this.images.clear()
    gl.deleteTexture(this.skyTexture)
    if (this.previous) gl.deleteTexture(this.previous)
    gl.deleteFramebuffer(this.skyBuffer)
    gl.deleteBuffer(this.vbo)
    gl.deleteVertexArray(this.vao)
    for (const shader of [this.world, this.sprite, this.particles]) gl.deleteProgram(shader.handle)
  }
}
