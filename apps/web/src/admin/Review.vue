<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { RefreshCw } from 'lucide-vue-next'
import type { Post } from '@yozora/contracts'
import { useAdmin } from './context'
type Decision = 'approve' | 'reject' | 'remove' | 'mute'
interface Item extends Post {
  reports: string[]
}
const { loadWhenReady, api, busy, t, run, confirm, notify, time } = useAdmin()
const items = ref<Item[]>([])
const reasons = ref<Record<string, string>>({})
const decision = ref<Record<string, Decision>>({})
async function load() {
  items.value = (await api.get<{ items: Item[] }>('queue')).items
  for (const post of items.value) decision.value[post.id] ??= 'approve'
}
function submit(post: Item) {
  const action = decision.value[post.id]
  const reason = reasons.value[post.id]?.trim()
  if (!reason) return
  confirm({
    title: t(action),
    message: post.alias + ' · ' + post.body + '\n' + reason,
    yes: 'confirm',
    danger: action !== 'approve',
    async onApprove() {
      await api.post('posts/' + encodeURIComponent(post.id) + '/decision', { decision: action, reason })
      delete reasons.value[post.id]
      delete decision.value[post.id]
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
      <h2>{{ t('moderation') }} · {{ items.length }}</h2>
      <button :disabled="busy" @click="run(load)"><RefreshCw /> {{ t('refresh') }}</button>
    </div>
    <p v-if="!items.length && !busy">{{ t('queueEmpty') }}</p>
    <form v-for="item in items" :key="item.id" class="ya-item" @submit.prevent="submit(item)">
      <small>{{ t(item.kind) }} · {{ item.alias }} · {{ time(item.createdAt) }}</small>
      <strong>{{ item.body }}</strong>
      <p v-for="(report, i) in item.reports" :key="i">{{ t('reports') }} · {{ report }}</p>
      <div class="ya-row">
        <input
          v-model="reasons[item.id]"
          type="text"
          :placeholder="t('reason')"
          :aria-label="t('reason')"
          required
          maxlength="160"
        />
        <select v-model="decision[item.id]" :aria-label="t('moderation')">
          <option value="approve">{{ t('approve') }}</option>
          <option v-if="item.state === 'pending'" value="reject">{{ t('reject') }}</option>
          <option v-else value="remove">{{ t('remove') }}</option>
          <option value="mute">{{ t('mute') }}</option>
        </select>
        <button type="submit" :disabled="busy || !reasons[item.id]?.trim()">{{ t('confirm') }}</button>
      </div>
    </form>
  </section>
</template>
