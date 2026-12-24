import { createContext, useContext, useEffect, useEffectEvent, useRef, useState } from 'react'
import { createClock, snapshot } from '@yozora/clock'
import type { Settings } from '@yozora/contracts'
import { AdminError, adminClient, type Role, type Session } from './api'
import { initialLocale, translate, type Label } from './locale'
import type { Timeline } from './timeline'

type Action = () => Promise<void>
type Confirmation = {
  title: string
  message: string
  onApprove: Action
  yes: Label
  danger?: boolean
}

export function createServices() {
  let session: Session | undefined
  const api = adminClient(() => session)
  const clock = createClock()
  return {
    api,
    clock,
    get session() {
      return session
    },
    setSession(next: Session) {
      session = next
    },
    dispose() {
      api.dispose()
      clock.dispose()
    },
  }
}

type Services = ReturnType<typeof createServices>
export function useAdminState(services: Services) {
  const { api, clock } = services
  const [locale, setLocale] = useState(initialLocale)
  const t = (key: Label) => translate(locale, key)
  const [session, setSessionState] = useState<Session>()
  const [site, setSite] = useState<Settings>()
  const [dialog, confirm] = useState<Confirmation>()
  const [busy, setBusy] = useState(false)
  const locked = useRef(false)
  const [fault, setFault] = useState<Label>()
  const [success, notify] = useState<Label>()

  function setSession(next: Session) {
    services.setSession(next)
    setSessionState(next)
  }
  function clearNotice() {
    setFault(undefined)
    notify(undefined)
  }
  function clear() {
    setSession({ initialized: true })
    setSite(undefined)
    confirm(undefined)
    clearNotice()
  }
  async function run(action: Action, keepNotice = false) {
    if (locked.current) return
    locked.current = true
    setBusy(true)
    setFault(undefined)
    if (!keepNotice) notify(undefined)
    try {
      await action()
    } catch (error) {
      if (error instanceof AdminError && error.status === 401) clear()
      setFault(error instanceof AdminError ? (error.message as Label) : 'failed')
    } finally {
      locked.current = false
      setBusy(false)
    }
  }
  async function refresh(auth?: Session) {
    const next = auth ?? (await api.get<Session>('session'))
    setSession(next)
    setSite(next.role ? await api.get<Settings>('settings') : undefined)
  }
  async function update(patch: unknown) {
    if (!site) return
    setSite(await api.patch(patch, site.revision))
    notify('saved')
  }
  async function audienceNow() {
    const next = await api.get<Session>('session')
    if (!next.role || next.csrf !== session?.csrf) throw new AdminError('unauthorized', 401)
    setSession(next)
    return next
  }
  const poll = useEffectEvent(async () => {
    if (!session?.role || document.hidden || locked.current || dialog) return
    try {
      const next = await api.get<Session>('session')
      if (session !== services.session || locked.current) return
      if (!next.role || next.csrf !== session.csrf) {
        clear()
        setFault('unauthorized')
        return
      }
      setSession(next)
    } catch {
      if (session === services.session && !locked.current)
        setSession({ ...session, online: undefined, targetOnline: undefined })
    }
  })
  const start = useEffectEvent(() => run(() => refresh()))
  useEffect(() => {
    void start()
    const id = window.setInterval(poll, 10_000)
    return () => clearInterval(id)
  }, [])
  useEffect(() => {
    if (site) clock.setTarget(snapshot(clock.now(), site.event).targetMs)
  }, [site, clock])
  useEffect(() => {
    document.documentElement.lang = locale
  }, [locale])
  useEffect(() => {
    if (!success) return
    const id = window.setTimeout(() => notify(undefined), 3200)
    return () => clearTimeout(id)
  }, [success])

  function audience(target = false, current = session) {
    const count = target ? current?.targetOnline : current?.online
    return (count ?? '—') + ' ' + t('online')
  }
  function time(instant: number, zone = site?.event.zone) {
    return new Intl.DateTimeFormat(locale, {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).format(instant)
  }
  function impact(current = session) {
    return [t('all'), audience(false, current), site?.event.zone].join(' · ')
  }
  return {
    api,
    clock,
    locale,
    setLocale,
    t,
    session,
    site,
    setSite,
    busy,
    fault,
    setFault,
    success,
    notify,
    clearNotice,
    clear,
    dialog,
    confirm,
    run,
    refresh,
    update,
    audience,
    audienceNow,
    time,
    impact,
    owner: session?.role === 'owner',
  }
}
export type AdminState = ReturnType<typeof useAdminState>
type Authorized = AdminState & { session: Session & { role: Role }; site: Settings; timeline: Timeline }
export const AdminContext = createContext<Authorized | null>(null)
export function useAdmin() {
  const context = useContext(AdminContext)
  if (!context) throw Error('Missing admin context')
  return context
}

/** Mounting a page while a write is in flight defers its read until the command lock is released. */
export function usePageLoad(load: Action) {
  const { busy, run } = useAdmin()
  const loaded = useRef(false)
  const start = useEffectEvent(() => run(load, true))
  useEffect(() => {
    if (busy || loaded.current) return
    loaded.current = true
    void start()
  }, [busy])
}

export function useSiteTime() {
  const { clock } = useAdmin()
  const [now, setNow] = useState(clock.now)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(clock.now()), 500)
    return () => clearInterval(timer)
  }, [clock])
  return now
}
