import { useLayoutEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import {
  ArrowUpRight,
  Clapperboard,
  ChevronDown,
  House,
  Image,
  Layers,
  LogOut,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react'
import { snapshot } from '@yozora/clock'
import type { Locale } from '@yozora/contracts'
import { consumeSetupToken, type Session } from './api'
import {
  AdminContext,
  createServices,
  useAdmin,
  useAdminState,
  useSiteTime,
  type AdminState,
} from './context'
import { languages } from './locale'
import { createTimeline } from './timeline'
import { ActionButton, Modal } from './ui'
import Director from './Director'
import SettingsPanel from './SettingsPanel'
import Library from './Library'
import Review from './Review'
import ShowEditor from './ShowEditor'
import './admin.css'

const nav = [
  { id: 'overview', icon: House },
  { id: 'director', icon: Clapperboard },
  { id: 'show', icon: Layers },
  { id: 'moderation', icon: ShieldCheck },
  { id: 'assets', icon: Image },
  { id: 'settings', icon: Settings },
] as const
type Page = (typeof nav)[number]['id']

export default function Admin() {
  const [services, setServices] = useState<ReturnType<typeof createServices>>()
  const [token, setToken] = useState('')
  useLayoutEffect(() => {
    // Consume the fragment before starting the clock or the session request, including in StrictMode.
    const setup = consumeSetupToken()
    if (setup) setToken(setup)
    const instance = createServices()
    instance.clock.start()
    setServices(instance)
    return () => instance.dispose()
  }, [])
  return services && <AdminShell services={services} token={token} setToken={setToken} />
}

function AdminShell({
  services,
  token,
  setToken,
}: {
  services: ReturnType<typeof createServices>
  token: string
  setToken: (value: string) => void
}) {
  const state = useAdminState(services)
  const { session, site, locale, busy, dialog, confirm, t, fault, success, clearNotice, run } = state
  useLayoutEffect(() => {
    if (session?.initialized) setToken('')
  }, [session?.initialized, setToken])
  const notice = fault ?? success
  return (
    <div className="yo-admin dark" lang={locale} data-theme="dark">
      {session?.role && site ? (
        <Workspace key={session.role} state={state} />
      ) : (
        <Entry state={state} token={token} setToken={setToken} />
      )}
      {busy && (
        <div className="ya-progress" role="status">
          {t('processing')}
        </div>
      )}
      {notice && (
        <div className={'ya-notice' + (fault ? ' error' : '')} role={fault ? 'alert' : 'status'}>
          {t(notice)}
          <button aria-label={t('close')} onClick={clearNotice}>
            <X />
          </button>
        </div>
      )}
      {dialog && (
        <Modal title={dialog.title} onCancel={() => confirm(undefined)}>
          <p>{dialog.message}</p>
          <div className="ya-row">
            <button onClick={() => confirm(undefined)}>{t('cancel')}</button>
            <ActionButton
              className={dialog.danger ? 'ya-danger' : 'ya-primary'}
              disabled={busy}
              onClick={() => {
                confirm(undefined)
                return run(dialog.onApprove)
              }}
            >
              {t(dialog.yes)}
            </ActionButton>
          </div>
        </Modal>
      )}
    </div>
  )
}

function Language({ state: { locale, setLocale, t } }: { state: AdminState }) {
  return (
    <select value={locale} onChange={(e) => setLocale(e.target.value as Locale)} aria-label={t('language')}>
      {Object.entries(languages).map(([key, name]) => (
        <option key={key} value={key}>
          {name}
        </option>
      ))}
    </select>
  )
}

function Logo() {
  return (
    <a href="/" className="ya-logo">
      <svg viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
        <path d="M18 2L21.2 14.7 34 18 21.2 21.3 18 34 14.8 21.3 2 18 14.8 14.7Z" />
      </svg>
      Yozora
    </a>
  )
}

function Entry({
  state,
  token,
  setToken,
}: {
  state: AdminState
  token: string
  setToken: (value: string) => void
}) {
  const { api, session, busy, fault, t, run, refresh } = state
  function auth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    void run(async () => {
      const setup = !session?.initialized
      const result = await api.post<Session>(setup ? 'setup' : 'login', {
        username: String(data.get('username')).trim(),
        password: data.get('password'),
        ...(setup ? { token: token.trim() } : {}),
      })
      form.reset()
      setToken('')
      await refresh(result)
    })
  }
  return (
    <div className="ya-entry">
      <form className="ya-card ya-auth" onSubmit={auth} aria-busy={busy}>
        <div className="ya-spread">
          <Logo />
          <Language state={state} />
        </div>
        {session && !session.role ? (
          <>
            <h1>{t(session.initialized ? 'admin' : 'setup')}</h1>
            {!session.initialized && (
              <>
                <p>{t('setupHelp')}</p>
                <label>
                  {t('token')}
                  <input
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    type="password"
                    autoComplete="off"
                    required
                    name="token"
                  />
                </label>
              </>
            )}
            <label>
              {t('username')}
              <input defaultValue="admin" name="username" autoComplete="username" required maxLength={32} />
            </label>
            <label>
              {t('password')}
              <input
                type="password"
                name="password"
                autoComplete={session.initialized ? 'current-password' : 'new-password'}
                required
                minLength={10}
                maxLength={128}
                placeholder={t('passwordHelp')}
              />
            </label>
            <ActionButton type="submit" disabled={busy}>
              {t(session.initialized ? 'login' : 'setup')}
            </ActionButton>
          </>
        ) : fault ? (
          <button type="button" onClick={() => run(() => refresh())}>
            {t('retry')}
          </button>
        ) : (
          <p>{t('loading')}</p>
        )}
        <a href="/">{t('open')} ↗</a>
      </form>
    </div>
  )
}

function Workspace({ state }: { state: AdminState }) {
  const [timeline] = useState(() => createTimeline())
  const { session, site } = state
  if (!session?.role || !site) return null
  return (
    <AdminContext value={{ ...state, site, session: { ...session, role: session.role }, timeline }}>
      <Navigation />
    </AdminContext>
  )
}

function Navigation() {
  const context = useAdmin()
  const { session, site, t, busy, api, timeline, audience, clearNotice, run, clear } = context
  const [page, setPage] = useState<Page>(session.role === 'moderator' ? 'moderation' : 'director')
  const [account, setAccount] = useState(false)
  const accountButton = useRef<HTMLButtonElement>(null)
  const online = typeof session.online === 'number'
  const live = useSyncExternalStore(timeline.subscribe, timeline.isLive)
  const tabs = nav.filter(({ id }) => {
    if (session.role === 'owner' || id === 'overview') return true
    if (session.role === 'moderator') return id === 'moderation'
    return id !== 'settings' && id !== 'moderation'
  })
  function change(tab: Page) {
    setAccount(false)
    setPage(tab)
    clearNotice()
  }
  function logout() {
    void run(async () => {
      await api.post('logout')
      clear()
    })
  }
  return (
    <>
      <aside className="ya-side">
        <Logo />
        <nav aria-label={t('admin')}>
          {tabs.map(({ id, icon: Icon }) => (
            <button
              key={id}
              aria-label={t(id)}
              title={t(id)}
              aria-current={page === id ? 'page' : undefined}
              onClick={() => change(id)}
            >
              <Icon aria-hidden="true" />
              <span>{t(id)}</span>
            </button>
          ))}
        </nav>
        <div
          className="ya-profile"
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) setAccount(false)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setAccount(false)
              accountButton.current?.focus()
            }
          }}
        >
          <button
            ref={accountButton}
            className="ya-account"
            aria-label={session.username}
            aria-expanded={account}
            onClick={() => setAccount(!account)}
          >
            <span className="ya-avatar" aria-hidden="true">
              {Array.from(session.username ?? 'A')[0]?.toUpperCase()}
            </span>
            <span>{session.username}</span>
            <ChevronDown />
          </button>
          {account && (
            <div className="ya-popover">
              <Language state={context} />
              <button disabled={busy} onClick={logout}>
                <LogOut /> {t('logout')}
              </button>
            </div>
          )}
        </div>
      </aside>
      <div className="ya-main">
        <header className="ya-head">
          <h1>{t(page)}</h1>
          <div className={online ? 'ya-live' : 'ya-dim'}>
            {online && <i />}
            {t(online ? 'siteLive' : 'siteOffline')}
          </div>
          {!live && (
            <span className="ya-private" role="status">
              {t('privateMode')}
            </span>
          )}
          <span className="ya-number">{audience()}</span>
          <a href="/" target="_blank" rel="noopener">
            {t('open')} <ArrowUpRight />
          </a>
        </header>
        <main key={page} aria-busy={busy}>
          {page === 'director' && <Director />}
          {page === 'moderation' && <Review />}
          {page === 'assets' && <Library />}
          {page === 'settings' && <SettingsPanel key={site.revision} />}
          {page === 'show' && <ShowEditor key={site.revision} />}
          {page === 'overview' && <Overview />}
        </main>
      </div>
    </>
  )
}

function Overview() {
  const { t, clock, site, time, session, run, refresh, busy } = useAdmin()
  const live = snapshot(useSiteTime(), site.event)
  const { source, rtt, lastSync } = clock.diagnostics()
  return (
    <div className="ya-grid">
      <section className="ya-card">
        <h2>{t('target')}</h2>
        <strong>{site.event.name || t(site.event.mode)}</strong>
        <p>
          {time(live.targetMs)} · {site.event.zone}
        </p>
        <p>{live.eventKey}</p>
        <button disabled={busy} onClick={() => run(() => refresh())}>
          {t('refresh')}
        </button>
      </section>
      <section className="ya-card">
        <h2>
          {t('source')} · {t(source)}
        </h2>
        <p>
          {time(live.now)} · {live.zone}
        </p>
        {!!lastSync && <p>RTT {rtt.toFixed(1)} ms</p>}
        <p>
          {t('revision')} {site.revision}
        </p>
        <p>
          {t('role')} · {t(session.role)}
        </p>
      </section>
    </div>
  )
}
