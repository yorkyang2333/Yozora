import { useState, useEffect, useRef, type MouseEvent } from 'react'
import { t } from '../locales'
import { portraitIds, portraitViews, portraitUrl, portraitThumbUrl, type PortraitId } from '../portraits'
import { preferences as p } from './preferences'
import { Choice, Toggle } from './Glass'
import type { Session } from './session'
import { portraitBox } from './presentation'

export function portraitName(id: PortraitId) {
  const [glm, qwen, hunyuan, doubao] = t('portraitNames').split(',')
  return {
    deepseek: 'DeepSeek',
    gpt: 'GPT',
    claude: 'Claude',
    grok: 'Grok',
    kimi: 'Kimi',
    gemini: 'Gemini',
    glm,
    qwen,
    minimax: 'MiniMax',
    seed: 'Seedance',
    llama: 'Llama',
    mistral: 'Mistral',
    hunyuan,
    mimo: 'MiMo',
    doubao,
  }[id]
}

function usePortraitLoad(src: string) {
  const [failed, setFailed] = useState('')
  const missing = failed === src
  useEffect(() => {
    if (!missing) return
    const retry = () => setFailed('')
    window.addEventListener('online', retry)
    return () => window.removeEventListener('online', retry)
  }, [missing])
  return { missing, onError: () => setFailed(src), onLoad: () => setFailed('') }
}

export function Companion({ s, still }: { s: Session; still: boolean }) {
  const { id, facing, visible, custom } = s.person()
  const src = portraitUrl(id, facing)
  const { missing, onError, onLoad } = usePortraitLoad(src)
  const [ratio, measure] = useState(0.54)
  const image = useRef<HTMLImageElement>(null)
  const { width, height, right, bottom } = portraitBox(s.ui.width, s.ui.height, ratio)
  if (!visible || s.ui.map || (!custom && missing)) return null
  function onClick(e: MouseEvent) {
    const el = image.current
    if (e.detail && el?.naturalWidth) {
      const box = el.getBoundingClientRect()
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 1
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      if (ctx) {
        ctx.drawImage(
          el,
          Math.floor(((e.clientX - box.x) * el.naturalWidth) / box.width),
          Math.floor(((e.clientY - box.y) * el.naturalHeight) / box.height),
          1,
          1,
          0,
          0,
          1,
          1,
        )
        if (ctx.getImageData(0, 0, 1, 1).data[3] < 24) return
      }
    }
    s.greet()
  }
  const interactive = still && s.ui.frame.t < -120000
  if (custom)
    return interactive ? <button className="companion" aria-label={t('character')} onClick={s.greet} /> : null
  return (
    <button
      type="button"
      className="portrait-layer"
      data-person={id}
      data-facing={facing}
      aria-label={t('character')}
      disabled={!interactive}
      aria-hidden={!interactive}
      style={
        {
          width,
          height: height + bottom,
          right,
          bottom: 0,
          '--portrait': 'url(' + src + ')',
        } as React.CSSProperties
      }
      onClick={onClick}
    >
      <img
        key={src}
        ref={image}
        draggable={false}
        alt=""
        style={{ height }}
        src={src}
        onLoad={(e) => {
          measure(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)
          onLoad()
        }}
        onError={onError}
      />
    </button>
  )
}

export function PortraitPicker({ s }: { s: Session }) {
  const { id, facing, visible } = s.person()
  const src = portraitUrl(id, facing)
  const { missing, onError, onLoad } = usePortraitLoad(src)
  return (
    <>
      <div className="cast-preview">
        {missing ? (
          <span role="alert">{t('artMissing')}</span>
        ) : (
          <img key={src} src={src} alt={portraitName(id)} onError={onError} onLoad={onLoad} />
        )}
        <strong>{portraitName(id)}</strong>
      </div>
      <Choice
        label={t('view')}
        values={portraitViews.map((value) => ({ value, label: t(value === 'back' ? 'rear' : value) }))}
        current={facing}
        choose={(v) => {
          p.facing = v
          p.companion = id
          p.showCompanion = true
        }}
      />
      <div role="group" className="cast-grid" aria-label={t('choose')}>
        {portraitIds.map((entry) => (
          <button
            type="button"
            key={entry}
            aria-pressed={id === entry}
            onClick={() => {
              p.companion = entry
              p.showCompanion = true
            }}
          >
            <img src={portraitThumbUrl(entry)} alt="" loading="lazy" />
            <span>{portraitName(entry)}</span>
          </button>
        ))}
      </div>
      <Toggle label={t('character')} on={visible} change={(v) => (p.showCompanion = v)} />
      <a className="subtle" href="/portraits/NOTICE.md" target="_blank" rel="noopener">
        {t('authorCredits')} ↗
      </a>
    </>
  )
}
