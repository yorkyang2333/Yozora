<script setup lang="ts">
import { computed } from 'vue'
import {
  Image,
  Maximize,
  Minimize,
  Settings,
  Volume2,
  VolumeX,
  ChevronLeft,
  ChevronRight,
  Send,
} from 'lucide-vue-next'
import type { Scene } from '@yozora/contracts'
import { t, lang, isStatic, embedded } from '../locales'
import type { Panel } from './preferences'
import Logo from './Logo.vue'
import Constellation from './Constellation.vue'
const props = defineProps<{
  scene: Scene
  online: number | null
  audio: boolean
  full: boolean
  stamp: string[]
  offline: boolean
  showWishes: boolean
}>()
const emit = defineEmits<{ open: [Panel]; sound: []; full: []; switch: []; meteor: [] }>()
const status = computed(() =>
  isStatic ? t('device') : props.offline ? t('offline') : t('online', props.online ?? '—'),
)
</script>
<template>
  <header>
    <button class="brand" aria-label="Yozora" @click="emit('meteor')">
      <Logo :coast="scene === 'coast'" />Yozora
    </button>
    <nav v-if="!embedded">
      <span class="presence" :class="{ active: online !== null }"
        ><i></i><span class="desk">{{ status }}</span
        ><span class="mobile">{{ isStatic || offline ? status : t('compact', online ?? '—') }}</span></span
      >
      <button :aria-label="t('sound')" :title="t('sound')" :aria-pressed="audio" @click="emit('sound')">
        <Volume2 v-if="audio" /><VolumeX v-else />
      </button>
      <button class="desk" :aria-label="t('scene')" :title="t('scene')" @click="emit('open', 'scene')">
        <Image />
      </button>
      <button :aria-label="t('settings')" :title="t('settings')" @click="emit('open', 'settings')">
        <Settings />
      </button>
      <button class="desk" :aria-label="t('full')" :title="t('full')" @click="emit('full')">
        <Minimize v-if="full" /><Maximize v-else />
      </button>
    </nav>
  </header>
  <footer :class="{ english: lang === 'en' }">
    <div class="stamp desk">
      <span v-for="text in stamp" :key="text">{{ text }}</span>
    </div>
    <div v-if="!isStatic" class="actions">
      <button @click="emit('open', 'blessing')"><Send />{{ t('blessing') }}</button><b v-if="showWishes"></b>
      <button v-if="showWishes" data-wishes @click="emit('open', 'wish')">
        <Constellation />{{ t('wishes') }}
      </button>
    </div>
    <div class="switcher">
      <button :aria-label="t('previous')" @click="emit('switch')"><ChevronLeft /></button>
      <button @click="emit('open', 'scene')">{{ t(scene) }}</button>
      <button :aria-label="t('following')" @click="emit('switch')"><ChevronRight /></button>
    </div>
  </footer>
</template>
<style scoped>
header,
footer,
nav,
.actions,
.switcher,
.presence,
button {
  display: flex;
  align-items: center;
}
header,
footer {
  position: absolute;
  left: 0;
  right: 0;
  padding: 0 max(2.35vw, env(safe-area-inset-right)) 0 max(2.35vw, env(safe-area-inset-left));
  justify-content: space-between;
  font-family: var(--serif);
  text-shadow:
    0 1px 5px #010619,
    0 0 14px #0009;
  pointer-events: none;
}
header {
  top: max(4.9%, calc(env(safe-area-inset-top) + 24px));
  transform: translateY(-50%);
}
button {
  min-width: 44px;
  min-height: 44px;
  justify-content: center;
  gap: 1vw;
  pointer-events: auto;
  letter-spacing: 0.15em;
  text-shadow: inherit;
}
svg {
  width: 1.55em;
  height: 1.55em;
  stroke-width: 1.35;
  filter: drop-shadow(0 1px 3px #03051799);
}
.brand {
  font-size: clamp(19px, 1.98vw, 5svh);
  letter-spacing: 0.04em;
  gap: 1.4vw;
}
.brand svg {
  width: 1.12em;
  height: 1.12em;
}
.brand svg[viewBox^='0 0 56'] {
  width: 1.78em;
}
nav {
  gap: 1.25vw;
  margin-right: -0.45vw;
  font-size: clamp(13px, 1.15vw, 2.7svh);
}
.presence {
  gap: 0.85em;
  letter-spacing: 0.05em;
  margin-right: 1.2vw;
}
.presence i {
  width: 0.5em;
  height: 0.5em;
  border-radius: 50%;
  background: #b7c0d3;
}
.presence.active i {
  background: #62e4b4;
  box-shadow: 0 0 8px #60e7bb30;
}
footer {
  bottom: max(7%, calc(env(safe-area-inset-bottom) + 25px));
  transform: translateY(50%);
  font-size: clamp(14px, 1.3vw, 3svh);
}
.stamp {
  display: grid;
  gap: 0.25em;
  letter-spacing: 0.12em;
  font-size: 1em;
}
.actions {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  gap: 3.1vw;
  white-space: nowrap;
}
.actions b {
  width: 1px;
  height: 1.4em;
  background: #fffc;
}
.actions svg {
  width: 1.8em;
  transform: rotate(5deg);
}
.actions button + b + button svg {
  width: 2em;
  height: 1.8em;
}
.switcher {
  gap: 1.5vw;
  margin-right: -0.5vw;
  font-size: 1.06em;
}
.switcher svg {
  width: 1.65em;
  height: 1.65em;
}
.mobile {
  display: none;
}
.english button {
  letter-spacing: 0.04em;
}
@media (orientation: portrait) {
  .desk {
    display: none;
  }
  .mobile {
    display: inline;
  }
  header {
    top: max(2.85%, calc(env(safe-area-inset-top) + 24px));
    padding: 0 1.8vw 0 4vw;
  }
  .brand {
    font-size: clamp(18px, 3.9vw, 3svh);
    gap: 3.3vw;
  }
  nav {
    font-size: clamp(12px, 2.65vw, 2.1svh);
    gap: 0.2vw;
  }
  .presence {
    margin-right: 1vw;
    gap: 0.5em;
  }
  footer {
    bottom: max(3.6%, env(safe-area-inset-bottom));
    transform: none;
    flex-direction: column;
    gap: 0.6svh;
    font-size: clamp(14px, 3.35vw, 2.45svh);
  }
  .actions {
    position: relative;
    left: 0;
    transform: none;
    gap: 8.7vw;
  }
  .actions button {
    gap: 2.4vw;
  }
  .switcher {
    gap: 1.1vw;
  }
  .switcher svg {
    width: 1.2em;
    height: 1.2em;
  }
  .english .actions {
    gap: 4vw;
    font-size: 0.92em;
  }
}
@media (orientation: landscape) and (max-width: 1000px) {
  footer {
    font-size: clamp(11px, 1.48vw, 15px);
  }
  .switcher {
    gap: 0;
  }
  .actions {
    gap: 2vw;
  }
  nav {
    gap: 0.5vw;
  }
}
@media (orientation: landscape) and (max-width: 670px) {
  .stamp {
    display: none;
  }
  .actions {
    position: static;
    transform: none;
  }
  .brand {
    font-size: 16px;
  }
  .presence {
    font-size: 11px;
  }
  .switcher button:nth-child(2) {
    min-width: 0;
  }
  .switcher {
    font-size: 0.85em;
  }
}
</style>
