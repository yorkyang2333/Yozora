<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { paths } from '../../../../packages/contracts/src/digits'
import { lang, t } from '../locales'
import type { ShowFrame } from '@yozora/show'
import type { EventConfig } from '@yozora/contracts'
const props = defineProps<{ frame: ShowFrame; event: EventConfig; caption: string; fallback: boolean }>()
defineEmits<{ replay: [] }>()
// Capture the entry offset once, so ordinary second updates never accelerate an active transition.
const phaseDelay = ref('0ms')
watch(
  () => props.frame.phase,
  (phase) => {
    const at = phase === 'farewell' ? -15000 : 10000
    phaseDelay.value = Math.min(0, at - props.frame.t) + 'ms'
  },
  { immediate: true },
)
const fields = computed(() =>
  (['days', 'hours', 'minutes', 'seconds'] as const).slice(4 - props.frame.groups).map((unit) => ({
    unit,
    value: String(props.frame[unit]).padStart(2, '0'),
  })),
)
const yearTrack = ref<SVGPathElement>()
const pinned = ref(false)
const point = computed(() => {
  const el = yearTrack.value
  if (!el) return { x: 0, y: 43 }
  return el.getPointAtLength(el.getTotalLength() * props.frame.yearProgress)
})
const label = computed(() => t('progress', (props.frame.yearProgress * 100).toFixed(3)))
const heading = computed(() =>
  props.event.mode === 'fixed' ? props.event.name : t('until', props.frame.year),
)
</script>
<template>
  <section class="face" :class="{ west: lang === 'en', custom: event.mode === 'fixed' }">
    <div
      v-if="frame.t < -15000"
      class="count"
      :class="{ long: frame.days >= 100, far: frame.days > 30 }"
      :data-groups="fields.length"
    >
      <h1>{{ heading }}</h1>
      <div class="fields" role="timer" :aria-label="fields.map((f) => f.value).join(':')" aria-live="off">
        <template v-for="(field, i) in fields" :key="field.unit">
          <svg v-if="i" class="colon" viewBox="0 0 76 100" aria-hidden="true"><path :d="paths[':']" /></svg>
          <div class="field" :class="field.unit">
            <div class="digits" aria-hidden="true">
              <svg v-for="(d, j) in field.value" :key="j" viewBox="0 0 76 100">
                <path :key="d" :d="paths[d]" fill-rule="evenodd" />
              </svg>
              <span v-if="field.unit === 'days'" class="phone-day">{{ t('day') }}</span>
            </div>
            <span class="sr-only">{{ field.value }}</span>
            <span class="unit">{{ field.unit }}</span>
          </div>
        </template>
      </div>
      <p v-if="caption" class="phrase">{{ caption }}</p>
      <button
        v-if="!frame.protected"
        class="orbit"
        :aria-label="label"
        @click="pinned = !pinned"
        @blur="pinned = false"
      >
        <svg viewBox="0 0 960 50" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="gold">
              <stop stop-color="#f8dfba" stop-opacity=".12" />
              <stop offset=".5" stop-color="#ffe2af" />
              <stop offset="1" stop-color="#ffe6b0" />
            </linearGradient>
          </defs>
          <path ref="yearTrack" d="M0 48 Q530 -27 960 29" stroke="#fcdeb1" stroke-opacity=".12" fill="none" />
          <path
            d="M0 48 Q530 -27 960 29"
            pathLength="1"
            :stroke-dasharray="frame.yearProgress + ' 1'"
            stroke="url(#gold)"
            stroke-width="1.35"
            fill="none"
          />
        </svg>
        <i class="twinkle" :style="{ left: point.x / 9.6 + '%', top: point.y * 2 + '%' }"></i>
        <output :class="{ pinned }">{{ label }}</output>
      </button>
    </div>
    <div v-else-if="frame.t < -10000" class="farewell" :style="{ animationDelay: phaseDelay }">
      {{ caption || t('thanks') }}
    </div>
    <template v-else-if="frame.t < 30000">
      <div :class="fallback ? 'fallback-year' : 'sr-only'">{{ frame.digits || frame.year }}</div>
      <div v-if="frame.happy" class="greeting" :style="{ animationDelay: phaseDelay }">
        {{ event.mode === 'fixed' ? event.name : 'Happy New Year' }}
      </div>
    </template>
    <div v-else class="celebration">
      <h1>{{ event.mode === 'fixed' ? event.name : frame.year }}</h1>
      <p>{{ event.mode === 'fixed' ? event.endText || t('ended') : t('newyear') }}</p>
      <button v-if="frame.t >= 60000" @click="$emit('replay')">{{ t('replay') }}</button>
    </div>
    <div class="sr-only" aria-live="polite">
      {{ frame.digits || (frame.t >= 0 ? t('newyear') : heading) }}
    </div>
  </section>
