<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { RefreshCw } from 'lucide-vue-next'
import type { Settings } from '@yozora/contracts'
import { useAdmin } from './context'
const kinds = ['winter', 'winter-mobile', 'coast', 'coast-mobile', 'girl', 'girl-coast', 'music'] as const
type Kind = (typeof kinds)[number]
interface Asset {
  id: string
  kind: Kind
  digest: string
  url: string
  state: 'staged' | 'active' | 'archived'
  size: number
}
const { loadWhenReady, site, api, busy, owner, t, run, confirm, notify, impact } = useAdmin()
const items = ref<Asset[]>([])
const choice = ref<Kind>('winter')
const upload = ref<HTMLInputElement>()
async function load() {
  items.value = (await api.get<{ items: Asset[] }>('assets')).items
}
function stage() {
  const file = upload.value?.files?.[0]
  if (!file) return
  const data = new FormData()
  data.set('file', file)
  data.set('kind', choice.value)
  void run(async () => {
    await api.post('assets', data)
    if (upload.value) upload.value.value = ''
    await load()
    notify('saved')
  })
}
function publish(item: Asset) {
  const active = item.state === 'active'
  const label = active ? 'original' : item.state === 'archived' ? 'revert' : 'publish'
  confirm({
    title: t(label) + ' · ' + t(item.kind),
    message: impact(),
    yes: 'confirm',
    async onApprove() {
      site.value = await api.post<Settings>('releases', active ? { kind: item.kind } : { id: item.id })
      await load()
      notify('saved')
    },
  })
}
onMounted(() => loadWhenReady(load))
</script>
<template>
  <section class="ya-card">
    <div class="ya-spread">
      <h2>{{ t('assets') }} · {{ items.length }}</h2>
      <button :disabled="busy" @click="run(load)"><RefreshCw />{{ t('refresh') }}</button>
    </div>
    <p>{{ t('assetHelp') }}</p>
    <form class="ya-row" @submit.prevent="stage">
      <select v-model="choice" :aria-label="t('assets')">
        <option v-for="kind in kinds" :key="kind" :value="kind">{{ t(kind) }}</option>
      </select>
      <input
        :key="choice"
        ref="upload"
        type="file"
        required
        :aria-label="t('assets')"
        :accept="choice === 'music' ? 'audio/mpeg' : 'image/png,image/webp,image/jpeg'"
      />
      <button class="ya-primary" type="submit" :disabled="busy">{{ t('upload') }}</button>
    </form>
    <div v-for="item in items" :key="item.id" class="ya-item">
      <div class="ya-spread">
        <template v-if="item.url">
          <audio v-if="item.kind === 'music'" :src="item.url" controls preload="none" />
          <a v-else :href="item.url" target="_blank" rel="noopener"
            ><img class="ya-thumb" :src="item.url" :alt="t(item.kind)" loading="lazy"
          /></a>
        </template>
        <div>
          <strong>{{ t(item.kind) }} · {{ t(item.state) }}</strong>
          <p>
            {{ (item.size / 1048576).toFixed(2) }} MiB · <code>{{ item.digest.slice(0, 16) }}</code>
          </p>
        </div>
        <button v-if="owner" :disabled="busy" @click="publish(item)">
          {{ t(item.state === 'active' ? 'original' : item.state === 'archived' ? 'revert' : 'publish') }}
        </button>
      </div>
    </div>
  </section>
</template>
