import {
  computed,
  inject,
  onMounted,
  onUnmounted,
  provide,
  ref,
  shallowRef,
  watch,
  type InjectionKey,
} from 'vue'
import { createClock, snapshot } from '@yozora/clock'
import type { Settings } from '@yozora/contracts'
import { AdminError, adminClient, type Session } from './api'
import { initialLocale, translate, type Label } from './locale'

type Confirmation = {
  title: string
  message: string
  onApprove: () => Promise<void>
  yes: Label
  danger?: boolean
}
const key: InjectionKey<ReturnType<typeof setupAdmin>> = Symbol('admin')
export function useAdmin() {
  const context = inject(key)
  if (!context) throw Error('Missing admin context')
  return context
}
export function provideAdmin() {
  const context = setupAdmin()
  provide(key, context)
  return context
}

function setupAdmin() {
  const locale = ref(initialLocale())
  const t = (key: Label) => translate(locale.value, key)
  const session = shallowRef<Session>()
  const site = shallowRef<Settings>()
  const api = adminClient(() => session.value)
  const clock = createClock()
  const now = ref(clock.now())
  const live = computed(() => site.value && snapshot(now.value, site.value.event))
  const owner = computed(() => session.value?.role === 'owner')
  const busy = ref(false)
  const fault = ref<Label>(),
    success = ref<Label>()
  const dialog = shallowRef<Confirmation>()
  const confirm = (question: Confirmation) => {
    dialog.value = question
  }
  let poll: number | undefined, tick: number | undefined, notice: number | undefined
  function notify(message: Label) {
    success.value = message
    clearTimeout(notice)
    notice = window.setTimeout(() => {
      success.value = undefined
    }, 3200)
  }
  function clear() {
    session.value = { initialized: true }
    site.value = undefined
    dialog.value = undefined
    success.value = undefined
    fault.value = undefined
  }
  async function run(action: () => Promise<void>, keepNotice = false) {
    if (busy.value) return
    busy.value = true
    fault.value = undefined
    if (!keepNotice) success.value = undefined
    try {
      await action()
    } catch (e) {
      if (e instanceof AdminError && e.status === 401) clear()
      fault.value = e instanceof AdminError ? (e.message as Label) : 'failed'
    } finally {
      busy.value = false
    }
  }
  // A tab can mount while authentication or a settings save is still completing.
  // Defer its initial read until that write releases the shared command lock.
  function loadWhenReady(action: () => Promise<void>) {
    if (!busy.value) {
      void run(action, true)
      return
    }
    const stop = watch(busy, (locked) => {
      if (locked) return
      stop()
      void run(action, true)
    })
  }
  async function refresh(s?: Session) {
    const auth = s ?? (await api.get<Session>('session'))
    session.value = auth
    site.value = auth.role ? await api.get<Settings>('settings') : undefined
  }
  async function pollSession() {
    const current = session.value
    if (!current?.role || document.hidden || busy.value || dialog.value) return
    try {
      const next = await api.get<Session>('session')
      if (current !== session.value) return
      if (next.csrf !== current.csrf) {
        clear()
        fault.value = 'unauthorized'
        return
      }
      session.value = next
    } catch {
      if (current === session.value)
        session.value = { ...current, online: undefined, targetOnline: undefined }
    }
  }
  function audience(target = false) {
    const s = session.value
    if (!s) return ''
    const count = target ? s.targetOnline : s.online
    return (count ?? '—') + ' ' + t('online')
  }
  function time(instant: number, zone = site.value?.event.zone) {
    return new Intl.DateTimeFormat(locale.value, {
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
  function impact() {
    return [t('all'), audience(), site.value?.event.zone].join(' · ')
  }
  async function update(patch: unknown) {
    site.value = await api.patch(patch, site.value!.revision)
    notify('saved')
  }
  watch(
    locale,
    (lang) => {
      document.documentElement.lang = lang
    },
    { immediate: true },
  )
  onMounted(() => {
    clock.start()
    void run(() => refresh())
    poll = window.setInterval(pollSession, 10000)
    tick = window.setInterval(() => {
      now.value = clock.now()
      if (live.value) clock.setTarget(live.value.targetMs)
    }, 500)
  })
  onUnmounted(() => {
    clearInterval(poll)
    clearInterval(tick)
    clearTimeout(notice)
    api.dispose()
    clock.dispose()
  })
  return {
    locale,
    t,
    session,
    site,
    api,
    clock,
    now,
    live,
    owner,
    busy,
    fault,
    success,
    dialog,
    confirm,
    notify,
    clear,
    run,
    refresh,
    loadWhenReady,
    audience,
    time,
    impact,
    update,
  }
}
