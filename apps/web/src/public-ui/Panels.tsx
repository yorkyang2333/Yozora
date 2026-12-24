import { useEffect, useState, useContext, useRef } from 'react'
import { Trash2 } from 'lucide-react'
import { RangeSlider } from '@/components/liquid-glass/controls/RangeSlider'
import { install, remove, savedPacks, supported, type Info } from '../offline/pack'
import { memories, prompts, type Memories } from '../offline/memories'
import { preferences as p } from './preferences'
import type { Session } from './session'
import { Action, Toggle, PlainGlass } from './Glass'
import { t } from '../locales'

export function SoundPanel({ s }: { s: Session }) {
  const [climax, mark] = useState(0),
    [file, select] = useState<File>()
  const input = useRef<HTMLInputElement>(null)
  const reduced = useContext(PlainGlass)
  async function submit() {
    if (!file) return
    s.setLocal(true)
    if (!s.ui.sound) await s.toggleSound()
    const ok = await s.audio.music(file, { climaxMs: climax * 1000, fadeMs: 1500 })
    s.ui.notice = t(ok ? 'saved' : 'unsupported')
    if (!ok) s.setLocal(false)
  }
  return (
    <>
      <Toggle label={t('sound')} on={s.ui.sound} change={s.toggleSound} />
      <h3>{t('audioHeading')}</h3>
      {(Object.keys(p.gains) as (keyof typeof p.gains)[]).map((track) =>
        reduced ? (
          <label key={track}>
            {t(track)}
            <input
              type="range"
              min="0"
              max="1"
              step=".01"
              value={p.gains[track]}
              onChange={(e) => (p.gains[track] = e.currentTarget.valueAsNumber)}
            />
          </label>
        ) : (
          <div key={track} className="mix-track">
            <RangeSlider
              theme="dark"
              label={t(track)}
              value={Math.round(p.gains[track] * 100)}
              min={0}
              max={100}
              onChange={(v) => (p.gains[track] = v / 100)}
              color="#9ac2ff"
              size="sm"
            />
          </div>
        ),
      )}
      <hr />
      <label>
        {t('localMusic')}
        <input
          type="file"
          ref={input}
          accept="audio/*"
          onChange={(e) => select(e.currentTarget.files?.[0])}
        />
      </label>
      <label>
        {t('climax')}
        <input
          type="number"
          value={climax}
          min={0}
          step=".1"
          onChange={(e) => mark(+e.currentTarget.value)}
        />
      </label>
      <div className="grid2">
        <button
          onClick={() => {
            void s.audio.music(null)
            if (input.current) input.current.value = ''
            select(undefined)
            s.setLocal(false)
          }}
        >
          {t('remove')}
        </button>
        <Action className="main-btn" disabled={!file} onClick={submit}>
          {t('save')}
        </Action>
      </div>
    </>
  )
}
export function PackPanel({ s }: { s: Session }) {
  const [busy, setBusy] = useState(false),
    [sound, mix] = useState(true),
    [packs, refresh] = useState<Info[]>([]),
    [message, notify] = useState('')
  useEffect(() => {
    void savedPacks()
      .then(refresh)
      .catch(() => notify(t('unsupported')))
  }, [])
  async function work(old?: Info) {
    if (busy) return
    setBusy(true)
    notify('')
    try {
      if (old) await remove(old)
      else await install(s.scene(), s.bus.state.settings.assets, sound, s.person())
      refresh(await savedPacks())
      notify(t('saved'))
    } catch {
      notify(t('unsupported'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Toggle label={t(s.scene()) + ' · ' + t('sound')} on={sound} change={mix} />
      <Action className="main-btn" disabled={!supported() || busy} onClick={() => work()}>
        {busy ? '…' : t('cache')}
      </Action>
      {(message || !supported()) && <span role="status">{message || t('unsupported')}</span>}
      {packs.map((item) => (
        <div className="line" key={item.key}>
          <span>
            {t(item.scene)} · {(item.bytes / 1048576).toFixed(2)} MiB
            <br />
            <small>{item.revision}</small>
          </span>
          <button disabled={busy} onClick={() => work(item)}>
            {t('remove')}
          </button>
        </div>
      ))}
    </>
  )
}

export function MemoryPanel({ s }: { s: Session }) {
  const year = s.ui.frame.year - 1
  const [values, set] = useState<Memories>({}),
    [message, notify] = useState(''),
    [locked, lock] = useState(true)
  useEffect(() => {
    let alive = true
    memories(year)
      .then((v) => {
        if (alive) {
          set(v)
          lock(false)
        }
      })
      .catch(() => notify(t('unsupported')))
    return () => {
      alive = false
    }
  }, [year])
  async function update(input: Memories, clearAll = false) {
    if (locked) return
    lock(true)
    notify('')
    try {
      const result = await memories(year, input, clearAll)
      set(result)
      s.ui.privateNotes = result
      notify(t('saved'))
    } catch {
      notify(t('unsupported'))
    } finally {
      lock(false)
    }
  }
  return (
    <>
      <p className="subtle">{t('private')}</p>
      {prompts.map((name) => (
        <div key={name}>
          <div className="line">
            <label htmlFor={name}>{t(name)}</label>
            <button
              type="button"
              disabled={locked}
              aria-label={t('remove') + ' ' + t(name)}
              onClick={() => update({ ...values, [name]: '' })}
            >
              <Trash2 />
            </button>
          </div>
          <textarea
            id={name}
            rows={2}
            maxLength={160}
            value={values[name] ?? ''}
            disabled={locked}
            className="w-full"
            onChange={(e) => {
              notify('')
              set({ ...values, [name]: e.currentTarget.value })
            }}
          />
        </div>
      ))}
      <Toggle label={t('remember')} on={p.remember} change={(v) => (p.remember = v)} />
      {message && <small role="status">{message}</small>}
      <div className="grid2">
        <button disabled={locked} onClick={() => update({}, true)}>
          {t('clearAll')}
        </button>
        <Action className="main-btn" disabled={locked} onClick={() => update(values)}>
          {t('save')}
        </Action>
      </div>
    </>
  )
}
