import { useState, type FormEvent } from 'react'
import { RefreshCw } from 'lucide-react'
import type { Post } from '@yozora/contracts'
import { useAdmin, usePageLoad } from './context'

type Decision = 'approve' | 'reject' | 'remove' | 'mute'
interface Item extends Post {
  reports?: string[]
}

export default function Review() {
  const { api, busy, t, run, fault } = useAdmin()
  const [items, setItems] = useState<Item[]>()
  async function load() {
    setItems((await api.get<{ items: Item[] }>('queue')).items ?? [])
  }
  usePageLoad(load)
  return (
    <section className="ya-card">
      <div className="ya-spread">
        <h2>
          {t('moderation')} · {items?.length ?? '—'}
        </h2>
        <button disabled={busy} onClick={() => run(load)}>
          <RefreshCw /> {t('refresh')}
        </button>
      </div>
      {items?.length === 0 && !busy && !fault && <p>{t('queueEmpty')}</p>}
      {items?.map((item) => (
        <DecisionForm key={item.id + item.state} item={item} load={load} />
      ))}
    </section>
  )
}

function DecisionForm({ item, load }: { item: Item; load: () => Promise<void> }) {
  const { api, busy, t, confirm, notify, time } = useAdmin()
  const [reason, setReason] = useState('')
  const [decision, setDecision] = useState<Decision>('approve')
  function submit(event: FormEvent) {
    event.preventDefault()
    const text = reason.trim()
    if (!text) return
    confirm({
      title: t(decision),
      message: item.alias + ' · ' + item.body + '\n' + text,
      yes: 'confirm',
      danger: decision !== 'approve',
      async onApprove() {
        await api.post('posts/' + encodeURIComponent(item.id) + '/decision', { decision, reason: text })
        setReason('')
        setDecision('approve')
        await load()
        notify('saved')
      },
    })
  }
  return (
    <form className="ya-item" onSubmit={submit}>
      <small>
        {t(item.kind)} · {item.alias} · {time(item.createdAt)}
      </small>
      <strong>{item.body}</strong>
      {item.reports?.map((report, i) => (
        <p key={i}>
          {t('reports')} · {report}
        </p>
      ))}
      <div className="ya-row">
        <input
          type="text"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder={t('reason')}
          aria-label={t('reason')}
          required
          maxLength={160}
        />
        <select
          value={decision}
          onChange={(e) => setDecision(e.target.value as Decision)}
          aria-label={t('moderation')}
        >
          <option value="approve">{t('approve')}</option>
          {item.state === 'pending' ? (
            <option value="reject">{t('reject')}</option>
          ) : (
            <option value="remove">{t('remove')}</option>
          )}
          <option value="mute">{t('mute')}</option>
        </select>
        <button className="ya-primary" type="submit" disabled={busy || !reason.trim()}>
          {t('confirm')}
        </button>
      </div>
    </form>
  )
}
