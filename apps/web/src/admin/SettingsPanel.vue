<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { localChoices, snapshot, wallDateTime } from '@yozora/clock'
import type { EventConfig, Settings } from '@yozora/contracts'
import type { Role } from './api'
import { useAdmin } from './context'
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
const { loadWhenReady, site, api, t, run, busy, confirm, impact, notify, clock, live, update, clear } =
  useAdmin()
const draft = ref<Settings>(structuredClone(site.value!))
const event = draft.value.event
const initialTarget = live.value!.targetMs
const localTime = ref(wallDateTime(initialTarget, event.zone))
const choices = computed(() => {
  try {
    return localChoices(localTime.value, event.zone)
  } catch {
    return []
  }
})
const chosen = ref(choices.value.find((option) => option.targetMs === initialTarget)?.offset ?? '')
watch(choices, (values) => {
  chosen.value = values.length === 1 ? values[0].offset : ''
})
const nextEvent = computed<EventConfig | undefined>(() => {
  const { name, mode, zone, id, endText } = draft.value.event
  if (mode === 'annual') {
    try {
      const annual = { id, mode, zone }
      snapshot(clock.now(), annual)
      return annual
    } catch {
      return undefined
    }
  }
  const selected = choices.value.find((option) => option.offset === chosen.value)
  if (selected)
    return { id, mode, zone, name: name?.trim(), targetMs: selected.targetMs, endText: endText?.trim() }
  return undefined
})
const nextUTC = computed(() => {
  if (!nextEvent.value) return ''
  const next = snapshot(clock.now(), nextEvent.value)
  return new Date(next.targetMs).toISOString()
})
const zones = [
  ...new Set([
    'UTC',
    'Asia/Shanghai',
    'Asia/Tokyo',
    event.zone,
    ...(Intl.supportedValuesOf?.('timeZone') ?? []),
  ]),
]
const keywords = ref((draft.value.keywords ?? []).join('\n'))
const users = ref<User[]>([])
const username = ref(''),
  password = ref(''),
  role = ref<Role>('moderator')
