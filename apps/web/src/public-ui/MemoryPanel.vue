<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { Trash2 } from 'lucide-vue-next'
import { memories, prompts, type Memories } from '../offline/memories'
import { preferences as p } from './preferences'
import { t } from '../locales'
const props = defineProps<{ year: number }>()
const emit = defineEmits<{ saved: [Memories] }>()
const data = ref<Memories>({}),
  message = ref(''),
  disabled = ref(true)
async function update(input?: Memories, clearAll = false) {
  disabled.value = true
  message.value = ''
  try {
    const saved = await memories(props.year, input, clearAll)
    data.value = saved
    disabled.value = false
    if (input) {
      message.value = t('saved')
      emit('saved', saved)
    }
  } catch {
    message.value = t('unsupported')
  }
}
function erase(name: keyof Memories) {
  data.value[name] = ''
  void update(data.value)
}
onMounted(() => update())
</script>
<template>
  <p class="subtle">{{ t('private') }}</p>
  <div v-for="name in prompts" :key="name">
    <label :for="name"
      >{{ t(name)
      }}<button
        type="button"
        :disabled="disabled"
        :aria-label="t('remove') + ' ' + t(name)"
        @click.prevent="erase(name)"
      >
        <Trash2 /></button
    ></label>
    <textarea
      :id="name"
      v-model="data[name]"
      :disabled="disabled"
      rows="2"
      class="w-full"
      maxlength="160"
      @input="message = ''"
    ></textarea>
  </div>
  <label>{{ t('remember') }}<input v-model="p.remember" type="checkbox" /></label>
  <small v-if="message" role="status">{{ message }}</small>
  <div class="grid2">
    <button :disabled="disabled" @click="update({}, true)">{{ t('clearAll') }}</button>
    <button class="main-btn" :disabled="disabled" @click="update(data)">{{ t('save') }}</button>
  </div>
</template>
