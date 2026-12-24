import { useRef, useState, type FormEvent } from 'react'
import { RefreshCw } from 'lucide-react'
import type { Settings } from '@yozora/contracts'
import { useAdmin, usePageLoad } from './context'
import { ActionButton } from './ui'

const kinds = ['winter', 'winter-mobile', 'coast', 'coast-mobile', 'girl', 'girl-coast', 'music'] as const
type Kind = (typeof kinds)[number]
interface Asset {
  id: string
  kind: Kind
  digest: string
  url: string
  state: 'staged' | 'active' | 'archived'
  size: number
}
interface Catalog {
  items: Asset[]
  history?: number[]
  assetRev?: number
}
function action(item: Asset) {
  return item.state === 'active' ? 'original' : item.state === 'archived' ? 'revert' : 'publish'
}

export default function Library() {
  const { setSite, api, busy, owner, t, run, confirm, notify, impact } = useAdmin()
  const [catalog, setCatalog] = useState<Catalog>({ items: [] })
  const { items, history = [], assetRev = 1 } = catalog
  const [chosen, setChosen] = useState<Partial<Record<Kind, Asset>>>({})
  const [rollback, setRollback] = useState('')
  const [choice, setChoice] = useState<Kind>('winter')
  const upload = useRef<HTMLInputElement>(null)
  const batch = Object.values(chosen).map(({ kind, id, digest }) => ({ kind, id, sha256: digest }))

  async function load() {
    const data = await api.get<Catalog>('assets')
    setCatalog({ ...data, history: data.history ?? [], items: data.items ?? [] })
    setRollback('')
    setChosen({})
  }
  usePageLoad(load)
  function choose(item: Asset) {
    const next = { ...chosen }
    if (chosen[item.kind]?.id === item.id) delete next[item.kind]
    else next[item.kind] = item
    setChosen(next)
  }
  function release(title: string, body: unknown, detail?: string) {
    if (!owner) return
    confirm({
      title,
      message: [detail, impact()].filter(Boolean).join('\n'),
      yes: 'confirm',
      async onApprove() {
        setSite(await api.post<Settings>('releases', body))
        await load()
        notify('saved')
      },
    })
  }
  function stage(event: FormEvent) {
    event.preventDefault()
    const file = upload.current?.files?.[0]
    if (!file) return
    const data = new FormData()
    data.set('file', file)
    data.set('kind', choice)
    void run(async () => {
      await api.post('assets', data)
      if (upload.current) upload.current.value = ''
      await load()
      notify('saved')
    })
  }
  return (
    <section className="ya-card">
      <div className="ya-spread">
        <h2>
          {t('assets')} · {items.length}
        </h2>
        <button disabled={busy} onClick={() => run(load)}>
          <RefreshCw />
          {t('refresh')}
        </button>
      </div>
      <p>{t('assetHelp')}</p>
      <form className="ya-row" onSubmit={stage}>
        <select
          value={choice}
          aria-label={t('assets')}
          onChange={(event) => setChoice(event.target.value as Kind)}
          disabled={busy}
        >
          {kinds.map((kind) => (
            <option key={kind} value={kind}>
              {t(kind)}
            </option>
          ))}
        </select>
        <input
          key={choice}
          ref={upload}
          type="file"
          required
          aria-label={t('assets')}
          disabled={busy}
          accept={choice === 'music' ? 'audio/mpeg' : 'image/png,image/webp,image/jpeg'}
        />
        <ActionButton type="submit" disabled={busy}>
          {t('upload')}
        </ActionButton>
      </form>
      {owner && (items.length > 0 || history.length > 0) && (
        <div className="ya-row">
          <strong>v{assetRev}</strong>
          <button
            disabled={busy || !batch.length}
            onClick={() =>
              release(
                t('publishBatch') + ' · ' + batch.length,
                { manifest: { items: batch, baseAssetRev: assetRev } },
                batch.map((item) => t(item.kind) + ' · ' + item.sha256.slice(0, 8)).join(' / '),
              )
            }
          >
            {t('publishBatch')} · {batch.length}
          </button>
          {history.length > 0 && (
            <>
              <select value={rollback} onChange={(e) => setRollback(e.target.value)} aria-label={t('revert')}>
                <option value="">{t('history')}</option>
                {history.map((number) => (
                  <option key={number} value={number}>
                    v{number}
                  </option>
                ))}
              </select>
              <button
                disabled={busy || !rollback}
                onClick={() =>
                  release(
                    t('revert') + ' · v' + rollback,
                    { rollbackTo: Number(rollback) },
                    'v' + assetRev + ' → v' + rollback,
                  )
                }
              >
                {t('revert')}
              </button>
            </>
          )}
        </div>
      )}
      {items.map((item) => (
        <div key={item.id} className="ya-item">
          <div className="ya-spread">
            {owner && (
              <input
                type="checkbox"
                aria-label={t('publishBatch') + ' · ' + t(item.kind)}
                checked={chosen[item.kind]?.id === item.id}
                onChange={() => choose(item)}
              />
            )}
            {item.url &&
              (item.kind === 'music' ? (
                <audio src={item.url} aria-label={t(item.kind)} controls preload="none" />
              ) : (
                <a href={item.url} target="_blank" rel="noopener">
                  <img className="ya-thumb" src={item.url} alt={t(item.kind)} loading="lazy" />
                </a>
              ))}
            <div>
              <strong>
                {t(item.kind)} · {t(item.state)}
              </strong>
              <p>
                {(item.size / 1048576).toFixed(2)} MiB · <code>{item.digest.slice(0, 16)}</code>
              </p>
            </div>
            {owner && (
              <button
                disabled={busy}
                onClick={() =>
                  release(
                    t(action(item)) + ' · ' + t(item.kind),
                    item.state === 'active' ? { kind: item.kind } : { id: item.id },
                  )
                }
              >
                {t(action(item))}
              </button>
            )}
          </div>
        </div>
      ))}
    </section>
  )
}
