<script setup lang="ts">
import { computed, ref, onMounted, watch, nextTick } from 'vue'
import { ChevronLeft, Minus, Plus, LocateFixed, List, X } from 'lucide-vue-next'
import { seedFor } from '@yozora/show'
import { t } from '../locales'
import type { Connection } from './live'
import type { Post } from '@yozora/contracts'
import Constellation from './Constellation.vue'
import Logo from './Logo.vue'
import PostRow from './PostRow.vue'
const props = defineProps<{ bus: Connection; zone: string; disabled: boolean; selected: string }>()
const emit = defineEmits<{
  close: []
  compose: []
  notice: [string]
  action: [Post, 'like' | 'report' | 'remove']
}>()
const page = props.bus.pages.wish
const list = ref(false),
  zoom = ref(1),
  offset = ref([0, 0]),
  focus = ref(props.selected)
const first = ref<HTMLButtonElement>(),
  container = ref<HTMLDivElement>()
const guides = [
  [
    [10, 19],
    [13.6, 21],
    [15, 24.5],
    [18, 26],
  ],
  [
    [11.3, 27.3],
    [15, 24.5],
  ],
  [
    [31, 27],
    [33, 31.5],
    [29.6, 39.5],
    [37, 48],
    [33, 61],
    [28, 66],
    [26.6, 61],
  ],
  [
    [49.5, 15],
    [53.5, 10.8],
    [54.7, 19],
    [57.6, 20],
    [61, 26.5],
    [64.5, 22.5],
  ],
  [
    [78.8, 20.6],
    [84.7, 24],
    [87.4, 29.4],
    [90, 28],
    [92.5, 20.5],
  ],
  [
    [87.4, 29.4],
    [86, 37],
  ],
  [
    [8.3, 61],
    [12.8, 49.7],
    [15.8, 53],
    [18.1, 51],
  ],
  [
    [77.1, 49],
    [80.3, 48],
    [79.6, 55],
    [84.1, 57],
    [85.8, 62.5],
    [90.1, 61],
  ],
  [
    [50.8, 72.5],
    [51.2, 70],
    [54.3, 67.7],
    [57.6, 69],
    [59.8, 65],
    [59, 60.6],
  ],
  [
    [16.5, 69.7],
    [20.8, 73.3],
  ],
  [
    [74, 76],
    [75.3, 71.6],
    [78.2, 74.5],
  ],
]
const marks = guides.flatMap((g, j) => g.map(([x, y], i) => ({ x, y, big: (i + j) % 4 === 0 })))
const stars = computed(() =>
  page.items.map((post) => {
    const seed = seedFor(post.id)
    return {
      post,
      x: 8 + ((seed % 5000) / 5000) * 84,
      y: 16 + ((Math.floor(seed / 5000) % 5000) / 5000) * 56,
    }
  }),
)
const target = computed(() => stars.value.find((s) => s.post.id === focus.value))
// The distant sky drifts more slowly than the user's selected star.
const field = computed(() => ({
  x: offset.value[0] * 0.06,
  y: offset.value[1] * 0.06,
  scale: 1 + (zoom.value - 1) * 0.1,
}))
const background = (x: number, y: number) => ({
  x: (x - 50) * field.value.scale + field.value.x + 50,
  y: (y - 50) * field.value.scale + field.value.y + 50,
})
const displayMarks = computed(() => marks.map((m) => ({ ...m, ...background(m.x, m.y) })))
const connector = computed(() =>
  stars.value.map((s) => {
    const x = (s.x - 50) * zoom.value + offset.value[0] + 50,
      y = (s.y - 50) * zoom.value + offset.value[1] + 50
    return {
      x,
      y,
      b: displayMarks.value.reduce((a, b) =>
        Math.hypot(x - a.x, y - a.y) < Math.hypot(x - b.x, y - b.y) ? a : b,
      ),
    }
  }),
)
const pos = (x: number, y: number) => ({
  left: (x - 50) * zoom.value + offset.value[0] + 50 + '%',
  top: (y - 50) * zoom.value + offset.value[1] + 50 + '%',
})
function scale(delta: number) {
  zoom.value = Math.min(3, Math.max(1, zoom.value + delta))
  if (target.value) select(target.value.post)
  else if (zoom.value === 1) offset.value = [0, 0]
}
function center() {
  const star = target.value || stars.value.find((s) => s.post.mine) || stars.value[0]
  if (star) select(star.post)
  else {
    offset.value = [0, 0]
    zoom.value = 1
  }
}
function select(post: Post) {
  focus.value = post.id
  if (target.value)
    offset.value = [
      (50 - target.value.x) * zoom.value - (innerWidth > 680 ? 13 : 0),
      (50 - target.value.y) * zoom.value - (innerWidth > 680 ? 2 : 20),
    ]
}
watch(
  () => props.selected,
  () => {
    const s = stars.value.find((a) => a.post.id === props.selected)
    if (s) {
      list.value = false
      select(s.post)
    }
  },
)
watch(target, (star) => {
  if (!star) focus.value = ''
})
function dismiss() {
  const id = focus.value
  focus.value = ''
  void nextTick(() => document.getElementById('star-' + id)?.focus({ preventScroll: true }))
}
let drag: number[] | undefined
function start(e: PointerEvent) {
  if ((e.target as Element).closest('button,.popup,.results')) return
  drag = [e.clientX, e.clientY, ...offset.value]
  container.value?.setPointerCapture(e.pointerId)
}
function move(e: PointerEvent) {
  if (!drag) return
  const bound = zoom.value * 46
  offset.value = [
    drag[2] + ((e.clientX - drag[0]) / innerWidth) * 100,
    drag[3] + ((e.clientY - drag[1]) / innerHeight) * 100,
  ].map((n) => Math.min(bound, Math.max(-bound, n)))
  if (Math.hypot(e.clientX - drag[0], e.clientY - drag[1]) > 5) focus.value = ''
}
async function more() {
  try {
    await props.bus.posts('wish', true)
  } catch {
    emit('notice', t('offline'))
  }
}
onMounted(() => {
  if (target.value) select(target.value.post)
  first.value?.focus({ preventScroll: true })
})
</script>
<template>
  <section
    ref="container"
    class="map"
    @pointerdown="start"
    @pointermove="move"
    @pointerup="drag = undefined"
    @pointercancel="drag = undefined"
    @wheel="!list && scale($event.deltaY > 0 ? -0.2 : 0.2)"
    @keydown.esc.stop="focus ? dismiss() : emit('close')"
  >
    <header>
      <button ref="first" @click="emit('close')"><ChevronLeft />{{ t('back') }}</button>
      <h2><Logo />{{ t('wishes') }}</h2>
      <div class="tabs">
        <button :aria-pressed="!list" @click="list = false"><Constellation />{{ t('starMap') }}</button>
        <button :aria-pressed="list" @click="list = true"><List />{{ t('list') }}</button>
      </div>
    </header>
    <div v-if="!list" class="constellations">
      <svg class="routes" width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
        <g
          :transform="
            'translate(' +
            (50 + field.x) +
            ',' +
            (50 + field.y) +
            ') scale(' +
            field.scale +
            ') translate(-50,-50)'
          "
        >
          <polyline
            v-for="(points, j) in guides"
            :key="j"
            :points="points.map((p) => p.join(',')).join(' ')"
          />
        </g>
        <line v-for="(r, i) in connector" :key="i" :x1="r.x" :y1="r.y" :x2="r.b.x" :y2="r.b.y" />
      </svg>
      <i
        v-for="(s, i) in displayMarks"
        :key="i"
        :class="{ big: s.big }"
        :style="{ left: s.x + '%', top: s.y + '%' }"
      ></i>
      <button
        v-for="s in stars"
        :id="'star-' + s.post.id"
        :key="s.post.id"
        class="star"
        :class="{ lit: s === target }"
        :aria-label="s.post.body"
        :style="pos(s.x, s.y)"
        @click="select(s.post)"
      >
        <i></i>
      </button>
    </div>
    <div v-if="!list && target" class="popup">
      <button class="x" :aria-label="t('close')" @click="dismiss"><X /></button>
      <PostRow
        :post="target.post"
        :zone="zone"
        :disabled="disabled"
        @action="(...a) => emit('action', ...a)"
      />
    </div>
    <div v-if="list" class="results">
      <PostRow
        v-for="post in page.items"
        :key="post.id"
        :post="post"
        :zone="zone"
        :disabled="disabled"
        @action="(...a) => emit('action', ...a)"
      />
      <button v-if="page.nextCursor" @click="more">{{ t('more') }}</button>
    </div>
    <footer>
      <span>{{ t('starCount', page.total.toLocaleString()) }}</span>
      <button class="gold" @click="emit('compose')"><Logo />{{ page.total ? t('wish') : t('first') }}</button>
      <div v-if="!list" class="zoom">
        <button aria-label="−" @click="scale(-0.25)"><Minus /></button
        ><button :aria-label="t('center')" @click="center"><LocateFixed /></button
        ><button aria-label="+" @click="scale(0.25)"><Plus /></button>
      </div>
    </footer>
  </section>
