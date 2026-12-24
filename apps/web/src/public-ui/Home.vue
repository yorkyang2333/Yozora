<script setup lang="ts">
import {
  defineAsyncComponent,
  computed,
  nextTick,
  onMounted,
  onBeforeUnmount,
  ref,
  watch,
  shallowRef,
} from 'vue'
import { X } from 'lucide-vue-next'
import { createClock, snapshot, VirtualClock, wallDateTime } from '@yozora/clock'
import { ShowRunner, seedFor } from '@yozora/show'
import type { Firework, Post, Scene, Stage, Weather } from '@yozora/contracts'
import { createAudio } from '@yozora/audio'
import { embedded, lang, t, isStatic, read, save } from '../locales'
import { preferences as p, type Panel } from './preferences'
import { createConnection, uid, type Envelope, type LiveCue } from './live'
import ClockFace from './ClockFace.vue'
import Controls from './Controls.vue'
import Sheet from './Sheet.vue'
import Options from './Options.vue'
import Composer from './Composer.vue'
import SoundPanel from './SoundPanel.vue'
import PostRow from './PostRow.vue'
import { memories, type Memories } from '../offline/memories'
import './home.css'
const SharePanel = defineAsyncComponent(() => import('./SharePanel.vue'))
const PackPanel = defineAsyncComponent(() => import('./PackPanel.vue'))
const MemoryPanel = defineAsyncComponent(() => import('./MemoryPanel.vue'))
const WishMap = defineAsyncComponent(() => import('./WishMap.vue'))

const plate = ref<HTMLImageElement>()
const sky = ref<HTMLCanvasElement>(),
  panel = ref<Panel>(''),
  map = ref(false),
  ready = ref(false)
const toast = ref(''),
  idle = ref(false),
  full = ref(false),
  sound = ref(false),
  offline = ref(!navigator.onLine)
const visitor = read('visited', false),
  intro = ref(false)
const screenPortrait = ref(innerHeight > innerWidth)
const clock = createClock({ offline: isStatic }),
  runner = new ShowRunner(),
  audio = createAudio()
const bus = createConnection(receive)
const { settings: site, online } = bus
const args = new URLSearchParams(location.search)
const zone = computed(() => p.zone || site.value.event.zone)
const event = computed(() => site.value.event)
const virtual = shallowRef<VirtualClock>()
let sequence = 0,
  stopAt = 0
const realSnapshot = () => snapshot(clock.now(), event.value, zone.value)
const frame = shallowRef(runner.frame(realSnapshot(), site.value.script, event.value.scriptRev))
const showControl = computed(() => !frame.value.hideControls && !map.value)
const selected = ref(''),
  notice = ref('')
const privateNotes = ref<Memories>({})
const recall = computed(() => {
  if (!p.remember || p.projection || embedded || frame.value.phase !== 'memories') return ''
  const entries = Object.values(privateNotes.value).filter(Boolean)
  return entries[Math.floor((frame.value.t + 30000) / 3800) % entries.length]
})
watch(
  [() => p.remember, () => frame.value.year],
  async ([on, year]) => {
    if (on && !embedded) privateNotes.value = await memories(year - 1).catch(() => ({}))
    else privateNotes.value = {}
  },
  { immediate: true },
)
const channel = computed(() => !embedded && !isStatic && !virtual.value && site.value.features.interaction)
const visible = computed(() => !p.projection && p.activity !== 'quiet')
const stamp = computed(() => {
  const date = new Date(frame.value.now)
  const timeZone = zone.value
  const first = new Intl.DateTimeFormat(lang.value, {
    month: 'long',
    day: 'numeric',
    weekday: 'short',
    timeZone,
  }).format(date)
  const time = wallDateTime(date.valueOf(), timeZone).slice(-8)
  return [
    lang.value.startsWith('zh') ? first.replace(/(周|週|星期)/, ' $1') : first,
    time +
      '　' +
      (timeZone === 'Asia/Shanghai' ? t('beijing') : timeZone.split('/').pop()?.replaceAll('_', ' ')),
  ]
})

