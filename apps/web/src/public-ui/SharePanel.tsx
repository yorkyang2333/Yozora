import { useEffect, useState, useRef } from 'react'
import { t } from '../locales'
import { preferences as p } from './preferences'
import { portraitUrl } from '../portraits'
import { portraitBox } from './presentation'
import { Toggle, Action } from './Glass'
import type { Session } from './session'
import { lighting } from '../../../../packages/renderer/src/scenes/lighting'

const modes = ['scene', 'card', 'wallpaper', 'poster'] as const
type Mode = (typeof modes)[number]

function sceneCanvas(canvas: HTMLCanvasElement) {
  const other = canvas.nextElementSibling
  return canvas.dataset.renderer === 'canvas2d' &&
    other instanceof HTMLCanvasElement &&
    other.matches('canvas.world[data-renderer=canvas2d]')
    ? other
    : canvas
}
async function picture(s: Session, mode: Mode, signature: string, watermark: boolean, signal: AbortSignal) {
  const vertical = mode === 'wallpaper' || mode === 'poster'
  const src = sceneCanvas(s.canvas),
    out = document.createElement('canvas')
  const w = (out.width = vertical ? 1080 : src.width),
    h = (out.height = vertical ? 1920 : src.height),
    u = Math.min(w, h)
  const g = out.getContext('2d')!,
    person = s.person(),
    site = s.bus.state.settings,
    frame = s.renderFrame(s.ui.frame)
  const scene = s.scene()
  if (vertical) {
    const stage = (await import('@yozora/renderer')).createStage()
    const dispose = () => stage.dispose()
    signal.throwIfAborted()
    signal.addEventListener('abort', dispose, { once: true })
    try {
      const temp = document.createElement('canvas')
      await stage.init(temp)
      signal.throwIfAborted()
      stage.resize(w, h, 1)
      stage.setQuality('standard')
      await stage.loadScene(scene, true, site.assets, undefined, frame)
      signal.throwIfAborted()
      stage.render({ ...frame, map: false })
      g.drawImage(sceneCanvas(temp), 0, 0, w, h)
    } finally {
      signal.removeEventListener('abort', dispose)
      if (!signal.aborted) dispose()
    }
  } else g.drawImage(src, 0, 0)
  const bright = lighting(frame.hour, frame.t).day > 0.55
  if (person.visible && !person.custom) {
    const image = new Image()
    image.src = portraitUrl(person.id, person.facing)
    await image.decode()
    signal.throwIfAborted()
    const scale = vertical ? 1 : Math.min(w / innerWidth, h / innerHeight)
    const box = portraitBox(w / scale, h / scale, image.naturalWidth / image.naturalHeight)
    g.save()
    if (!bright) g.filter = 'brightness(.84) saturate(.96)'
    g.drawImage(
      image,
      w - (box.width + box.right) * scale,
      h - (box.bottom + box.height) * scale,
      box.width * scale,
      box.height * scale,
    )
    g.restore()
  }
  function text(value: string, y: number, size: number) {
    g.fillStyle = bright ? '#102c50' : '#fff1d9'
    g.textAlign = 'center'
    g.shadowColor = bright ? '#f6ffff' : '#081329'
    g.shadowBlur = u * 0.018
    g.font = size * u + 'px "Songti SC", Georgia, serif'
    g.fillText(value, w / 2, y, w * 0.88)
  }
  if (mode === 'card' || mode === 'poster') {
    const fixed = site.event.mode === 'fixed'
    text(fixed ? site.event.name || String(frame.year) : String(frame.year), h * 0.29, 0.16)
    text(fixed ? site.event.endText || t('ended') : t('newyear'), h * 0.39, 0.048)
    if (signature) text(signature, h * 0.45, 0.032)
  }
  if (watermark && mode !== 'scene') text('✧　Yozora', h * 0.945, 0.027)
  if (mode === 'poster') {
    const url = new URL(site.baseUrl || location.origin)
    if (!['http:', 'https:'].includes(url.protocol)) throw Error()
    const { default: QRCode } = await import('qrcode')
    signal.throwIfAborted()
    const qr = await QRCode.toCanvas(url.href, { width: 160, margin: 3, color: { dark: '#09172f' } })
    g.drawImage(qr, person.visible ? 46 : w - 206, h - 210)
  }
  signal.throwIfAborted()
  return new Promise<Blob>((resolve, reject) =>
    out.toBlob((blob) => (blob ? resolve(blob) : reject(Error())), 'image/png'),
  )
}
export default function SharePanel({ s }: { s: Session }) {
  const [mode, select] = useState<Mode>('scene'),
    [signature, sign] = useState(''),
    [version, bump] = useState(0)
  const [file, display] = useState<Blob>(),
    [url, preview] = useState(''),
    [error, notify] = useState('')
  const [recording, record] = useState(false)
  const recorded = useRef(false)
  const watermark = p.watermark
  useEffect(() => {
    const pending = new AbortController()
    if (recorded.current && !recording) return
    display(undefined)
    notify('')
    if (!recording && !recorded.current)
      void picture(s, mode, signature, watermark, pending.signal)
        .then((blob) => {
          if (!pending.signal.aborted) display(blob)
        })
        .catch(() => {
          if (!pending.signal.aborted) notify(t('unsupported'))
        })
    return () => {
      pending.abort()
    }
  }, [s, mode, signature, watermark, version, recording])
  useEffect(() => {
    if (!recording) return
    let stream: MediaStream | undefined
    let timer: number | undefined,
      rec: MediaRecorder | undefined,
      active = true
    const chunks: Blob[] = []
    function finish() {
      if (!active) return
      active = false
      clearTimeout(timer)
      stream?.getTracks().forEach((track) => track.stop())
      recorded.current = true
      record(false)
      if (chunks.length && rec) display(new Blob(chunks, { type: rec.mimeType }))
      else notify(t('unsupported'))
    }
    try {
      stream = sceneCanvas(s.canvas).captureStream(30)
      rec = new MediaRecorder(stream, { videoBitsPerSecond: 5500000 })
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data)
      }
      rec.onstop = finish
      rec.onerror = finish
      rec.start(1000)
      timer = window.setTimeout(() => {
        if (rec && rec.state !== 'inactive') rec.stop()
      }, 15000)
    } catch {
      finish()
    }
    return () => {
      active = false
      clearTimeout(timer)
      if (rec && rec.state !== 'inactive') rec.stop()
      stream?.getTracks().forEach((track) => track.stop())
    }
  }, [recording, s])
  const video = file?.type.startsWith('video/')
  useEffect(() => {
    if (!file) {
      preview('')
      return
    }
    const next = URL.createObjectURL(file)
    preview(next)
    return () => URL.revokeObjectURL(next)
  }, [file])
  async function share() {
    if (!file || !url) return
    const value = new File(
      [file],
      'yozora-' + s.ui.frame.year + '.' + (video ? (file.type.includes('mp4') ? 'mp4' : 'webm') : 'png'),
      { type: file.type },
    )
    if (navigator.canShare?.({ files: [value] }))
      try {
        await navigator.share({ files: [value], title: 'Yozora' })
        return
      } catch (err) {
        if ((err as Error).name === 'AbortError') return
      }
    const link = document.createElement('a')
    link.href = url
    link.download = value.name
    link.click()
  }
  return (
    <>
      <div className="tabs">
        {modes.map((name) => (
          <button
            disabled={recording}
            key={name}
            aria-pressed={!video && mode === name}
            onClick={() => {
              recorded.current = false
              select(name)
              bump((v) => v + 1)
            }}
          >
            {t(name)}
          </button>
        ))}
      </div>
      {!video && ['card', 'poster'].includes(mode) && (
        <label>
          {t('signature')}
          <input
            value={signature}
            disabled={recording}
            maxLength={36}
            onChange={(e) => sign(e.currentTarget.value)}
          />
        </label>
      )}
      {mode !== 'scene' && !video && (
        <Toggle
          label={t('watermark')}
          disabled={recording}
          on={watermark}
          change={(v) => (p.watermark = v)}
        />
      )}
      {url && file && (
        <>
          {video ? (
            <video className="mx-auto max-h-[40svh]" src={url} controls playsInline muted />
          ) : (
            <img className="mx-auto max-h-[40svh]" src={url} alt={t(mode)} />
          )}
          <Action className="main-btn" onClick={share}>
            {t('share')} / {t('download')}
          </Action>
        </>
      )}
      {typeof MediaRecorder !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype && (
        <button
          disabled={recording}
          onClick={() => {
            recorded.current = false
            record(true)
          }}
        >
          {recording ? '● …' : t('video')}
        </button>
      )}
      {error && (
        <span role="alert" className="notice">
          {error}
        </span>
      )}
    </>
  )
}
