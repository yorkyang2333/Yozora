<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { read, save, t, lang } from '../locales'
import { uid, type Connection, type Kind } from './live'
import { preferences as p } from './preferences'
import type { Post } from '@yozora/contracts'
const props = defineProps<{ bus: Connection; kind: Kind; blocked: boolean }>()
const emit = defineEmits<{ posted: [Post]; history: [] }>()
const draftKey = 'draft.' + props.kind
const draft = ref(read(draftKey, ''))
const error = ref(''),
  sending = ref(false)
const limit = props.kind === 'wish' ? 160 : 80
const count = computed(() =>
  typeof Intl.Segmenter === 'function'
    ? [...new Intl.Segmenter(lang.value).segment(draft.value.trim())].length
    : [...draft.value.trim()].length,
)
const offline = computed(() => !props.bus.connected.value)
watch(draft, (v) => save(draftKey, v), { flush: 'sync' })
let id = '',
  last = ''
async function send() {
  if (sending.value || props.blocked || offline.value || !count.value || count.value > limit) return
  sending.value = true
  try {
    const input = {
      kind: props.kind,
      alias: p.alias.trim() || undefined,
      anonymous: p.anonymous,
      trajectory: p.trajectory,
      body: draft.value.trim(),
    }
    if (JSON.stringify(input) !== last) {
      last = JSON.stringify(input)
      id = uid()
    }
    const post = await props.bus.publish(input, id)
    draft.value = ''
    emit('posted', post)
  } catch (e) {
    const status = (e as { status: number }).status
    error.value = t(status === 429 ? 'busy' : 'retry')
    if (status && status < 500) last = ''
  } finally {
    sending.value = false
  }
}
</script>
<template>
  <label
    >{{ t('alias')
    }}<input v-model="p.alias" :disabled="p.anonymous" :placeholder="bus.alias.value" maxlength="40"
  /></label>
  <label>{{ t('anonymous') }}<input v-model="p.anonymous" type="checkbox" /></label>
  <textarea v-model="draft" :aria-label="t(kind)" rows="4" autofocus @keydown.ctrl.enter="send"></textarea>
  <div class="line">
    <label v-if="kind === 'blessing'"
      >{{ t('trajectory')
      }}<select v-model="p.trajectory">
        <option value="left">{{ t('left') }}</option>
        <option value="right">{{ t('right') }}</option>
      </select></label
    >
    <small :class="{ notice: count > limit }">{{ count }} / {{ limit }}</small>
  </div>
  <p v-if="offline || blocked || error" class="notice" role="alert">
    {{ offline ? t('offline') : blocked ? t('paused') : error }}
  </p>
  <button class="main-btn" :disabled="sending || blocked || offline || !count || count > limit" @click="send">
    {{ t(kind) }}
  </button>
  <button v-if="kind === 'blessing'" @click="$emit('history')">{{ t('history') }}</button>
</template>
