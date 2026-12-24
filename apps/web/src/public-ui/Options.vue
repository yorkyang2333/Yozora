<script setup lang="ts">
import {
  ChevronRight,
  Download,
  Clapperboard,
  NotebookPen,
  Share,
  Volume2,
  Maximize,
  Image,
} from 'lucide-vue-next'
import type { Diagnostics } from '@yozora/clock'
import type { Scene, Weather } from '@yozora/contracts'
import { t, lang, languages, labels, isStatic } from '../locales'
import { preferences as p, type Panel } from './preferences'
defineProps<{
  stamp: string[]
  zone: string
  scene: Scene
  weather: Weather
  character: boolean
  diagnostics: Diagnostics
  awake: boolean
  tilt: boolean
}>()
defineEmits<{ open: [Panel]; rehearse: []; full: []; wake: []; gyro: [] }>()
const zones = Array.from(
  new Set([
    'Asia/Shanghai',
    'Asia/Tokyo',
    'UTC',
    Intl.DateTimeFormat().resolvedOptions().timeZone,
    ...(Intl.supportedValuesOf?.('timeZone') ?? ['Europe/London', 'America/New_York', 'Asia/Hong_Kong']),
  ]),
)
const hasWake = 'wakeLock' in navigator
const hasGyro = 'DeviceOrientationEvent' in window && navigator.maxTouchPoints > 0
const panels = [
  ['scene', Image],
  ['sound', Volume2],
  ['memory', NotebookPen],
  ['share', Share],
  ['pack', Download],
] as const
</script>
<template>
  <section class="time-info">
    <p>{{ stamp.join(' ') }}</p>
    <div class="subtle">
      {{ t(diagnostics.source) }} {{ diagnostics.uncertain ? '· ± ?' : '' }}
      <template v-if="diagnostics.lastSync">
        · RTT {{ diagnostics.rtt.toFixed(1) }} ms · σ {{ diagnostics.spread.toFixed(1) }} ms · Δ
        {{ diagnostics.drift.toFixed(1) }} ms ·
        {{ new Date(diagnostics.lastSync).toLocaleTimeString(lang, { timeZone: zone }) }}</template
      >
    </div>
  </section>
  <button class="main-btn" @click="$emit('rehearse')"><Clapperboard />{{ t('rehearse') }}</button>
  <label
    >{{ t('language')
    }}<select v-model="lang">
      <option v-for="(code, i) in languages" :key="code" :value="code">{{ labels[i] }}</option>
    </select></label
  >
  <label
    >{{ t('zone')
    }}<select v-model="p.zone">
      <option value="">{{ t('auto') }}</option>
      <option v-for="tz in zones" :key="tz">{{ tz }}</option>
    </select></label
  >
  <label
    >{{ t('quality')
    }}<select v-model="p.quality">
      <option v-for="q in ['auto', 'low', 'standard', 'high', 'ultra'] as const" :key="q" :value="q">
        {{ t(q) }}
      </option>
    </select></label
  >
  <label
    >{{ t('weather')
    }}<select v-model="p.weather">
      <option value="">{{ t('auto') }} · {{ t(weather) }}</option>
      <option v-for="w in ['clear', 'snow', 'rain'] as const" :key="w" :value="w">{{ t(w) }}</option>
    </select></label
  >
  <label
    >{{ t('character') }}<input :checked="character" type="checkbox" @change="p[scene] = !character"
  /></label>
  <hr />
  <button v-for="[name, icon] in panels" :key="name" class="option" @click="$emit('open', name)">
    <component :is="icon" /><span>{{ t(name) }}</span
    ><ChevronRight />
  </button>
  <button class="option" @click="$emit('full')">
    <Maximize /><span>{{ t('full') }}</span
    ><ChevronRight />
  </button>
  <hr />
  <label>{{ t('projection') }}<input v-model="p.projection" type="checkbox" /></label>
  <label>{{ t('reduced') }}<input v-model="p.reduced" type="checkbox" /></label>
  <label v-if="hasWake"
    >{{ t('awake') }}<input type="checkbox" :checked="awake" @change="$emit('wake')"
  /></label>
  <label v-if="hasGyro"
    >{{ t('tilt') }}<input type="checkbox" :checked="tilt" :disabled="p.reduced" @change="$emit('gyro')"
  /></label>
  <label v-if="!isStatic">{{ t('follow') }}<input v-model="p.follow" type="checkbox" /></label>
  <label v-if="!isStatic"
    >{{ t('activity')
    }}<select v-model="p.activity">
      <option v-for="q in ['quiet', 'standard', 'lively'] as const" :key="q" :value="q">{{ t(q) }}</option>
    </select></label
  >
  <label
    >{{ t('firework') }}<input v-model="p.color" type="color" :aria-label="t('firework')" /><select
      v-model="p.shape"
    >
      <option v-for="s in ['chrysanthemum', 'heart', 'star', 'willow'] as const" :key="s" :value="s">
        {{ t(s) }}
      </option>
    </select></label
  >
  <small>{{ t('fireHint') }}</small>
  <label>{{ t('extras') }}<input v-model="p.extras" type="checkbox" /></label>
  <label v-if="p.extras"
    >{{ t('birthday')
    }}<input v-model="p.birthday" maxlength="5" pattern="[0-1][0-9]-[0-3][0-9]" placeholder="MM-DD"
  /></label>
  <hr />
  <a class="subtle" href="https://github.com/yorkyang2333/Yozora" target="_blank" rel="noopener noreferrer"
    >Yozora · AGPL-3.0 · {{ t('source') }} ↗</a
  >
</template>
