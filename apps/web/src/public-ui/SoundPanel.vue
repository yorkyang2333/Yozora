<script setup lang="ts">
import { ref } from 'vue'
import type { createAudio } from '@yozora/audio'
import { preferences as p } from './preferences'
import { t } from '../locales'
const props = defineProps<{ audio: ReturnType<typeof createAudio>; enabled: boolean }>()
const emit = defineEmits<{ local: [boolean]; toggle: []; notify: [string] }>()
const climax = ref(0),
  file = ref<File>()
async function submit() {
  emit('local', true)
  if (!props.enabled) emit('toggle')
  if (!file.value || !(await props.audio.music(file.value, { climaxMs: climax.value * 1000, fadeMs: 1500 })))
    emit('notify', t('unsupported'))
  else emit('notify', t('saved'))
}
function clearMusic(){ void props.audio.music(null);file.value=undefined;emit("local",false) }
</script>
<template>
  <label>{{ t('sound') }}<input type="checkbox" :checked="enabled" @change="$emit('toggle')" /></label>
  <label v-for="(_, track) in p.gains" :key="track"
    >{{ t(track) }}<input v-model.number="p.gains[track]" type="range" min="0" max="1" step=".01"
  /></label>
  <hr />
  <label
    >{{ t('localMusic')
    }}<input type="file" accept="audio/*" @change="file = ($event.target as HTMLInputElement).files?.[0]"
  /></label>
  <label>{{ t('climax') }}<input v-model.number="climax" type="number" min="0" step=".1" /></label>
  <div class="grid2">
    <button
      @click="clearMusic"
    >
      {{ t('remove') }}
    </button>
    <button :disabled="!file" class="main-btn" @click="submit">{{ t('save') }}</button>
  </div>
</template>
