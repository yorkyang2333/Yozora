<script setup lang="ts">
import { Heart, Flag, Trash2 } from 'lucide-vue-next'
import type { Post } from '@yozora/contracts'
import { t, lang } from '../locales'
defineProps<{ post: Post; zone: string; disabled: boolean }>()
defineEmits<{ action: [Post, 'like' | 'report' | 'remove'] }>()
</script>
<template>
  <article class="post-row">
    <p>{{ post.body }}</p>
    <div>
      <span
        >{{ post.alias }} ·
        {{
          new Intl.DateTimeFormat(lang, { month: 'short', day: 'numeric', timeZone: zone }).format(
            post.createdAt,
          )
        }}</span
      >
      <button
        v-if="post.mine"
        :aria-label="t('remove')"
        :disabled="disabled"
        @click="$emit('action', post, 'remove')"
      >
        <Trash2 />
      </button>
      <button v-else :aria-label="t('report')" :disabled="disabled" @click="$emit('action', post, 'report')">
        <Flag />
      </button>
      <button
        :aria-label="t('like')"
        :disabled="disabled"
        :aria-pressed="post.liked"
        @click="$emit('action', post, 'like')"
      >
        <Heart :fill="post.liked ? '#ffacbb' : 'none'" />{{ post.count }}
      </button>
    </div>
  </article>
</template>
<style scoped>
.post-row {
  font-family: var(--serif);
  color: var(--ivory);
  width: 100%;
  min-width: 0;
}
.post-row p {
  overflow-wrap: anywhere;
  white-space: pre-line;
  line-height: 1.6;
  letter-spacing: 0.1em;
  font-size: clamp(17px, 1.65vw, 31px);
  margin: 0 10px 0.25em 0;
  max-height: 32svh;
  overflow: auto;
}
.post-row div {
  display: flex;
  align-items: center;
  gap: 6px;
  color: #c5cede;
  font-size: clamp(13px, 1.23vw, 22px);
}
.post-row span {
  margin-right: auto;
  overflow-wrap: anywhere;
}
.post-row button {
  min-height: 44px;
  min-width: 32px;
  display: flex;
  align-items: center;
  gap: 7px;
  justify-content: flex-end;
  color: #fff8ee;
}
.post-row button:first-of-type {
  opacity: 0.65;
}
.post-row button:hover {
  color: var(--gold);
}
.post-row svg {
  width: 1.1em;
  height: 1.1em;
  stroke-width: 1.5;
}
</style>
