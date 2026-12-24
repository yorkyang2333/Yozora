<script setup lang="ts">
defineProps<{ coast?: boolean }>()
</script>
<template>
  <svg v-if="coast" viewBox="0 0 56 34" fill="none">
    <ellipse cx="28" cy="17" rx="29" ry="8.4" transform="rotate(-27 28 17)" stroke="currentColor" />
    <path d="M27 3Q27 17 13 17Q27 17 27 31Q27 17 41 17Q27 17 27 3" fill="currentColor" />
  </svg>
  <svg v-else viewBox="0 0 36 36" fill="none">
    <path d="M18 1 21.2 14.7 35 18 21.2 21.3 18 35 14.8 21.3 1 18 14.8 14.7Z" fill="currentColor" />
    <path d="M18 10Q18 18 10 18Q18 18 18 26Q18 18 26 18Q18 18 18 10" fill="#19274b" />
  </svg>
</template>
