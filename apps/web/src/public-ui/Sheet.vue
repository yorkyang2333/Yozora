<script setup lang="ts">
import { onMounted, ref, onBeforeUnmount } from 'vue'
import { X, ChevronLeft } from 'lucide-vue-next'
import { t } from '../locales'
defineProps<{ heading: string; back?: boolean }>()
defineEmits<{ close: []; return: [] }>()
const surface = ref<HTMLDialogElement>()
const previous = document.activeElement
onMounted(() => surface.value?.showModal())
onBeforeUnmount(() => {
  surface.value?.close()
  if (previous instanceof HTMLElement) previous.focus({ preventScroll: true })
})
</script>
<template>
  <dialog
    ref="surface"
    class="modal"
    aria-labelledby="heading"
    @click.self="$emit('close')"
    @cancel.prevent="$emit('close')"
    @keydown.esc.stop
  >
    <section>
      <header>
        <button v-if="back" :aria-label="t('back')" @click="$emit('return')"><ChevronLeft /></button>
        <h2 id="heading">{{ heading }}</h2>
        <button :aria-label="t('close')" @click="$emit('close')"><X /></button>
      </header>
      <div class="contents-panel"><slot /></div>
    </section>
  </dialog>
</template>
