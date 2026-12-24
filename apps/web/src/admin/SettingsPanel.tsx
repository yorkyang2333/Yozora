import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import { localChoices, snapshot, wallDateTime } from '@yozora/clock'
import type { EventConfig, Scene, Settings, Weather } from '@yozora/contracts'
import { Switch } from '@/components/liquid-glass/controls/Switch'
import type { Role } from './api'
import { useAdmin, usePageLoad } from './context'
import { ActionButton } from './ui'

interface User {
  username: string
  role: Role
}
interface Inspection {
  revision: number
  posts: number
  assets: number
  admins: number
  confirmToken: string
}

export default function SettingsPanel() {
  return (
    <div className="ya-grid">
      <SiteForm />
      <div className="ya-stack">
        <Backup />
        <Accounts />
      </div>
    </div>
  )
}

function SiteForm() {
  const { site, t, busy, confirm, impact, clock, update, timeline } = useAdmin()
  const live = useSyncExternalStore(timeline.subscribe, timeline.isLive)
  const [event, setEvent] = useState(site.event)
  const [defaults, setDefaults] = useState(site.defaults)
  const [features, setFeatures] = useState(site.features)
  const [moderation, setModeration] = useState(site.moderation)
  const [keywords, setKeywords] = useState(() => (site.keywords ?? []).join('\n'))
  const [initialTime] = useState(clock.now)
  const initialTarget = snapshot(initialTime, site.event).targetMs
  const [localTime, setLocalTime] = useState(() => wallDateTime(initialTarget, event.zone))
  const zone = event.zone.trim()
  const zones = useMemo(
    () => [
      ...new Set([
        'UTC',
        'Asia/Shanghai',
        'Asia/Tokyo',
        site.event.zone,
        ...(Intl.supportedValuesOf?.('timeZone') ?? []),
      ]),
    ],
    [site.event.zone],
  )
  const choices = useMemo(() => {
    try {
      return localChoices(localTime, zone)
    } catch {
      return []
    }
  }, [localTime, zone])
  const [offset, setOffset] = useState(
    () => choices.find((option) => option.targetMs === initialTarget)?.offset ?? '',
  )
  const selected = choices.length === 1 ? choices[0] : choices.find((option) => option.offset === offset)
  const next = useMemo(() => {
    const { mode, id, name, endText } = event
    const config: EventConfig = { id, mode, zone }
    if (mode === 'fixed') {
      if (!selected) return
      config.targetMs = selected.targetMs
      config.name = name?.trim()
      config.endText = endText?.trim()
    }
    try {
      const { targetMs } = snapshot(initialTime, config)
      return { config, utc: new Date(targetMs).toISOString() }
    } catch {
      return undefined
    }
  }, [event, zone, selected, initialTime])

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!next || busy) return
    const patch = {
      event: { name: '', targetMs: 0, endText: '', ...next.config },
      features,
      defaults,
      moderation,
      keywords: keywords
        .split('\n')
        .map((k) => k.trim())
        .filter(Boolean),
    }
    confirm({
      title: t('save'),
      message: impact() + '\n' + next.utc + ' · ' + zone,
      yes: 'confirm',
      onApprove: () => update(patch),
    })
  }
  return (
    <form className="ya-card" onSubmit={submit}>
      <h2>{t('target')}</h2>
      <label>
        {t('mode')}
        <select
          value={event.mode}
          onChange={(e) => setEvent({ ...event, mode: e.target.value as EventConfig['mode'] })}
        >
          <option value="annual">{t('annual')}</option>
          <option value="fixed">{t('fixed')}</option>
        </select>
      </label>
      <label>
        {t('zone')}
        <input
          value={event.zone}
          onChange={(e) => {
            setEvent({ ...event, zone: e.target.value })
            setOffset('')
          }}
          list="ya-zones"
          required
        />
        <datalist id="ya-zones">
          {zones.map((value) => (
            <option value={value} key={value} />
          ))}
        </datalist>
      </label>
      {event.mode === 'fixed' && (
        <>
          <label>
            {t('name')}
            <input
              value={event.name ?? ''}
              onChange={(e) => setEvent({ ...event, name: e.target.value })}
              required
              maxLength={80}
            />
          </label>
          <label>
            {t('target')}
            <input
              value={localTime}
              onChange={(e) => {
                setLocalTime(e.target.value)
                setOffset('')
              }}
              type="datetime-local"
              min="1970-01-01T00:00"
              step={1}
              required
            />
          </label>
          {choices.length > 1 && (
            <label>
              {t('offset')}
              <select value={offset} onChange={(e) => setOffset(e.target.value)} required>
                <option disabled value="">
                  {t('offset')}
                </option>
                {choices.map((choice) => (
                  <option key={choice.offset} value={choice.offset}>
                    UTC{choice.offset}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            {t('endText')}
            <input
              value={event.endText ?? ''}
              onChange={(e) => setEvent({ ...event, endText: e.target.value })}
              maxLength={160}
            />
          </label>
        </>
      )}
      {next ? (
        <p>UTC · {next.utc}</p>
      ) : (
        <p role="alert">{t(event.mode === 'fixed' && !choices.length ? 'gap' : 'invalidTime')}</p>
      )}
      <h2>{t('defaults')}</h2>
      <div className="ya-row">
        <label>
          {t('scene')}
          <select
            value={defaults.scene}
            onChange={(e) => setDefaults({ ...defaults, scene: e.target.value as Scene })}
          >
            <option value="winter">{t('winter')}</option>
            <option value="coast">{t('coast')}</option>
          </select>
        </label>
        <label>
          {t('weather')}
          <select
            value={defaults.weather}
            onChange={(e) => setDefaults({ ...defaults, weather: e.target.value as Weather })}
          >
            <option value="snow">{t('snow')}</option>
            <option value="rain">{t('rain')}</option>
            <option value="clear">{t('clear')}</option>
          </select>
        </label>
      </div>
      <div className="ya-check">
        {(['character', 'sound'] as const).map((key) => (
          <Switch
            key={key}
            theme="dark"
            color="#f5bd5d"
            labelSide="left"
            label={t(key)}
            checked={defaults[key]}
            onChange={(value) => setDefaults({ ...defaults, [key]: value })}
          />
        ))}
        {(['interaction', 'wishes', 'fireworks'] as const).map((key) => (
          <Switch
            key={key}
            theme="dark"
            color="#f5bd5d"
            labelSide="left"
            label={t(key)}
            disabled={!live && key === 'interaction'}
            checked={features[key]}
            onChange={(value) => setFeatures({ ...features, [key]: value })}
          />
        ))}
      </div>
      <label>
        {t('policy')}
        <select
          value={moderation ?? 'manual'}
          onChange={(e) => setModeration(e.target.value as Settings['moderation'])}
        >
          <option value="manual">{t('manual')}</option>
          <option value="keyword">{t('keyword')}</option>
        </select>
      </label>
      {moderation === 'keyword' && (
        <label>
          {t('keywords')}
          <textarea value={keywords} onChange={(e) => setKeywords(e.target.value)} rows={4} />
        </label>
      )}
      <ActionButton type="submit" disabled={busy || !next}>
        {t('save')}
      </ActionButton>
    </form>
  )
}

function Backup() {
  const { site, api, t, run, busy, confirm, clock, clear } = useAdmin()
  const fileInput = useRef<HTMLInputElement>(null)
  const [inspection, setInspection] = useState<Inspection>()
  const downloads = useRef(new Map<string, number>())
  useEffect(() => {
    const urls = downloads.current
    return () => {
      urls.forEach((id, url) => {
        clearTimeout(id)
        URL.revokeObjectURL(url)
      })
      urls.clear()
    }
  }, [])
  async function saveBackup() {
    const archive = await api.post<Blob>('backups')
    if (!fileInput.current) return
    const link = document.createElement('a')
    const url = URL.createObjectURL(archive)
    link.href = url
    link.download = 'yozora-' + new Date(clock.now()).toISOString().replace(/[:.]/g, '-') + '.zip'
    link.click()
    downloads.current.set(
      url,
      window.setTimeout(() => {
        URL.revokeObjectURL(url)
        downloads.current.delete(url)
      }, 1000),
    )
  }
  async function inspect() {
    const file = fileInput.current?.files?.[0]
    if (!file) return
    setInspection(undefined)
    const data = new FormData()
    data.set('file', file)
    data.set('dryRun', 'true')
    const report = await api.post<Inspection>('restore', data)
    if (file === fileInput.current?.files?.[0]) setInspection(report)
  }
  function restore() {
    if (!inspection) return
    const { revision, posts, assets, admins, confirmToken } = inspection
    confirm({
      title: t('restore'),
      message: [
        t('backupHelp'),
        t('revision') + ' ' + site.revision + ' → ' + revision,
        t('posts') + ' ' + posts,
        t('assets') + ' ' + assets,
        t('users') + ' ' + admins,
      ].join('\n'),
      yes: 'restore',
      danger: true,
      async onApprove() {
        await api.post('restore', { confirmToken })
        clear()
      },
    })
  }
  return (
    <section className="ya-card">
      <h2>{t('backup')}</h2>
      <p>{t('backupHelp')}</p>
      <button disabled={busy} onClick={() => run(saveBackup)}>
        {t('createBackup')}
      </button>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void run(inspect)
        }}
      >
        <input
          ref={fileInput}
          type="file"
          aria-label={t('backup')}
          accept=".zip"
          disabled={busy}
          required
          onChange={() => setInspection(undefined)}
        />
        <button type="submit" disabled={busy}>
          {t('dryRun')}
        </button>
      </form>
      {inspection && (
        <>
          <p>
            {t('revision')} {inspection.revision} · {t('posts')} {inspection.posts} · {t('assets')}{' '}
            {inspection.assets} · {t('users')} {inspection.admins}
          </p>
          <button className="ya-danger" disabled={busy} onClick={restore}>
            {t('restore')}
          </button>
        </>
      )}
    </section>
  )
}

function Accounts() {
  const { api, t, busy, confirm, notify } = useAdmin()
  const [users, setUsers] = useState<User[]>([])
  async function loadUsers() {
    setUsers((await api.get<{ items: User[] }>('users')).items)
  }
  usePageLoad(loadUsers)
  function createUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const role = data.get('role') as Role
    const username = String(data.get('username')).trim()
    confirm({
      title: t('createUser'),
      message: username + ' · ' + t(role),
      yes: 'confirm',
      async onApprove() {
        await api.post('users', { role, username, password: data.get('password') })
        form.reset()
        await loadUsers()
        notify('saved')
      },
    })
  }
  return (
    <form className="ya-card" onSubmit={createUser}>
      <h2>{t('users')}</h2>
      {users.map((user) => (
        <p key={user.username}>
          {user.username} · {t(user.role)}
        </p>
      ))}
      <label>
        {t('username')}
        <input name="username" autoComplete="off" required maxLength={32} />
      </label>
      <label>
        {t('password')}
        <input
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={10}
          maxLength={128}
          placeholder={t('passwordHelp')}
        />
      </label>
      <label>
        {t('role')}
        <select name="role" defaultValue="moderator">
          <option value="moderator">{t('moderator')}</option>
          <option value="director">{t('director')}</option>
        </select>
      </label>
      <ActionButton type="submit" disabled={busy}>
        {t('createUser')}
      </ActionButton>
    </form>
  )
}