const backup = ref<HTMLInputElement>()
const inspection = ref<Inspection>()
function submit() {
  if (!nextEvent.value) return
  const { features, defaults, moderation } = draft.value
  const patch = {
    event: { name: '', targetMs: 0, endText: '', ...nextEvent.value },
    features,
    defaults,
    moderation,
    keywords: keywords.value
      .split('\n')
      .map((k) => k.trim())
      .filter(Boolean),
  }
  confirm({
    title: t('save'),
    message: impact() + '\n' + nextUTC.value + ' · ' + event.zone,
    yes: 'confirm',
    onApprove: () => update(patch),
  })
}
async function loadUsers() {
  users.value = (await api.get<{ items: User[] }>('users')).items
}
function createUser() {
  confirm({
    title: t('createUser'),
    message: username.value + ' · ' + t(role.value),
    yes: 'confirm',
    async onApprove() {
      await api.post('users', { role: role.value, username: username.value, password: password.value })
      password.value = ''
      username.value = ''
      await loadUsers()
      notify('saved')
    },
  })
}
async function saveBackup() {
  const archive = await api.post<Blob>('backups')
  const link = document.createElement('a')
  const url = URL.createObjectURL(archive)
  link.href = url
  link.download = 'yozora-' + new Date(clock.now()).toISOString().replace(/[:.]/g, '-') + '.zip'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
async function inspect() {
  const file = backup.value?.files?.[0]
  if (!file) return
  const data = new FormData()
  data.set('file', file)
  data.set('dryRun', 'true')
  const report = await api.post<Inspection>('restore', data)
  if (file === backup.value?.files?.[0]) inspection.value = report
}
function restore() {
  const report = inspection.value
  if (!report) return
  confirm({
    title: t('restore'),
    message: [
      t('backupHelp'),
      t('revision') + ' ' + site.value!.revision + ' → ' + report.revision,
      t('posts') + ' ' + report.posts,
      t('assets') + ' ' + report.assets,
      t('users') + ' ' + report.admins,
    ].join('\n'),
    yes: 'restore',
    danger: true,
    async onApprove() {
      await api.post('restore', { confirmToken: report.confirmToken })
      clear()
    },
  })
}
onMounted(() => loadWhenReady(loadUsers))
</script>
<template>
  <div class="ya-grid">
    <form class="ya-card" @submit.prevent="submit">
      <h2>{{ t('target') }}</h2>
      <label
        >{{ t('mode') }}
        <select v-model="draft.event.mode">
          <option value="annual">{{ t('annual') }}</option>
          <option value="fixed">{{ t('fixed') }}</option>
        </select>
      </label>
      <label
        >{{ t('zone') }}
        <input v-model.trim="draft.event.zone" list="ya-zones" required />
        <datalist id="ya-zones"><option v-for="zone in zones" :key="zone" :value="zone" /></datalist>
      </label>
      <template v-if="draft.event.mode === 'fixed'">
        <label>{{ t('name') }}<input v-model.trim="draft.event.name" required maxlength="80" /></label>
        <label
          >{{ t('target')
          }}<input v-model="localTime" type="datetime-local" min="1970-01-01T00:00" step="1" required
        /></label>
        <label v-if="choices.length > 1"
          >{{ t('offset') }}
          <select v-model="chosen" required>
            <option disabled value="">{{ t('offset') }}</option>
            <option v-for="choice in choices" :key="choice.offset" :value="choice.offset">
              UTC{{ choice.offset }}
            </option>
          </select>
        </label>
        <label>{{ t('endText') }}<input v-model="draft.event.endText" maxlength="160" /></label>
      </template>
      <p v-if="nextUTC">UTC · {{ nextUTC }}</p>
      <p v-else role="alert">
        {{ t(draft.event.mode === 'fixed' && !choices.length ? 'gap' : 'invalidTime') }}
      </p>
      <h2>{{ t('defaults') }}</h2>
      <div class="ya-row">
        <label
          >{{ t('scene')
          }}<select v-model="draft.defaults.scene">
            <option value="winter">{{ t('winter') }}</option>
            <option value="coast">{{ t('coast') }}</option>
          </select></label
        >
        <label
          >{{ t('weather')
          }}<select v-model="draft.defaults.weather">
            <option value="snow">{{ t('snow') }}</option>
            <option value="rain">{{ t('rain') }}</option>
            <option value="clear">{{ t('clear') }}</option>
          </select></label
        >
      </div>
      <label class="ya-check"
        ><input v-model="draft.defaults.character" type="checkbox" />{{ t('character') }}</label
      >
      <label class="ya-check"><input v-model="draft.defaults.sound" type="checkbox" />{{ t('sound') }}</label>
      <label class="ya-check"
        ><input v-model="draft.features.interaction" type="checkbox" />{{ t('interaction') }}</label
      >
      <label class="ya-check"
        ><input v-model="draft.features.wishes" type="checkbox" />{{ t('wishes') }}</label
      >
      <label class="ya-check"
        ><input v-model="draft.features.fireworks" type="checkbox" />{{ t('fireworks') }}</label
      >
      <label
        >{{ t('policy')
        }}<select v-model="draft.moderation">
          <option value="manual">{{ t('manual') }}</option>
          <option value="keyword">{{ t('keyword') }}</option>
        </select></label
      >
      <label v-if="draft.moderation === 'keyword'"
        >{{ t('keywords') }}<textarea v-model="keywords" rows="4" />
      </label>
      <button type="submit" class="ya-primary" :disabled="busy || !nextEvent">{{ t('save') }}</button>
    </form>
    <div class="ya-stack">
      <section class="ya-card">
        <h2>{{ t('backup') }}</h2>
        <p>{{ t('backupHelp') }}</p>
        <button :disabled="busy" @click="run(saveBackup)">{{ t('createBackup') }}</button>
        <form @submit.prevent="run(inspect)">
          <input
            ref="backup"
            type="file"
            :aria-label="t('backup')"
            accept=".zip"
            required
            @change="inspection = undefined"
          />
          <button type="submit" :disabled="busy">{{ t('dryRun') }}</button>
        </form>
        <template v-if="inspection">
          <p>
            {{ t('revision') }} {{ inspection.revision }} · {{ t('posts') }} {{ inspection.posts }} ·
            {{ t('assets') }} {{ inspection.assets }} · {{ t('users') }} {{ inspection.admins }}
          </p>
          <button class="ya-danger" :disabled="busy" @click="restore">{{ t('restore') }}</button>
        </template>
      </section>
      <form class="ya-card" @submit.prevent="createUser">
        <h2>{{ t('users') }}</h2>
        <p v-for="user in users" :key="user.username">{{ user.username }} · {{ t(user.role) }}</p>
        <label
          >{{ t('username') }}<input v-model.trim="username" autocomplete="off" required maxlength="32"
        /></label>
        <label
          >{{ t('password')
          }}<input
            v-model="password"
            type="password"
            autocomplete="new-password"
            required
            minlength="10"
            maxlength="128"
            :placeholder="t('passwordHelp')"
        /></label>
        <label
          >{{ t('role')
          }}<select v-model="role">
            <option value="moderator">{{ t('moderator') }}</option>
            <option value="director">{{ t('director') }}</option>
          </select></label
        >
        <button type="submit" :disabled="busy">{{ t('createUser') }}</button>
      </form>
    </div>
  </div>
</template>
