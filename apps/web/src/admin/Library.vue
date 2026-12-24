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
const chosen = ref<Partial<Record<Kind, Asset>>>({})
const versions = ref<number[]>([])
const revision = ref(1)
const rollback = ref<number>()
function choose(item: Asset) {
  if (chosen.value[item.kind]?.id === item.id) delete chosen.value[item.kind]
  else chosen.value[item.kind] = item
}
function releaseGroup(revert = false) {
  const batch = Object.values(chosen.value).map((asset) => ({
    kind: asset.kind,
    id: asset.id,
    sha256: asset.digest,
  }))
  const current = revision.value
  const back = rollback.value
  if (revert ? !back : !batch.length) return
  confirm({
    title: revert ? t('revert') + ' · v' + back : t('publishBatch') + ' · ' + batch.length,
    message:
      (revert
        ? 'v' + current + ' → v' + back
        : batch.map((a) => t(a.kind) + ' · ' + a.sha256.slice(0, 8)).join(' / ')) +
      ' · ' +
      impact(),
    yes: 'confirm',
    async onApprove() {
      site.value = await api.post<Settings>(
        'releases',
        revert ? { rollbackTo: back } : { manifest: { items: batch, baseAssetRev: current } },
      )
      await load()
      notify('saved')
    },
  })
}
const items = ref<Asset[]>([])
const choice = ref<Kind>('winter')
const upload = ref<HTMLInputElement>()
async function load() {
  const data = await api.get<{ items: Asset[]; history?: number[]; assetRev?: number }>('assets')
  items.value = data.items
  versions.value = data.history ?? []
  revision.value = data.assetRev ?? 1
  rollback.value = undefined
  chosen.value = {}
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
    <div v-if="owner && (items.length || versions.length)" class="ya-row">
      <strong>v{{ revision }}</strong>
      <button :disabled="busy || !Object.keys(chosen).length" @click="releaseGroup()">
        {{ t('publishBatch') }} · {{ Object.keys(chosen).length }}
      </button>
      <select v-if="versions.length" v-model="rollback" :aria-label="t('revert')">
        <option :value="undefined">{{ t('history') }}</option>
        <option v-for="number in versions" :key="number" :value="number">v{{ number }}</option>
      </select>
      <button v-if="versions.length" :disabled="busy || !rollback" @click="releaseGroup(true)">
        {{ t('revert') }}
      </button>
    </div>
    <div v-for="item in items" :key="item.id" class="ya-item">
      <div class="ya-spread">
        <input
          v-if="owner"
          type="checkbox"
          :aria-label="t('publishBatch') + ' · ' + t(item.kind)"
          :checked="chosen[item.kind]?.id === item.id"
          @change="choose(item)"
        />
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
