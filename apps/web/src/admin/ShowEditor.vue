<script setup lang="ts">
import { ref } from 'vue'
import { validScript } from '@yozora/show'
import type { Settings, Script } from '@yozora/contracts'
import { useAdmin } from './context'
import Preview from './Preview.vue'
const { site, t, busy, confirm, impact, update, fault } = useAdmin()
const initial = site.value!.script
const text = ref(initial ? JSON.stringify(initial, null, 2) : '')
const draft = ref<Settings>()
const example: Script = {
  id: 'new-year',
  version: 1,
  durationMs: 180000,
  cues: [
    { id: 'meteor', atMs: 65000, durationMs: 0, track: 'fx', action: 'meteor', args: {} },
    { id: 'light', atMs: 120000, durationMs: 500, track: 'light', action: 'flash', args: { value: 0.6 } },
  ],
}
function submit(save: boolean) {
  let script: Script | undefined
  if (text.value.trim()) {
    try {
      script = JSON.parse(text.value)
    } catch {
      script = undefined
    }
    if (!validScript(script)) {
      fault.value = 'scriptError'
      return
    }
  }
  fault.value = undefined
  if (save)
    confirm({
      title: t('save'),
      message: impact(),
      yes: 'confirm',
      onApprove: () => update({ script: script ?? null }),
    })
  else draft.value = { ...site.value!, script }
}
</script>
<template>
  <div class="ya-grid">
    <section class="ya-card">
      <h2>{{ t('script') }}</h2>
      <p>{{ t('scriptHelp') }}</p>
      <div class="ya-row">
        <button @click="text = JSON.stringify(example, null, 2)">{{ t('example') }}</button>
        <button @click="text = ''">{{ t('clearText') }}</button>
      </div>
      <textarea
        v-model="text"
        class="ya-editor"
        :aria-label="t('script')"
        spellcheck="false"
        rows="16"
        maxlength="125000"
      ></textarea>
      <div class="ya-row">
        <button @click="submit(false)">{{ t('draft') }}</button>
        <button :disabled="busy" class="ya-primary" @click="submit(true)">{{ t('save') }}</button>
      </div>
    </section>
    <Preview :settings="draft ?? site!" draft />
  </div>
</template>