const caption = computed(() => {
  const f = frame.value
  const custom = f.active.find((c) => c.action === 'caption')
  if (recall.value) return recall.value
  if (custom) return String(custom.args.text)
  if (f.t >= -15000) return t('thanks')
  if (f.t >= -120000) return t('last')
  const day = wallDateTime(f.now, zone.value).slice(5, 10)
  if (p.extras && day === p.birthday) return t('celebrate')
  if (day === '12-25') return t('holiday')
  return f.days > 30 ? t('snowline') : t('thanks')
})
const override = ref<{ scene?: Scene; weather?: Weather; camera?: number; pin?: Post }>({})
const scene = computed(() => override.value.scene || p.scene || site.value.defaults.scene)
const weather = computed(
  () =>
    override.value.weather ||
    p.weather ||
    (scene.value === 'coast' && site.value.defaults.scene !== 'coast'
      ? 'clear'
      : site.value.defaults.weather),
)
const character = computed(
  () => p[scene.value] ?? (scene.value === 'winter' && site.value.defaults.character),
)
const effects = ref<Post[]>([])
const day = computed(() => wallDateTime(frame.value.now, zone.value).slice(5, 10))
const snowAt = ref<number>()
const talking = ref('')
const soundHint = ref(false)
watch(
  () => site.value.defaults.sound,
  (enabled) => {
    if (enabled && !visitor && !sound.value && !embedded) {
      soundHint.value = true
      later(() => (soundHint.value = false), 5000)
    }
  },
)
function greet() {
  const now = virtual.value?.now() ?? clock.now()
  const cold = !site.value.assets?.girl && scene.value === 'winter' && weather.value === 'snow'
  if (cold && !p.reduced) snowAt.value = now
  const hour = Number(wallDateTime(now, zone.value).slice(11, 13))
  talking.value = t(
    p.extras && p.birthday === day.value
      ? 'celebrate'
      : day.value === '12-25'
        ? 'holiday'
        : cold
          ? 'snowTouch'
          : weather.value === 'rain'
            ? 'rainy'
            : scene.value === 'coast'
              ? 'waves'
              : hour < 7
                ? 'morning'
                : 'night',
  )
  later(() => {
    talking.value = ''
    snowAt.value = undefined
  }, 4300)
}
const secretSky = ref(false)
let taps: number[] = []
function discover() {
  if (!p.extras || p.reduced || frame.value.protected) return
  meteor()
  const now = performance.now()
  taps = taps.filter((ms) => now - ms < 2000)
  taps.push(now)
  if (taps.length === 3) {
    secretSky.value = true
    taps = []
    later(() => (secretSky.value = false), 6000)
  }
}
watch([lang, scene, panel], () => {
  talking.value = ''
  snowAt.value = undefined
})
let birthdaySeen = ''
function birthday(now: number) {
  if (
    !ready.value ||
    !p.extras ||
    p.reduced ||
    p.projection ||
    panel.value ||
    map.value ||
    virtual.value ||
    embedded ||
    !p.birthday ||
    day.value !== p.birthday ||
    birthdaySeen === p.birthday
  )
    return
  birthdaySeen = p.birthday
  for (const [index, x] of [0.13, 0.85, 0.49].entries()) {
    stage?.fire(
      {
        shape: index < 2 ? 'star' : 'heart',
        x,
        y: 0.22,
        power: 0.85,
        color: index === 2 ? 'pink' : 'gold',
        seed: seedFor(frame.value.eventKey, index, 'birthday'),
      },
      now + index * 630,
    )
  }
}
const queued: Post[] = []
let stage: Stage | undefined,
  raf = 0,
  idleTimer: number,
  toastTimer: number,
  cancelled = false,
  lastMessage = 0
