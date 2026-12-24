<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { Pause, Play } from 'lucide-vue-next'
import { VirtualClock } from '@yozora/clock'
import type { Settings } from '@yozora/contracts'
import { useAdmin } from './context'
import { formatDuration, publicSettings } from './api'

const props = defineProps<{ settings: Settings; draft?: boolean }>()
const emit = defineEmits<{ rehearsal: [boolean] }>()
const { locale, t, live } = useAdmin()
const iframe = ref<HTMLIFrameElement>()
const marks = [
  { ms: 0, label: 'warmup' },
  { ms: 60000, label: 'countdown' },
  { ms: 120000, label: 'midnight' },
  { ms: 150000, label: 'greeting' },
] as const
const rehearsal = ref(!!props.draft),
  playing = ref(false)
const virtual = new VirtualClock(0, -60000, false)
const elapsed = ref(60000)
const cursor = computed(() =>
  rehearsal.value ? elapsed.value : Math.max(0, Math.min(180000, 120000 + (live.value?.t ?? -120000))),
)
function send(message: unknown) {
  iframe.value?.contentWindow?.postMessage(message, location.origin)
}
function publish() {
  send({
    type: 'yozora.preview',
    t: rehearsal.value ? virtual.now() : null,
    playing: playing.value,
    settings: publicSettings(props.settings),
    locale: locale.value,
  })
}
function receive(event: MessageEvent) {
  if (
    event.origin === location.origin &&
    event.source === iframe.value?.contentWindow &&
    event.data?.type === 'yozora.ready'
  )
    publish()
}
function seek(ms: number, play = false) {
  if (!rehearsal.value) {
    rehearsal.value = true
    emit('rehearsal', true)
  }
  virtual.pause()
  elapsed.value = Math.max(0, Math.min(180000, ms))
  virtual.seek(elapsed.value - 120000)
  if (play) virtual.play()
  playing.value = play
  publish()
}
function toggle() {
  if (!rehearsal.value || elapsed.value >= 180000) seek(60000, true)
  else seek(virtual.now() + 120000, !playing.value)
}
function leave() {
  virtual.pause()
  playing.value = false
  rehearsal.value = false
  emit('rehearsal', false)
  publish()
}
function cue(input: unknown) {
  if (!rehearsal.value) send(input)
}
defineExpose({ cue, seek })
let timer: number | undefined
watch([() => props.settings, locale], publish)
onMounted(() => {
  window.addEventListener('message', receive)
  timer = window.setInterval(() => {
    if (!playing.value) return
    elapsed.value = virtual.now() + 120000
    if (elapsed.value >= 180000) {
      if (props.draft) seek(180000)
      else leave()
    }
  }, 80)
})
onUnmounted(() => {
  clearInterval(timer)
  window.removeEventListener('message', receive)
})
</script>
<template>
  <section class="ya-console">
    <div class="ya-frame">
      <iframe ref="iframe" :title="t('preview')" src="/?embed=1" tabindex="-1" inert @load="publish" />
      <span :class="{ 'ya-local': rehearsal }"><i />{{ t(rehearsal ? 'private' : 'preview') }}</span>
    </div>
    <div class="ya-timeline">
      <div class="ya-spread">
        <h2>{{ t('timeline') }}</h2>
        <button v-if="rehearsal && !draft" class="ya-leave" @click="leave">{{ t('leave') }}</button>
      </div>
      <div class="ya-transport">
        <button class="ya-play" :aria-label="t(playing ? 'pause' : 'play')" @click="toggle">
          <Pause v-if="playing" /><Play v-else />
        </button>
        <div class="ya-scrubber">
          <time>{{ formatDuration(cursor) }}<span>/</span>00:03:00</time>
          <input
            type="range"
            :aria-label="t('timeline')"
            min="0"
            max="180000"
            step="100"
            :value="cursor"
            :style="{ '--progress': cursor / 1800 + '%' }"
            @input="seek(($event.target as HTMLInputElement).valueAsNumber)"
          />
          <div class="ya-marks">
            <button
              v-for="mark in marks"
              :key="mark.ms"
              :style="{ left: mark.ms / 1800 + '%' }"
              :class="{ first: mark.ms === 0 }"
              @click="seek(mark.ms)"
            >
              <span>{{ t(mark.label) }}</span><time>{{ formatDuration(mark.ms) }}</time>
            </button>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
