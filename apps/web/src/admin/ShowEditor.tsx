import { useState } from 'react'
import { validScript } from '@yozora/show'
import type { Script, Settings } from '@yozora/contracts'
import { useAdmin } from './context'
import { createTimeline } from './timeline'
import { ActionButton } from './ui'
import Preview from './Preview'

const example: Script = {
  id: 'new-year',
  version: 1,
  durationMs: 180000,
  cues: [
    { id: 'meteor', atMs: 65000, durationMs: 0, track: 'fx', action: 'meteor', args: {} },
    { id: 'light', atMs: 120000, durationMs: 500, track: 'light', action: 'flash', args: { value: 0.6 } },
  ],
}

export default function ShowEditor() {
  const { site, t, busy, confirm, impact, update, setFault } = useAdmin()
  const [text, setText] = useState(() => (site.script ? JSON.stringify(site.script, null, 2) : ''))
  const [draft, setDraft] = useState<Settings>()
  const [timeline] = useState(() => createTimeline(true))
  function submit(save: boolean) {
    let script: Script | undefined
    if (text.trim()) {
      try {
        script = JSON.parse(text)
      } catch {
        script = undefined
      }
      if (!validScript(script)) {
        setFault('scriptError')
        return
      }
    }
    setFault(undefined)
    if (save) {
      confirm({
        title: t('save'),
        message: impact(),
        yes: 'confirm',
        onApprove: () => update({ script: script ?? null }),
      })
    } else {
      setDraft({ ...site, script })
    }
  }
  return (
    <div className="ya-grid">
      <section className="ya-card">
        <h2>{t('script')}</h2>
        <p>{t('scriptHelp')}</p>
        <div className="ya-row">
          <button onClick={() => setText(JSON.stringify(example, null, 2))}>{t('example')}</button>
          <button onClick={() => setText('')}>{t('clearText')}</button>
        </div>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="ya-editor"
          aria-label={t('script')}
          spellCheck={false}
          rows={16}
          maxLength={125000}
        />
        <div className="ya-row">
          <button onClick={() => submit(false)}>{t('draft')}</button>
          <ActionButton disabled={busy} onClick={() => submit(true)}>
            {t('save')}
          </ActionButton>
        </div>
      </section>
      <Preview settings={draft ?? site} timeline={timeline} />
    </div>
  )
}