</template>
<style scoped>
.map {
  position: absolute;
  inset: 0;
  font-family: var(--serif);
  font-size: clamp(16px, 1.4vw, 29px);
  letter-spacing: 0.1em;
  touch-action: none;
  user-select: none;
  isolation: isolate;
  animation: appear 0.55s both;
}
.map header,
.map footer,
.map button,
.tabs,
.zoom,
h2 {
  display: flex;
  align-items: center;
}
.map header,
.map footer {
  position: absolute;
  z-index: 2;
  left: 2.5%;
  right: 2.5%;
  gap: 2vw;
}
.map header {
  top: max(env(safe-area-inset-top), 2.3%);
}
.map footer {
  bottom: max(env(safe-area-inset-bottom), 3.8%);
}
h2 {
  font-size: 1.2em;
  letter-spacing: 0.17em;
  gap: 0.6em;
  padding-left: 2vw;
  border-left: 1px solid #fff;
  line-height: 1.2;
}
h2 svg {
  color: #ffe0a6;
}
.map button {
  min-height: 44px;
  min-width: 44px;
  gap: 0.48em;
  justify-content: center;
}
button svg,
h2 svg {
  width: 1.32em;
  height: 1.32em;
  stroke-width: 1.4;
}
.tabs,
.zoom {
  margin-left: auto;
}
.tabs {
  border: 1px solid #f9f1d473;
  border-radius: 60px;
}
.tabs button {
  border-radius: 50px;
  padding: 0.25em 1.6em;
  font-size: 0.95em;
}
.tabs [aria-pressed='true'] {
  box-shadow: 0 0 18px #c3d0ff24 inset;
  outline: 1px solid var(--gold);
  background: #ccdfff1c;
  color: #ffe8c4;
}
footer > span {
  font-size: 0.87em;
}
footer button.gold {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  padding: 0.46em 1.9em;
  font-size: 1.1em;
  background: linear-gradient(115deg, #ffedcc, #ffe3b4);
  color: #142039;
  border-radius: 80px;
  box-shadow: 0 0 33px #ffd58045;
  white-space: nowrap;
  letter-spacing: 0.1em;
}
.zoom {
  gap: 0.8em;
}
.zoom button {
  border: 1px solid #dedbe0;
  border-radius: 80px;
  background: #071021a6;
  width: 2.45em;
  height: 2em;
}
.constellations,
.routes {
  position: absolute;
  inset: 0;
  z-index: -1;
}
.constellations {
  mask-image: linear-gradient(transparent 7%, black 12% 84%, transparent 92%);
}
.routes :is(polyline, line) {
  fill: none;
  stroke: #dddff46b;
  stroke-width: 0.86;
  vector-effect: non-scaling-stroke;
}
.constellations i,
.star {
  position: absolute;
  transform: translate(-50%, -50%);
}
.constellations i {
  width: 0.48em;
  height: 0.48em;
  filter: drop-shadow(0 0 5px #dee7ff);
  pointer-events: none;
}
.constellations i::before {
  content: '';
  position: absolute;
  inset: 0;
  clip-path: polygon(
    50% 0,
    61% 32%,
    68% 39%,
    100% 50%,
    68% 61%,
    61% 68%,
    50% 100%,
    39% 68%,
    32% 61%,
    0 50%,
    32% 39%,
    39% 32%
  );
  background: currentColor;
}
.constellations .big,
.star i {
  width: 0.92em;
  height: 0.92em;
  color: #ffe3b1;
  filter: drop-shadow(0 0 7px #ffcf88);
}
.star i {
  position: relative;
  transform: none;
  width: 1.3em;
  height: 1.3em;
}
.star {
  z-index: 1;
  border-radius: 50%;
  width: 2.5em;
  height: 2.5em;
}
.star:hover,
.star.lit {
  box-shadow:
    0 0 0 1px #ffdc8599,
    0 0 20px #fed79555 inset;
}
.star.lit::after {
  content: '';
  position: absolute;
  inset: -10px;
  border-radius: 50%;
  border: 1px solid #ffdd9066;
}
.popup {
  position: absolute;
  left: 41%;
  top: 43%;
  width: max(340px, 29%);
  transform: translateY(-50%);
  border-radius: 16px;
  border: 1px solid #ffe1ae;
  background: linear-gradient(160deg, #0a1327da, #182746e6);
  box-shadow: 0 12px 40px #0003;
  padding: 1.12em 1.2em 0.5em;
}
.popup::before {
  content: '';
  position: absolute;
  width: 3.7vw;
  left: 0;
  top: 50%;
  border-top: 1px solid #ffe2aa;
  transform: translateX(-100%) rotate(-32deg);
  transform-origin: right;
}
.x {
  position: absolute;
  right: 0.1em;
  top: 0.1em;
  font-size: 14px;
}
.results {
  margin: 13svh auto 0;
  width: min(700px, 92%);
  height: 68svh;
  overflow: auto;
  touch-action: pan-y;
}
.results article {
  margin: 12px 0;
  background: #081630df;
  border-radius: 15px;
  padding: 1em;
  border: 1px solid #eff6ff36;
}
@media (max-width: 680px) {
  .map {
    font-size: 15px;
  }
  h2 {
    font-size: 0.95em;
    gap: 0.3em;
    letter-spacing: 0.05em;
  }
  h2 svg {
    display: none;
  }
  .tabs button {
    padding: 0 10px;
  }
  .tabs button svg {
    display: none;
  }
  .popup {
    left: 5vw;
    width: 90vw;
    top: 51%;
  }
  .popup::before {
    display: none;
  }
  .map footer {
    bottom: max(3%, env(safe-area-inset-bottom));
    flex-wrap: wrap;
    justify-content: center;
    gap: 1rem;
    padding-top: 56px;
  }
  footer button.gold {
    top: 0;
  }
  footer > span {
    font-size: 12px;
  }
  .zoom {
    gap: 0.4em;
    margin-left: auto;
  }
}
</style>