const controller = new AbortController(),
  signal = controller.signal
const timeouts = new Set<number>()
function later(task: () => void, ms: number) {
  const timer = window.setTimeout(() => {
    timeouts.delete(timer)
    task()
  }, ms)
  timeouts.add(timer)
}
const echoed = new Set<string>()
let cues: Envelope[] = []
function receive(e: Envelope) {
  if (virtual.value) return
  if (e.type === 'post.add') {
    const item = e.payload as Post
    if (item.kind === 'blessing' && queued.length < 12 && !frame.value.protected && visible.value)
      queued.push(item)
  }
  if (e.type === 'post.remove') {
    const id = (e.payload as Post).id
    effects.value = effects.value.filter((p) => p.id !== id)
    const i = queued.findIndex((p) => p.id === id)
    if (i >= 0) queued.splice(i, 1)
    cues = cues.filter((c) => (c.payload as LiveCue).payload?.id !== id)
    if (override.value.pin?.id === id) delete override.value.pin
  }
  if (e.type === 'firework' && visible.value && !frame.value.protected && channel.value) {
    const f = e.payload as Firework
    if (!f.clientId || !echoed.delete(f.clientId)) stage?.fire(f, e.executeAtMs)
  }
  if (e.type === 'cue' && p.follow && !cues.some((c) => c.id === e.id)) cues.push(e)
}
let cueKey = ''
const fired = new Set<string>()
function live(now: number) {
  if (!p.follow || virtual.value) cues = []
  cues = cues.filter((c) => c.expiresAtMs >= now)
  const active = cues.filter((c) => c.executeAtMs <= now)
  const id = active.map((c) => c.id).join(',')
  if (cueKey !== id) {
    cueKey = id
    const next: typeof override.value = {}
    for (const e of active) {
      const { type, payload } = e.payload as LiveCue
      if (type === 'scene') next.scene = payload.scene as Scene
      if (type === 'weather') next.weather = payload.weather as Weather
      if (type === 'camera') next.camera = Number(payload.value)
      if (type === 'pin') next.pin = payload as unknown as Post
      if (now - e.executeAtMs < 700 && !fired.has(e.id)) {
        if (type === 'firework') stage?.fire(payload as unknown as Firework, e.executeAtMs)
        if (type === 'meteor') stage?.meteor(e.executeAtMs)
        fired.add(e.id)
      }
    }
    override.value = next
  }
  const lively = p.activity === 'lively'
  if (
    queued.length &&
    visible.value &&
    !map.value &&
    now - lastMessage > (lively ? 3000 : 8000) &&
    effects.value.length < (lively ? 4 : 2)
  ) {
    const row = queued.shift()!
    lastMessage = now
    effects.value.push(row)
    stage?.meteor(now)
    later(() => (effects.value = effects.value.filter((p) => p.id !== row.id)), 10500)
  }
}
function simulate(ms: number | null, play = true) {
  runner.reset()
  sequence++
  fired.clear()
  cues = []
  queued.length = 0
  effects.value = []
  override.value = {}
  cueKey = ''
  if (ms === null) {
    virtual.value = undefined
    if (!embedded) {
      history.replaceState(null, '', location.pathname)
      void clock.sync()
    }
  } else {
    virtual.value = new VirtualClock(realSnapshot().targetMs, ms, play)
    stopAt = 65000
  }
  panel.value = ''
  map.value = false
  wake()
}
function postMessageReceived(e: MessageEvent) {
  if (!embedded || e.origin !== location.origin || e.source !== parent || !e.data) return
  const d = e.data
  if (d.type === 'yozora.preview') {
    if (d.locale) lang.value = d.locale
    if (d.settings) bus.configure(d.settings)
    simulate(d.t, d.playing)
  }
  if (d.type === 'yozora.cue') receive({ ...d, id: uid(), type: 'cue', payload: d.cue })
}
function second(now: number) {
  return Math.floor(now / 1000)
}
let currentSecond = 0,
  channelKey = '',
  lastTrack = '',
  settled = false
