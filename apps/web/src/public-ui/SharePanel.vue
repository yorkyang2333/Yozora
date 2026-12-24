<script setup lang="ts">
import { ref, watch, onBeforeUnmount } from 'vue'
import QRCode from 'qrcode'
import type { RenderFrame, Scene, Stage } from '@yozora/contracts'
import { t } from '../locales'
import { preferences as p } from './preferences'

const props = defineProps<{
  canvas: HTMLCanvasElement
  scene: Scene
  assets?: Record<string, string>
  frame: RenderFrame
  url: string
}>()
const modes = ['scene', 'card', 'wallpaper', 'poster'] as const
const mode = ref<(typeof modes)[number]>('scene')
const signature = ref(''),
  preview = ref(''),
  error = ref(''),
  recording = ref(false),
  video = ref(false)
const allowVideo = typeof MediaRecorder !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype
let recorder: MediaRecorder | undefined,
  timer: number | undefined,
  stage: Stage | undefined,
  file: File | undefined,
  seq = 0
function clear() {
  if (preview.value) URL.revokeObjectURL(preview.value)
  file = undefined
  preview.value = ''
  video.value = false
  error.value = ''
}
function display(blob: Blob) {
  clear()
  video.value = blob.type.startsWith('video/')
  file = new File(
    [blob],
    'yozora-' + props.frame.year + '.' + (video.value ? (blob.type.includes('mp4') ? 'mp4' : 'webm') : 'png'),
    { type: blob.type },
  )
  preview.value = URL.createObjectURL(file)
}
function activeCanvas() {
  const sibling = props.canvas.nextElementSibling
  return sibling instanceof HTMLCanvasElement ? sibling : props.canvas
}
async function render() {
  const id = ++seq
  clear()
  const vertical = mode.value === 'wallpaper' || mode.value === 'poster'
  const src = activeCanvas(),
    out = document.createElement('canvas')
  out.width = vertical ? 1080 : src.width
  out.height = vertical ? 1920 : src.height
  const g = out.getContext('2d')!
  let portrait: Stage | undefined
  try {
    if (vertical) {
      portrait = (await import('@yozora/renderer')).createStage()
      if (seq !== id) return
      const temp = document.createElement('canvas')
      stage = portrait
      await portrait.init(temp)
      portrait.resize(out.width, out.height, 1)
      portrait.setQuality('standard')
      await portrait.loadScene(props.scene, true, props.assets)
      if (seq !== id) return
      portrait.render({ ...props.frame, map: false })
      g.drawImage(temp, 0, 0)
    } else g.drawImage(src, 0, 0)
    const w = out.width,
      h = out.height,
      u = Math.min(w, h)
    const text = (value: string, y: number, size: number) => {
      g.fillStyle = '#fff1d9'
      g.textAlign = 'center'
      g.shadowColor = '#081329'
      g.shadowBlur = u * 0.018
      g.font = size * u + 'px "Songti SC", Georgia, serif'
      g.fillText(value, w / 2, y, w * 0.88)
    }
    if (mode.value === 'card' || mode.value === 'poster') {
      text(String(props.frame.year), h * 0.29, 0.16)
      text(t('newyear'), h * 0.39, 0.048)
      if (signature.value) text(signature.value, h * 0.45, 0.032)
    }
    if (p.watermark && mode.value !== 'scene') text('✧　Yozora', h * 0.945, 0.027)
    if (mode.value === 'poster') {
      const target = new URL(props.url || location.origin)
      if (!['http:', 'https:'].includes(target.protocol)) throw Error()
      const qr = await QRCode.toCanvas(target.href, { width: 160, margin: 3, color: { dark: '#09172f' } })
      g.drawImage(qr, w - 206, h - 210)
    }
    const blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, 'image/png'))
    if (!blob) throw Error()
    if (id === seq) display(blob)
  } catch {
    if (id === seq) error.value = t('unsupported')
  } finally {
    portrait?.dispose()
    if (stage === portrait) stage = undefined
  }
}
function record() {
  const id = ++seq
  clear()
  let stream: MediaStream | undefined
  try {
    stream = activeCanvas().captureStream(30)
    const chunks: Blob[] = []
    const session = new MediaRecorder(stream, { videoBitsPerSecond: 5500000 })
    recorder = session
    session.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data)
    }
    session.onstop = () => {
      stream?.getTracks().forEach((track) => track.stop())
      if (id === seq) {
        recording.value = false
        if (chunks.length) display(new Blob(chunks, { type: session.mimeType }))
        else error.value = t('unsupported')
      }
    }
    session.start(1000)
    recording.value = true
    timer = window.setTimeout(() => {
      if (session.state !== 'inactive') session.stop()
    }, 15000)
  } catch {
    stream?.getTracks().forEach((track) => track.stop())
    error.value = t('unsupported')
  }
}
async function share() {
  if (!file) return
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Yozora' })
      return
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
    }
  }
  const a = document.createElement('a')
  a.href = preview.value
  a.download = file.name
  a.click()
}
watch([mode, signature, () => p.watermark], render, { immediate: true })
onBeforeUnmount(() => {
  seq++
  clearTimeout(timer)
  if (recorder && recorder.state !== 'inactive') recorder.stop()
  stage?.dispose()
  clear()
})
</script>
<template>
  <div class="tabs">
    <button
      v-for="key in modes"
      :key="key"
      :disabled="recording"
      :aria-pressed="!video && mode === key"
      @click="mode === key ? render() : (mode = key)"
    >
      {{ t(key) }}
    </button>
  </div>
  <label v-if="!video && (mode === 'card' || mode === 'poster')"
    >{{ t('signature') }}<input v-model="signature" :disabled="recording" maxlength="36"
  /></label>
  <label v-if="mode !== 'scene' && !video"
    >{{ t('watermark') }}<input v-model="p.watermark" type="checkbox" :disabled="recording"
  /></label>
  <template v-if="preview">
    <video v-if="video" class="mx-auto max-h-[40svh]" :src="preview" controls playsinline muted></video>
    <img v-else class="mx-auto max-h-[40svh]" :src="preview" :alt="t(mode)" />
    <button class="main-btn" @click="share">{{ t('share') }} / {{ t('download') }}</button>
  </template>
  <button v-if="allowVideo" :disabled="recording" @click="record">
    {{ recording ? '● …' : t('video') }}
  </button>
  <span v-if="error" class="notice">{{ error }}</span>
</template>
