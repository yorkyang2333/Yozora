<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { install, remove, savedPacks, supported, type Info } from '../offline/pack'
import { t } from '../locales'
import type { Scene } from '@yozora/contracts'
const props = defineProps<{ scene: Scene; assets?: Record<string, string> }>()
const busy = ref(false),
  packs = ref<Info[]>([]),
  message = ref(''),
  sound = ref(true)
async function refresh() {
  packs.value = await savedPacks()
}
async function work(old?: Info) {
  if (busy.value) return
  busy.value = true
  message.value = ''
  try {
    if (old) await remove(old)
    else await install(props.scene, props.assets, sound.value)
    await refresh()
    message.value = t('saved')
  } catch {
    message.value = t('unsupported')
  } finally {
    busy.value = false
  }
}
onMounted(() => refresh().catch(() => (message.value = t('unsupported'))))
</script>
<template>
  <label>{{ t(scene) }} · {{ t('sound') }}<input v-model="sound" type="checkbox" /></label>
  <button class="main-btn" :disabled="!supported() || busy" @click="work()">
    {{ busy ? '…' : t('cache') }}
  </button>
  <span v-if="message || !supported()" role="status">{{ message || t('unsupported') }}</span>
  <div v-for="pack in packs" :key="pack.key" class="line">
    <span
      >{{ t(pack.scene) }} · {{ (pack.bytes / 1048576).toFixed(2) }} MiB<br /><small>{{
        pack.revision
      }}</small></span
    ><button :disabled="busy" @click="work(pack)">{{ t('remove') }}</button>
  </div>
</template>