function draw() {
  raf = requestAnimationFrame(draw)
  if (document.hidden) return
  const v = virtual.value
  const now = v ? v.now() : clock.now()
  const snap = snapshot(now, event.value, zone.value)
  if (v && snap.t >= stopAt && !embedded) {
    simulate(null)
    return
  }
  const f = runner.frame(snap, site.value.script, event.value.scriptRev)
  const key = zone.value + f.eventKey + sequence
  if (key !== channelKey) {
    channelKey = key
    clock.setTarget(snap.targetMs)
    bus.subscribe(snap.eventKey, snap.zone, !!v)
  }
  const old = frame.value
  if (
    currentSecond !== second(now) ||
    old.phase !== f.phase ||
    old.remainingSeconds !== f.remainingSeconds ||
    old.zone !== f.zone ||
    old.active[0]?.id !== f.active[0]?.id
  ) {
    currentSecond = second(now)
    frame.value = f
    if (f.protected && !old.protected) {
      panel.value = ''
      map.value = false
      queued.length = 0
      effects.value = []
    }
    if (!f.protected && old.protected) wake()
  }
  if (!f.protected) live(now)
  if (f.t < -120000) birthday(now)
  for (const cue of f.active) {
    const at = cue.atMs + f.targetMs - 120000
    const key = cue.id + '@' + f.eventKey
    if (now - at < 100 && cue.track === 'fx' && !fired.has(key)) {
      fired.add(key)
      if (cue.action === 'meteor') stage?.meteor(at)
      else
        stage?.fire(
          {
            x: Number(cue.args.value ?? 0.25),
            y: 0.25,
            power: 0.9,
            shape: 'willow',
            color: 'gold',
            seed: seedFor(f.eventKey, f.seed, cue.id),
          },
          at,
        )
    }
  }
  try {
    stage?.render({
      ...f,
      reduced: p.reduced,
      character: character.value,
      map: map.value,
      weather: weather.value,
      snowAt: snowAt.value,
      camera: f.protected ? f.camera : (override.value.camera ?? f.camera),
    })
  } catch {
    stage?.dispose()
    stage = undefined
    ready.value = false
  }
  if (sound.value) {
    audio.frame(f, v ? 'virtual-' + sequence : f.eventKey)
    const minute = Math.floor(now / 60000).toString()
    if (f.t < -120000 && second(now) % 60 === 12 && lastTrack !== minute) {
      lastTrack = minute
      audio.effect('train')
    }
  }
}
async function init() {
  const { createStage } = await import('@yozora/renderer')
  if (cancelled || !sky.value) return
  stage = createStage()
  await stage.init(sky.value)
  stage.setQuality(p.quality)
  resize()
  await load()
}
let previous: Scene | undefined
async function load() {
  const next = scene.value
  if (!stage) return
  try {
    await stage.loadScene(next, screenPortrait.value, site.value.assets, plate.value)
    if (scene.value === next) {
      stage.render({
        ...frame.value,
        character: character.value,
        map: map.value,
        weather: weather.value,
        reduced: p.reduced,
      })
      ready.value = true
      previous = next
      audio.scene(next)
    }
  } catch {
    if (previous && next !== previous) p.scene = previous
    notify(t('unsupported'))
  }
}
watch(
  [
    scene,
    screenPortrait,
    () => site.value.assetRev,
    () => site.value.assets?.[scene.value + (screenPortrait.value ? '-mobile' : '')],
    () => site.value.assets?.[scene.value === 'winter' ? 'girl' : 'girl-coast'],
  ],
  () => void load(),
)
watch(
  () => p.quality,
  (q) => stage?.setQuality(q),
)
watch(
  () => p.gains,
  (values) => {
    for (const name of Object.keys(values) as Array<keyof typeof values>) audio.setGain(name, values[name])
  },
  { deep: true, immediate: true },
)
function resize() {
  screenPortrait.value = innerHeight > innerWidth
  stage?.resize(innerWidth, innerHeight, devicePixelRatio)
}
let loadedMusic = '',
  localFile = false