</template>
<style scoped>
.face {
  position: absolute;
  inset: 0;
  text-align: center;
  pointer-events: none;
  color: var(--ivory);
  font-family: var(--serif);
  text-shadow: 0 1px 10px #0007;
  --digit: min(12.55svh, 7.06vw);
}
h1,
.phrase,
.fields,
.orbit,
.greeting,
.farewell,
.fallback-year,
.celebration {
  position: absolute;
  left: 50%;
  transform: translate(-50%, -50%);
  width: max-content;
  max-width: 95%;
  margin: 0;
  font-weight: 400;
  line-height: 1.3;
  text-align: center;
}
h1 {
  top: 18.3%;
  font-size: min(3.35svh, 2vw);
  letter-spacing: 0.65em;
  text-indent: 0.65em;
  overflow-wrap: anywhere;
  max-width: 90vw;
}
.fields {
  display: flex;
  top: 30.6%;
  align-items: center;
  justify-content: center;
  fill: currentColor;
  filter: drop-shadow(0 2px 8px #02071840);
}
.long {
  --digit: min(12.55svh, 6.65vw);
}
.field {
  position: relative;
}
.digits {
  display: flex;
  gap: calc(var(--digit) * 0.025);
  align-items: center;
}
.digits svg {
  height: var(--digit);
  width: calc(var(--digit) * 0.76);
  overflow: visible;
}
.digits path {
  animation: tickin 0.16s ease-out;
}
@keyframes tickin {
  from {
    opacity: 0.35;
    transform: translateY(-4px);
  }
}
.colon {
  height: var(--digit);
  width: calc(var(--digit) * 0.76);
}
.unit {
  position: absolute;
  left: 50%;
  top: 113%;
  font-size: min(1.85svh, 1.05vw);
  letter-spacing: 0.54em;
  text-indent: 0.54em;
  text-transform: uppercase;
  transform: translateX(-50%);
  line-height: 1.2;
}
.phone-day {
  display: none;
}
.phrase,
.farewell {
  top: 47%;
  font-size: min(2.95svh, 1.72vw);
  letter-spacing: 0.48em;
  text-indent: 0.48em;
}
.farewell {
  top: 36%;
  font-size: min(4svh, 4vw);
  animation: farewell 5s both;
}
@keyframes farewell {
  0% {
    opacity: 0;
  }
  20%,
  70% {
    opacity: 1;
  }
  100% {
    opacity: 0;
  }
}
.orbit {
  top: 53%;
  width: min(57.5vw, 103svh);
  height: min(5.4svh, 3vw);
  overflow: visible;
  pointer-events: auto;
  filter: drop-shadow(0 0 3px #fad79b55);
}
.orbit svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.twinkle {
  position: absolute;
  display: block;
  width: min(2vw, 3.2svh);
  aspect-ratio: 1;
  transform: translate(-50%, -50%);
  filter: drop-shadow(0 0 5px #ffb655) drop-shadow(0 0 10px #ffc965);
}
.twinkle::before {
  content: '';
  position: absolute;
  inset: 0;
  background: #ffe7b6;
  clip-path: polygon(
    50% 0,
    55% 36%,
    62% 44%,
    100% 50%,
    62% 55%,
    55% 62%,
    50% 100%,
    45% 62%,
    38% 55%,
    0 50%,
    38% 44%,
    45% 36%
  );
}
.orbit output {
  opacity: 0;
  position: absolute;
  top: 80%;
  left: 50%;
  transform: translateX(-50%);
  background: #081227e6;
  color: #ffdfa9;
  font-size: clamp(12px, 1vw, 18px);
  border: 1px solid #c9a77580;
  padding: 0.48em 1em;
  border-radius: 30px;
  white-space: nowrap;
  transition: opacity 0.22s;
}
.orbit:is(:hover, :focus-visible) output,
.orbit output.pinned {
  opacity: 1;
}
.greeting {
  top: 51%;
  font: italic min(3.8svh, 2.25vw) var(--serif);
  letter-spacing: 0.56em;
  text-indent: 0.56em;
  animation: appear 1.5s both;
}
.fallback-year {
  top: 32%;
  color: #ffdfa7;
  text-shadow: 0 0 20px #ffa54b;
  font:
    italic min(28svh, 17vw) Georgia,
    serif;
}
.celebration {
  top: 31%;
}
.celebration h1 {
  position: static;
  transform: none;
  font-size: min(14svh, 15vw);
  color: #ffe6ba;
  max-width: 100%;
  margin: auto;
  letter-spacing: 0.1em;
  text-indent: 0.1em;
}
.celebration p {
  font-size: min(4svh, 5vw);
  letter-spacing: 0.28em;
  margin: 0.25em auto 0.65em;
}
.celebration button {
  pointer-events: auto;
  border: 1px solid #ffffff80;
  border-radius: 3em;
  padding: 0.5em 1.8em;
  background: #10193666;
}
.west h1,
.west .phrase,
.west .farewell {
  letter-spacing: 0.18em;
  text-indent: 0.18em;
}
.far .days {
  color: #ffebc8;
}
@media (orientation: portrait) {
  .face {
    --digit: min(13.9vw, 8svh);
  }
  h1 {
    top: 17.4%;
    font-size: min(3.45vw, 2svh);
    letter-spacing: 0.48em;
  }
  .fields {
    top: 34.3%;
  }
  .digits {
    gap: 0.2vw;
  }
  .digits svg {
    width: calc(var(--digit) * 0.775);
  }
  .colon {
    width: calc(var(--digit) * 0.74);
  }
  .days {
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
    bottom: 137%;
    --digit: min(11.4vw, 6.5svh);
  }
  .days + .colon,
  .days .unit {
    display: none;
  }
  .phone-day {
    display: block;
    font-size: 4.9vw;
    margin-left: 2vw;
    line-height: 1;
  }
  .west .phone-day {
    font-size: 4vw;
  }
  .unit {
    font-size: min(2.25vw, 1.35svh);
  }
  .phrase {
    top: 44.4%;
    font-size: min(3.7vw, 2.1svh);
    letter-spacing: 0.4em;
  }
  .orbit {
    top: 49.1%;
    width: 74vw;
    height: 4.5vw;
  }
  .orbit::before {
    content: '';
    position: absolute;
    inset: -15px 0;
  }
  .twinkle {
    width: 4.7vw;
  }
  .greeting {
    top: 47%;
    font-size: 4.3vw;
    letter-spacing: 0.38em;
  }
  .count:not([data-groups='4']) h1 {
    top: 22%;
  }
  .count:not([data-groups='4']) .fields {
    top: 31%;
  }
  .count:not([data-groups='4']) .phrase {
    top: 40%;
  }
}
@media (orientation: landscape) and (max-height: 460px) {
  .phrase {
    display: none;
  }
  .fields {
    top: 33%;
  }
  .orbit {
    top: 49%;
  }
}
.custom h1,
.custom .greeting,
.count .phrase {
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.custom h1,
.custom .greeting {
  letter-spacing: 0.08em;
  text-indent: 0.08em;
  max-width: 82vw;
}
.custom .celebration h1 {
  font-size: min(7svh, 6vw);
}
.custom .celebration p {
  font-size: min(3svh, 4vw);
  max-width: 82vw;
  max-height: 24svh;
  overflow: auto;
  overflow-wrap: anywhere;
  pointer-events: auto;
}
.count .phrase {
  max-width: min(68vw, 920px);
}
@media (orientation: portrait) {
  .count .phrase {
    max-width: 84vw;
  }
}
</style>
