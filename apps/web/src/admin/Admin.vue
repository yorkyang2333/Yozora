<script setup lang="ts">
import { computed, ref, watch } from 'vue'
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
} from 'lucide-vue-next'
import { consumeSetupToken, type Session } from './api'
import { provideAdmin } from './context'
import { languages } from './locale'
import Director from './Director.vue'
import SettingsPanel from './SettingsPanel.vue'
import Library from './Library.vue'
import Review from './Review.vue'
import ShowEditor from './ShowEditor.vue'
import './admin.css'

const setupToken = ref(consumeSetupToken())
const {
  locale,
  t,
  session,
  site,
  live,
  clock,
  busy,
  api,
  fault,
  success,
  run,
  refresh,
  clear,
  audience,
  time,
  dialog,
} = provideAdmin()
const username = ref('admin'),
  password = ref('')
const account = ref(false)
const confirmDialog = ref<HTMLDialogElement>()
const nav = [
  { id: 'overview', icon: House },
  { id: 'director', icon: Clapperboard },
  { id: 'show', icon: Layers },
  { id: 'moderation', icon: ShieldCheck },
  { id: 'assets', icon: Image },
  { id: 'settings', icon: Settings },
] as const
type Page = (typeof nav)[number]['id']
const page = ref<Page>('director')
const tabs = computed(() =>
  nav.filter((tab) => {
    if (session.value?.role === 'owner') return true
    if (tab.id === 'overview') return true
    if (session.value?.role === 'moderator') return tab.id === 'moderation'
    return tab.id !== 'settings' && tab.id !== 'moderation'
  }),
)
watch(
  () => session.value?.role,
  (role) => {
    page.value = role === 'moderator' ? 'moderation' : 'director'
    account.value = false
    if (role) setupToken.value = ''
  },
)
watch(
  dialog,
  (v) => {
    if (v) confirmDialog.value?.showModal()
    else confirmDialog.value?.close()
  },
  { flush: 'post' },
)
function approve() {
  const action = dialog.value?.onApprove
  dialog.value = undefined
  if (action) void run(action)
}
function auth() {
  void run(async () => {
    const setup = !session.value?.initialized
    const result = await api.post<Session>(setup ? 'setup' : 'login', {
      username: username.value,
      password: password.value,
      ...(setup ? { token: setupToken.value } : {}),
    })
    setupToken.value = ''
    password.value = ''
    await refresh(result)
  })
}
function logout() {
  void run(async () => {
    await api.post('logout')
    clear()
  })
}
function clearNotice() {
  fault.value = undefined
  success.value = undefined
}
function change(tab: Page) {
  account.value = false
  page.value = tab
  fault.value = undefined
  success.value = undefined
}
</script>
<template>
  <div class="yo-admin" :lang="locale" @keydown.esc="account = false">
    <div v-if="!session?.role || !site" class="ya-entry">
      <form class="ya-card ya-auth" @submit.prevent="auth">
        <div class="ya-spread">
          <strong class="ya-logo">✧ Yozora</strong
          ><select v-model="locale" aria-label="Language">
            <option v-for="(name, key) in languages" :key="key" :value="key">{{ name }}</option>
          </select>
        </div>
        <template v-if="session && !session.role">
          <h1>{{ session.initialized ? t('admin') : t('setup') }}</h1>
          <template v-if="!session.initialized">
            <p>{{ t('setupHelp') }}</p>
            <label
              >{{ t('token')
              }}<input v-model.trim="setupToken" type="password" autocomplete="off" required name="token"
            /></label>
          </template>
          <label
            >{{ t('username')
            }}<input v-model.trim="username" name="username" autocomplete="username" required maxlength="32"
          /></label>
          <label
            >{{ t('password')
            }}<input
              v-model="password"
              type="password"
              name="password"
              :autocomplete="session.initialized ? 'current-password' : 'new-password'"
              required
              minlength="10"
              maxlength="128"
              :placeholder="t('passwordHelp')"
          /></label>
          <button type="submit" class="ya-primary" :disabled="busy">
            {{ t(session.initialized ? 'login' : 'setup') }}
          </button>
        </template>
        <button v-else-if="fault" type="button" @click="run(() => refresh())">{{ t('retry') }}</button>
        <p v-else>{{ t('loading') }}</p>
        <a href="/">{{ t('open') }} ↗</a>
      </form>
    </div>
    <template v-else>
      <aside class="ya-side">
        <a href="/" class="ya-logo">
          <svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
            <path d="M18 2L21.2 14.7 34 18 21.2 21.3 18 34 14.8 21.3 2 18 14.8 14.7Z" />
          </svg>
          Yozora
        </a>
        <nav>
          <button
            v-for="tab in tabs"
            :key="tab.id"
            :aria-current="page === tab.id ? 'page' : undefined"
            @click="change(tab.id)"
          >
            <component :is="tab.icon" /><span>{{ t(tab.id) }}</span>
          </button>
        </nav>
        <div class="ya-profile">
          <button class="ya-account" :aria-expanded="account" @click="account = !account">
            <span class="ya-avatar" aria-hidden="true"></span><span>{{ session.username }}</span
            ><ChevronDown />
          </button>
          <div v-if="account" class="ya-popover">
            <select v-model="locale" aria-label="Language">
              <option v-for="(name, key) in languages" :key="key" :value="key">{{ name }}</option>
            </select>
            <button :disabled="busy" @click="logout"><LogOut /> {{ t('logout') }}</button>
          </div>
        </div>
      </aside>
      <div class="ya-main">
        <header class="ya-head">
          <h1>{{ t(page) }}</h1>
          <div v-if="typeof session.online === 'number'" class="ya-live"><i />{{ t('live') }}</div>
          <span v-else class="ya-dim">{{ t('device') }}</span>
          <span class="ya-number"><i v-if="typeof session.online === 'number'" />{{ audience() }}</span>
          <a href="/" target="_blank" rel="noopener">{{ t('open') }} <ArrowUpRight /></a>
        </header>
        <main>
          <Director v-if="page === 'director'" />
          <Review v-else-if="page === 'moderation'" />
          <Library v-else-if="page === 'assets'" />
          <SettingsPanel v-else-if="page === 'settings'" :key="site.revision" />
          <ShowEditor v-else-if="page === 'show'" :key="site.revision" />
          <div v-else-if="live" class="ya-grid">
            <section class="ya-card">
              <h2>{{ t('target') }}</h2>
              <strong>{{ site.event.name || t(site.event.mode) }}</strong>
              <p>{{ time(live.targetMs) }} · {{ site.event.zone }}</p>
              <p>{{ live.eventKey }}</p>
              <button @click="run(() => refresh())">{{ t('refresh') }}</button>
            </section>
            <section class="ya-card">
              <h2>{{ t('source') }} · {{ t(clock.diagnostics().source) }}</h2>
              <p>{{ time(live.now) }} · {{ live.zone }}</p>
              <p v-if="clock.diagnostics().lastSync">RTT {{ clock.diagnostics().rtt.toFixed(1) }} ms</p>
              <p>{{ t('revision') }} {{ site.revision }}</p>
              <p>{{ t('role') }} · {{ t(session.role) }}</p>
            </section>
          </div>
        </main>
      </div>
    </template>
    <div v-if="fault || success" class="ya-notice" :class="{ error: fault }" role="status">
      {{ fault ? t(fault) : success ? t(success) : '' }}
      <button :aria-label="t('close')" @click="clearNotice">
        <X />
      </button>
    </div>
    <dialog ref="confirmDialog" class="ya-modal" @cancel="dialog = undefined">
      <template v-if="dialog">
        <h2>{{ dialog.title }}</h2>
        <p>{{ dialog.message }}</p>
        <div class="ya-row">
          <button autofocus @click="dialog = undefined">{{ t('cancel') }}</button>
          <button :class="dialog.danger ? 'ya-danger' : 'ya-primary'" @click="approve">
            {{ t(dialog.yes) }}
          </button>
        </div>
      </template>
    </dialog>
  </div>
</template>