function setLocal(value: boolean) {
  localFile = value
  loadedMusic = ''
  syncMusic()
}
function syncMusic() {
  const path = site.value.assets?.music || ''
  if (!localFile && sound.value && loadedMusic !== path) {
    loadedMusic = path
    void audio.music(path || null)
  }
}
watch(() => site.value.assets?.music, syncMusic)
async function toggleSound() {
  soundHint.value = false
  if (sound.value) {
    audio.mute(true)
    sound.value = false
    return
  }
  try {
    audio.mute(false)
    sound.value = await audio.unlock()
    if (!sound.value) notify(t('unsupported'))
    syncMusic()
  } catch {
    notify(t('unsupported'))
  }
}
async function fullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    notify(t('unsupported'))
  }
}
function wake() {
  idle.value = false
  clearTimeout(idleTimer)
  if (!embedded)
    idleTimer = window.setTimeout(() => {
      if (!panel.value && !map.value && !document.querySelector('button:focus-visible')) idle.value = true
    }, 5000)
}
function notify(message: string) {
  toast.value = message
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => (toast.value = ''), 3300)
}
const awake = ref(false),
  tilt = ref(false)
let lock: WakeLockSentinel | undefined
async function toggleLock() {
  try {
    if (awake.value) {
      await lock?.release()
      awake.value = false
    } else {
      lock = await navigator.wakeLock.request('screen')
      awake.value = true
      lock.onrelease = () => (awake.value = false)
    }
  } catch {
    notify(t('unsupported'))
  }
}
function orientation(e: DeviceOrientationEvent) {
  if (tilt.value && !p.reduced)
    stage?.pointer(
      Math.min(1, Math.max(0, 0.5 + (e.gamma ?? 0) / 50)),
      Math.min(1, Math.max(0, 0.5 + ((e.beta ?? 45) - 45) / 50)),
    )
}
async function toggleTilt() {
  if (tilt.value) {
    tilt.value = false
    stage?.pointer(0.5, 0.5)
    return
  }
  try {
    const sensor = DeviceOrientationEvent as typeof DeviceOrientationEvent & {
      requestPermission?: () => Promise<string>
    }
    if (!sensor.requestPermission || (await sensor.requestPermission()) === 'granted') {
      tilt.value = true
      window.addEventListener('deviceorientation', orientation, { signal })
    } else notify(t('unsupported'))
  } catch {
    notify(t('unsupported'))
  }
}
function posted(post: Post) {
  panel.value = ''
  if (post.state === 'approved') {
    if (post.kind === 'wish') selected.value = post.id
    else meteor()
  }
  notify(t(post.state === 'approved' ? 'sent' : 'pending'))
  wake()
}
async function action(post: Post, task: 'like' | 'remove' | 'report') {
  try {
    await bus.action(post, task)
    if (task === 'report') {
      notice.value = t('reported')
      notify(t('reported'))
    }
  } catch {
    notice.value = t('busy')
    notify(t('busy'))
  }
}
function open(name: Panel) {
  if (embedded) return
  notice.value = ''
  if (name === 'history') void bus.posts('blessing').catch(() => (notice.value = t('offline')))
  if (name === 'wish' && !map.value) {
    map.value = true
    void bus.posts('wish').catch(() => notify(t('offline')))
  } else panel.value = name
  wake()
}
function closeMap() {
  map.value = false
  selected.value = ''
  wake()
  void nextTick(() => document.querySelector<HTMLButtonElement>('[data-wishes]')?.focus())
}
let press: { x: number; y: number; ms: number; id: number } | undefined
function pressStart(e: PointerEvent) {
  if (e.button !== 0 || panel.value || map.value || frame.value.protected || e.clientY > innerHeight * 0.56)
    return
  press = { x: e.clientX, y: e.clientY, ms: performance.now(), id: e.pointerId }
}
function pointerMove(e: PointerEvent) {
  wake()
  if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 12) press = undefined
  if (!p.reduced) stage?.pointer(e.clientX / innerWidth, e.clientY / innerHeight)
}
function launch(e: PointerEvent) {
  if (!press || e.pointerId !== press.id) return
  const power = 0.42 + 0.58 * Math.min(1, Math.max(0, (performance.now() - press.ms - 300) / 1200))
  press = undefined
  if (!site.value.features.fireworks || frame.value.protected || !site.value.features.interaction) return
  const id = uid(),
    now = virtual.value?.now() ?? clock.now()
  const fw = {
    power,
    x: e.clientX / innerWidth,
    y: e.clientY / innerHeight,
    shape: p.shape,
    color: p.color,
    seed: seedFor(id),
  }
  stage?.fire(fw, now)
  if (sound.value) audio.effect('firework')
  if (channel.value) {
    echoed.add(id)
    later(() => echoed.delete(id), 5000)
    bus.fire(fw, id)
  }
}
function meteor() {
  if (p.extras && !frame.value.protected && !p.reduced) stage?.meteor(virtual.value?.now() ?? clock.now())
}
let keys = ''
function keydown(e: KeyboardEvent) {
  wake()
  if (!panel.value && !map.value && !frame.value.protected && !p.reduced && p.extras) {
    keys = (keys + (e.key.startsWith('Arrow') ? e.key.slice(5, 6) : e.key.toLowerCase())).slice(-10)
    if (keys === 'UUDDLRLRba')
      stage?.fire(
        { shape: 'star', color: 'pixel', x: 0.48, y: 0.18, power: 0.88, seed: seedFor(frame.value.eventKey) },
        virtual.value?.now() ?? clock.now(),
      )
  }
  if (e.key === 'Escape' && !panel.value) {
    if (map.value) closeMap()
    else if (virtual.value && !embedded) simulate(null)
  }
}
onMounted(() => {
  clock.start()
  if (!visitor && frame.value.t < -60000 && !embedded && !args.has('rehearse') && !p.reduced) {
    intro.value = true
    later(() => (intro.value = false), 780)
  }
  save('visited', true)
  window.addEventListener('resize', resize, { signal })
  window.addEventListener('keydown', keydown, { signal })
  window.addEventListener('pointermove', pointerMove, { signal })
  window.addEventListener('pointerdown', wake, { signal })
  window.addEventListener('focusin', wake, { signal })
  window.addEventListener('online', () => (offline.value = false), { signal })
  window.addEventListener('offline', () => (offline.value = true), { signal })
  document.addEventListener('fullscreenchange', () => (full.value = !!document.fullscreenElement), { signal })
  window.addEventListener('message', postMessageReceived, { signal })
  if (embedded) parent.postMessage({ type: 'yozora.ready' }, location.origin)
  else
    void bus.bootstrap().then(() => {
      if (!settled && !virtual.value) {
        runner.reset()
        settled = true
      }
    })
  if (args.has('rehearse')) simulate(args.get('rehearse') === '12' ? -12000 : -60000)
  if (import.meta.env.MODE === 'test') {
    Object.assign(window, {
      yozoraTest: {
        seek: (ms: number, playing = false) => simulate(ms, playing),
        live: () => simulate(null),
        now: () => frame.value,
      },
    })
  }
  void init().catch(() => (ready.value = false))
  draw()
  wake()
})
onBeforeUnmount(() => {
  cancelled = true
  void lock?.release()
  controller.abort()
  cancelAnimationFrame(raf)
  clearTimeout(idleTimer)
  clearTimeout(toastTimer)
  for (const timer of timeouts) clearTimeout(timer)
  bus.dispose()
  clock.dispose()
  audio.dispose()
  stage?.dispose()
})
</script>
<template>
  <main
    class="sky"
    :class="{ reduced: p.reduced, projection: p.projection, embed: embedded }"
    :data-phase="frame.phase"
    :data-ready="ready"
    :data-scene="scene"
  >
    <img
      v-if="!ready"
      ref="plate"
      class="base"
      alt=""
      crossorigin="anonymous"
      decoding="async"
      fetchpriority="high"
      :src="'/art/' + scene + (screenPortrait ? '-mobile' : '') + '.webp'"
    />
    <canvas
      ref="sky"
      class="world"
      @pointerdown="pressStart"
      @pointerup="launch"
      @pointercancel="press = undefined"
      @pointerleave="press = undefined"
      @contextmenu.prevent
    ></canvas>
    <div class="veil"></div>
    <svg
      v-if="
        showControl &&
        p.extras &&
        !embedded &&
        scene === 'winter' &&
        (day === '12-24' || day === '12-25') &&
        frame.t < -120000
      "
      aria-hidden="true"
      class="festive"
      viewBox="0 0 90 62"
    >
      <path d="M 0 3 Q 45 45 90 1" fill="none" stroke="#f3c073" stroke-opacity=".38" stroke-width=".9" />
      <g
        v-for="(x, i) in [9, 25, 45, 65, 81]"
        :key="x"
        :transform="'translate(' + x + ' ' + (i === 0 || i === 4 ? 10 : i === 2 ? 24 : 20) + ')'"
        :style="{ '--delay': -i * 0.76 + 's' }"
      >
        <path d="M0 0V9" stroke="#ffd795" stroke-width=".7" />
        <path v-if="i === 2" fill="#fff1b8" d="M0 7 2 14 9 16 2 18 0 25 -2 18 -9 16 -2 14 Z" />
        <circle v-else cy="11" r="2.6" :fill="i % 2 ? '#ffbc92' : '#bedfff'" />
      </g>
    </svg>
    <template v-if="showControl && !embedded && frame.t < -120000">
      <button v-if="character" class="companion" :aria-label="t('character')" @click="greet"></button>
      <div v-if="talking && character" class="speech" role="status">{{ talking }}</div>
      <svg v-if="secretSky" class="hidden-stars" viewBox="0 0 240 80" aria-hidden="true">
        <path
          d="M8 25 49 12 88 15 117 34 152 71 210 62 226 25 117 34"
          stroke="currentColor"
          fill="none"
          stroke-width=".8"
        />
        <circle
          v-for="([x, y], i) in [
            [8, 25],
            [49, 12],
            [88, 15],
            [117, 34],
            [152, 71],
            [210, 62],
            [226, 25],
          ]"
          :key="i"
          :cx="x"
          :cy="y"
          r="3"
          fill="currentColor"
        />
      </svg>
      <span v-if="soundHint" class="hint">{{ t('hear') }}</span>
    </template>
    <ClockFace
      v-if="!map"
      :event="event"
      :frame="frame"
      :fallback="!ready"
      :caption="caption"
      @replay="simulate(-60000)"
    />
    <div v-if="showControl" class="hud" :class="{ idle: idle && !panel }" :inert="embedded">
      <Controls
        :scene="scene"
        :audio="sound"
        :full="full"
        :online="online"
        :offline="offline"
        :stamp="stamp"
        :show-wishes="site.features.wishes"
        @meteor="discover"
        @open="open"
        @switch="p.scene = scene === 'winter' ? 'coast' : 'winter'"
        @sound="toggleSound"
        @full="fullscreen"
      />
    </div>
    <div v-if="!frame.protected && !map && visible && !p.reduced" class="messages">
      <span
        v-for="(post, index) in effects"
        :key="post.id"
        :class="{ reverse: post.trajectory === 'right' }"
        :style="{ top: 11 + index * 12 + '%' }"
        >{{ post.body }}</span
      >
      <strong v-if="override.pin">{{ override.pin.body }}</strong>
    </div>
    <div v-if="virtual && !embedded" class="preview">
      <button @click="simulate(null)">{{ t('preview') }} <X /></button>
    </div>
    <div v-if="intro" class="intro">✧ &nbsp; Yozora</div>
    <p v-if="toast" class="toast" role="status">{{ toast }}</p>
    <WishMap
      v-if="map"
      :bus="bus"
      :zone="zone"
      :disabled="!channel || !bus.connected.value"
      :selected="selected"
      @action="action"
      @close="closeMap"
      @compose="open('wish')"
      @notice="notify"
    />
    <Sheet
      v-if="panel"
      :key="panel"
      :heading="t(panel)"
      :back="!['settings', 'wish', 'blessing'].includes(panel)"
      @return="open(panel === 'history' ? 'blessing' : 'settings')"
      @close="open('')"
    >
      <Options
        v-if="panel === 'settings'"
        :scene="scene"
        :weather="weather"
        :stamp="stamp"
        :zone="zone"
        :diagnostics="clock.diagnostics()"
        :character="character"
        :awake="awake"
        :tilt="tilt"
        @wake="toggleLock"
        @gyro="toggleTilt"
        @open="open"
        @full="fullscreen"
        @rehearse="simulate(-12000)"
      />
      <template v-if="panel === 'scene'">
        <div class="grid2">
          <button
            v-for="name in ['winter', 'coast'] as const"
            :key="name"
            class="scene-btn"
            :aria-pressed="scene === name"
            @click="p.scene = name"
          >
            <img :src="'/art/' + name + '.webp'" alt="" /><span>{{ t(name) }}</span>
          </button>
        </div>
        <div class="tabs">
          <button
            v-for="w in ['clear', 'snow', 'rain'] as const"
            :key="w"
            :aria-pressed="weather === w"
            @click="p.weather = w"
          >
            {{ t(w) }}
          </button>
        </div>
        <label
          >{{ t('character') }}<input :checked="character" type="checkbox" @change="p[scene] = !character"
        /></label>
      </template>
      <Composer
        v-if="panel === 'wish' || panel === 'blessing'"
        :bus="bus"
        :kind="panel"
        :blocked="!channel"
        @posted="posted"
        @history="open('history')"
      />
      <template v-if="panel === 'history'">
        <PostRow
          v-for="row in bus.pages.blessing.items"
          :key="row.id"
          :post="row"
          :zone="zone"
          :disabled="!channel"
          @action="action"
        />
        <button
          v-if="bus.pages.blessing.nextCursor"
          @click="bus.posts('blessing', true).catch(() => (notice = t('offline')))"
        >
          {{ t('more') }}
        </button>
        <button v-else-if="!bus.pages.blessing.total" @click="open('blessing')">{{ t('blessing') }}</button>
      </template>
      <SoundPanel
        v-if="panel === 'sound'"
        :audio="audio"
        :enabled="sound"
        @local="setLocal"
        @toggle="toggleSound"
        @notify="(v) => (notice = v)"
      />
      <PackPanel v-if="panel === 'pack'" :scene="scene" :assets="site.assets" />
      <SharePanel
        v-if="panel === 'share' && sky"
        :canvas="sky"
        :scene="scene"
        :assets="site.assets"
        :url="site.baseUrl || ''"
        :frame="{ ...frame, weather, character, reduced: p.reduced, map: false }"
      />
      <MemoryPanel v-if="panel === 'memory'" :year="frame.year - 1" @saved="(v) => (privateNotes = v)" />
      <span v-if="notice" class="notice" role="status">{{ notice }}</span>
    </Sheet>
  </main>
</template>
