<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Camera, ChevronDown, Pin, X } from 'lucide-vue-next'
import type { Post, Scene, Weather } from '@yozora/contracts'
import { useAdmin } from './context'
import Preview from './Preview.vue'

type CueType = 'scene' | 'weather' | 'meteor' | 'firework' | 'pin' | 'camera'
const { site, t, clock, now, api, owner, impact, audience, notify, confirm, time, run, busy, live, update } =
  useAdmin()
const preview = ref<InstanceType<typeof Preview>>()
const rehearsing = ref(false)
const binding = ref<{ scene?: Scene; weather?: Weather }>({})
const camera = ref(false)
const posts = ref<Post[]>([])
const picker = ref<HTMLDialogElement>()
const current = computed(() => ({ ...site.value!.defaults, ...binding.value }))
const settings = computed(() => ({ ...site.value!, defaults: current.value }))
const temporary = ref<{
  scene?: { value: Scene; until: number }
  weather?: { value: Weather; until: number }
}>({})
const scene = computed(() =>
  temporary.value.scene && temporary.value.scene.until > now.value
    ? temporary.value.scene.value
    : site.value!.defaults.scene,
)
const weather = computed(() =>
  temporary.value.weather && temporary.value.weather.until > now.value
    ? temporary.value.weather.value
    : site.value!.defaults.weather,
)
const interaction = computed(() => site.value!.features.interaction)
const operations = ['firework', 'meteor', 'pin', 'camera'] as const
watch(rehearsing, () => {
  binding.value = {}
})
function broadcast(type: CueType, payload: Record<string, unknown>, label: string) {
  if (rehearsing.value || busy.value || !live.value) return
  const zone = live.value.zone
  const eventKey = live.value.eventKey
  const executeAtMs = Math.ceil(clock.now() + 5000)
  const expiresAtMs = executeAtMs + (type === 'firework' || type === 'meteor' ? 3000 : 60000)
  const info = [t('time') + ' · ' + time(executeAtMs, zone) + ' · ' + zone, audience(true)]
  if (expiresAtMs - executeAtMs === 60000) info.push(t('temporary'))
  confirm({
    title: label,
    message: info.join('\n'),
    yes: 'launch',
    async onApprove() {
      if (rehearsing.value) return
      if (clock.now() + 100 > executeAtMs) {
        broadcastLater()
        return
      }
      await api.post('cues', { type, payload, eventKey, zone, executeAtMs, expiresAtMs })
      const previewPayload =
        type === 'pin'
          ? posts.value.find((post) => post.id === payload.id)
          : type === 'firework'
            ? { x: 0.5, y: 0.24, shape: 'willow', power: 1, color: 'gold', seed: executeAtMs % 2147483647 }
            : payload
      preview.value?.cue({
        type: 'yozora.cue',
        cue: { type, payload: JSON.parse(JSON.stringify(previewPayload)) },
        executeAtMs,
        expiresAtMs,
      })
      if (type === 'camera') camera.value = !camera.value
      if (type === 'scene') temporary.value.scene = { value: payload.scene as Scene, until: expiresAtMs }
      if (type === 'weather')
        temporary.value.weather = { value: payload.weather as Weather, until: expiresAtMs }
      notify('scheduled')
    },
  })
  function broadcastLater() {
    // Require a fresh confirmation if the displayed execution slot has already passed.
    window.setTimeout(() => broadcast(type, payload, label), 0)
  }
}
function choose(field: 'scene' | 'weather', event: Event) {
  const element = event.target as HTMLSelectElement
  const value = element.value as Scene | Weather
  if (rehearsing.value) {
    binding.value = { ...binding.value, [field]: value }
    return
  }
  element.value = field === 'scene' ? scene.value : weather.value
  broadcast(field, { [field]: value }, t(field) + ' · ' + t(value))
}
function operate(type: (typeof operations)[number]) {
  if (type === 'pin') {
    void run(async () => {
      posts.value = (await api.get<{ items: Post[] }>('posts?kind=blessing&limit=50')).items
      picker.value?.showModal()
    })
  } else {
    broadcast(type, type === 'camera' ? { value: camera.value ? 0 : 1 } : {}, t(type))
  }
}
function pin(post: Post) {
  picker.value?.close()
  broadcast('pin', { id: post.id }, t('pin') + ' · ' + post.body)
}
function toggle() {
  const value = !interaction.value
  confirm({
    title: t(value ? 'enable' : 'disable') + ' · ' + t('interaction'),
    message: impact(),
    yes: 'confirm',
    onApprove: () => update({ features: { ...site.value!.features, interaction: value } }),
  })
}
</script>
<template>
  <div class="ya-director">
    <Preview ref="preview" :settings="settings" @rehearsal="rehearsing = $event" />
    <section class="ya-controls ya-card">
      <h2>{{ t(rehearsing ? 'private' : 'controls') }}</h2>
      <div class="ya-selects">
        <label
          >{{ t('scene') }}
          <span>
            <select
              :value="rehearsing ? current.scene : scene"
              :disabled="busy"
              @change="choose('scene', $event)"
            >
              <option value="winter">{{ t('winter') }}</option>
              <option value="coast">{{ t('coast') }}</option></select
            ><ChevronDown />
          </span>
        </label>
        <label
          >{{ t('weather') }}
          <span>
            <select
              :value="rehearsing ? current.weather : weather"
              :disabled="busy"
              @change="choose('weather', $event)"
            >
              <option value="snow">{{ t('snow') }}</option>
              <option value="clear">{{ t('clear') }}</option>
              <option value="rain">{{ t('rain') }}</option></select
            ><ChevronDown />
          </span>
        </label>
      </div>
      <div class="ya-pad">
        <button v-for="type in operations" :key="type" :disabled="busy || rehearsing" @click="operate(type)">
          <svg
            v-if="type === 'firework'"
            viewBox="0 0 44 38"
            fill="none"
            stroke="currentColor"
            stroke-width="1.55"
            stroke-linecap="round"
          >
            <path
              d="M22 29c0-11 5-18 13-17M23 25c3-6 10-8 16-4M21 27C19 15 10 11 4 13M19 26C13 20 8 20 4 21M22 22Q20 11 12 6M23 18Q26 8 31 7M22 13V5M25 30l4-5M17 30l-3-4M10 26l-2 1M35 26l2 2M5 7l2 1M38 8l-1 1M27 3l-.5 1M10 16l1 .5M30 33l1 1M2 18h1M22 34v1M13 33l1-1"
            />
          </svg>
          <svg
            v-else-if="type === 'meteor'"
            viewBox="0 0 44 38"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
          >
            <path d="M12 21Q21 11 41 6M17 27Q23 20 38 16" />
            <path
              d="M9 23l2 5 5 .5-4 3 1.3 5-4.3-3-4.5 3L6 31.5l-4-3L7 28Z"
              stroke="none"
              fill="currentColor"
            />
          </svg>
          <Pin v-else-if="type === 'pin'" />
          <Camera v-else />
          {{ t(type) }}
        </button>
      </div>
      <div class="ya-switch">
        {{ t('interaction') }}
        <button
          role="switch"
          :aria-label="t('interaction')"
          :disabled="!owner || busy || rehearsing"
          :aria-checked="interaction"
          @click="toggle"
        >
          <span />
        </button>
      </div>
      <a href="/?rehearse=1" class="ya-primary" target="_blank" rel="noopener">{{ t('previewFull') }}</a>
    </section>
    <dialog ref="picker" class="ya-modal">
      <div class="ya-spread">
        <h2>{{ t('pin') }}</h2>
        <button :aria-label="t('close')" @click="picker?.close()"><X /></button>
      </div>
      <p v-if="!posts.length">{{ t('noPosts') }}</p>
      <button v-for="post in posts" :key="post.id" class="ya-post" @click="pin(post)">
        {{ post.alias }} · {{ post.body }}
      </button>
    </dialog>
  </div>
</template>
