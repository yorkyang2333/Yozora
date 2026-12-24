import { proxy, ref, subscribe } from 'valtio/vanilla'
import { createClock, snapshot, VirtualClock, wallDateTime } from '@yozora/clock'
import { ShowRunner, seedFor, type ShowFrame } from '@yozora/show'
import type { Firework, Post, Scene, Stage, Weather } from '@yozora/contracts'
import { createAudio } from '@yozora/audio'
import { embedded, locale, t, isStatic, read, save, setLanguage } from '../locales'
import { preferences as p, type Panel } from './preferences'
import { createConnection, uid, type Envelope, type LiveCue } from './live'
import { memories, type Memories } from '../offline/memories'
import { appearance, localHour, chargedPower, phaseOpacity, sceneImage } from './presentation'

export type Session = ReturnType<typeof startSession>
type Override = { scene?: Scene; weather?: Weather; camera?: number; pin?: Post }

/** One lifetime for the canvas, network, audio and show clock. React observes discrete state only. */
export function startSession(canvas: HTMLCanvasElement, plate: HTMLImageElement, host: HTMLElement) {
  const clock = createClock({ offline: isStatic }),
    runner = new ShowRunner(),
    audio = createAudio()
  const visitor = read('visited', false)
  const bus = createConnection(receive)
  const data = bus.state
  const args = new URLSearchParams(location.search)
  let virtual: VirtualClock | undefined
  let sequence = 0
  const zone = () => p.zone || data.settings.event.zone
  const liveSnapshot = () => snapshot(clock.now(), data.settings.event, zone())
  const initial = runner.frame(liveSnapshot(), data.settings.script, data.settings.event.scriptRev)
  const ui = proxy({
    panel: '' as Panel,
    map: false,
    ready: false,
    toast: '',
    idle: false,
    full: false,
    sound: false,
    offline: !navigator.onLine,
    intro: false,
    width: innerWidth,
    height: innerHeight,
    portrait: innerHeight > innerWidth,
    frame: ref(initial),
    preview: false,
    selected: '',
    notice: '',
    privateNotes: {} as Memories,
    override: {} as Override,
    effects: [] as Post[],
    talking: '',
    soundHint: false,
    secretSky: false,
    awake: false,
    tilt: false,
    hour: localHour(initial.now, zone()),
    charge: null as { x: number; y: number } | null,
    lightGlass: false,
  })
  const scene = () => ui.override.scene || p.scene || data.settings.defaults.scene
  const weather = () =>
    ui.override.weather ||
    p.weather ||
    (scene() === 'coast' && data.settings.defaults.scene !== 'coast'
      ? 'clear'
      : data.settings.defaults.weather)
  const person = () =>
    appearance(
      p,
      scene(),
      data.settings.defaults.character,
      data.settings.assets?.[scene() === 'winter' ? 'girl' : 'girl-coast'],
    )
  const channel = () => !embedded && !isStatic && !virtual && data.settings.features.interaction
  const visible = () => !p.projection && p.activity !== 'quiet'
  const day = () => wallDateTime(ui.frame.now, zone()).slice(5, 10)
  const nowMs = () => virtual?.now() ?? clock.now()
  const renderFrame = (f: ShowFrame) => {
    const { custom, visible } = person()
    return {
      ...f,
      hour: ui.hour,
      staticPortrait: !custom,
      character: custom && visible,
      weather: weather(),
      reduced: p.reduced,
      map: ui.map,
      camera: f.protected ? f.camera : (ui.override.camera ?? f.camera),
    }
  }
  let notesKey = ''
  function updateNotes() {
    const key = p.remember && !embedded ? String(ui.frame.year - 1) : ''
    if (notesKey === key) return
    notesKey = key
    ui.privateNotes = {}
    if (key)
      void memories(Number(key))
        .then((v) => {
          if (!cancelled && key === notesKey) ui.privateNotes = v
        })
        .catch(() => {})
  }
  function caption() {
    const f = ui.frame
    if (p.remember && !p.projection && !embedded && f.phase === 'memories') {
      const entries = Object.values(ui.privateNotes).filter(Boolean)
      if (entries.length) return entries[Math.floor((f.t + 30000) / 3800) % entries.length]!
    }
    const custom = f.active.find((c) => c.action === 'caption')
    if (custom) return String(custom.args.text)
    if (f.t >= -15000) return t('thanks')
    if (f.t >= -120000) return t('last')
    if (p.extras && day() === p.birthday) return t('celebrate')
    return t(day() === '12-25' ? 'holiday' : f.days > 30 ? 'snowline' : 'thanks')
  }
  let greeting = 0
  function greet() {
    const token = ++greeting
    ui.talking = t(
      p.extras && day() === p.birthday
        ? 'celebrate'
        : day() === '12-25'
          ? 'holiday'
          : weather() === 'snow'
            ? 'snowTouch'
            : weather() === 'rain'
              ? 'rainy'
              : scene() === 'coast'
                ? 'waves'
                : ui.hour < 7
                  ? 'morning'
                  : ui.hour < 18
                    ? 'air'
                    : 'night',
    )
    later(() => {
      if (token === greeting) ui.talking = ''
    }, 4300)
  }
  let taps: number[] = []
  function discover() {
    if (!p.extras || p.reduced || ui.frame.protected) return
    meteor()
    const now = nowMs()
    taps = taps.filter((ms) => now - ms < 2000)
    taps.push(now)
    if (taps.length === 3) {
      ui.secretSky = true
      taps = []
      later(() => (ui.secretSky = false), 6000)
    }
  }
  let birthdaySeen = ''
  function birthday(now: number) {
    if (
      !ui.ready ||
      !p.extras ||
      p.reduced ||
      p.projection ||
      ui.panel ||
      ui.map ||
      virtual ||
      embedded ||
      !p.birthday ||
      day() !== p.birthday ||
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
          seed: seedFor(ui.frame.eventKey, index, 'birthday'),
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
    if (virtual) return
    if (e.type === 'snapshot') {
      // The new connection's snapshot replaces, rather than appends to, pending live cues.
      cues = []
      return
    }
    if (!embedded && (e.type === 'cue' || e.type === 'firework') && e.eventKey !== ui.frame.eventKey) return
    if (e.type === 'post.add') {
      const item = e.payload as Post
      if (item.kind === 'blessing' && queued.length < 12 && !ui.frame.protected && visible())
        queued.push(item)
    }
    if (e.type === 'post.remove') {
      const id = (e.payload as Post).id
      ui.effects = ui.effects.filter((p) => p.id !== id)
      const i = queued.findIndex((p) => p.id === id)
      if (i >= 0) queued.splice(i, 1)
      cues = cues.filter((c) => (c.payload as LiveCue).payload?.id !== id)
      if (ui.override.pin?.id === id) delete ui.override.pin
    }
    if (e.type === 'firework' && visible() && !ui.frame.protected && channel()) {
      const f = e.payload as Firework
      if (!f.clientId || !echoed.delete(f.clientId)) stage?.fire(f, e.executeAtMs)
    }
    if (e.type === 'cue' && p.follow && !cues.some((c) => c.id === e.id)) cues.push(e)
  }
  let cueKey = ''
  const fired = new Set<string>()
  function live(now: number) {
    if (!p.follow || virtual) cues = []
    cues = cues.filter((c) => c.expiresAtMs >= now)
    const active = cues.filter((c) => c.executeAtMs <= now)
    const id = active.map((c) => c.id).join(',')
    if (cueKey !== id) {
      cueKey = id
      const next: Override = {}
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
      ui.override = next
      refreshSettings()
    }
    const lively = p.activity === 'lively'
    if (
      queued.length &&
      visible() &&
      !ui.map &&
      now - lastMessage > (lively ? 3000 : 8000) &&
      ui.effects.length < (lively ? 4 : 2)
    ) {
      const row = queued.shift()!
      lastMessage = now
      ui.effects.push(row)
      stage?.meteor(now)
      later(() => (ui.effects = ui.effects.filter((p) => p.id !== row.id)), 10500)
    }
  }
  function simulate(ms: number | null, play = true) {
    runner.reset()
    sequence++
    fired.clear()
    cues = []
    queued.length = 0
    ui.effects = []
    ui.override = {}
    refreshSettings()
    cueKey = ''
    if (ms === null) {
      virtual = undefined
      if (!embedded) {
        history.replaceState(null, '', location.pathname)
        void clock.sync()
      }
    } else {
      virtual = new VirtualClock(liveSnapshot().targetMs, ms, play)
    }
    ui.preview = !!virtual
    changedPlayhead = true
    cancelPress()
    ui.panel = ''
    ui.map = false
    wake()
  }
  function postMessageReceived(e: MessageEvent) {
    if (!embedded || e.origin !== location.origin || e.source !== parent || !e.data) return
    const d = e.data
    if (d.type === 'yozora.preview') {
      if (d.locale) setLanguage(d.locale)
      if (d.settings) bus.configure(d.settings)
      if (d.t === null || Number.isFinite(d.t)) simulate(d.t, d.playing)
    }
    if (d.type === 'yozora.cue') receive({ ...d, id: uid(), type: 'cue', payload: d.cue })
  }
  function second(now: number) {
    return Math.floor(now / 1000)
  }
  let changedPlayhead = true
  let currentSecond = 0,
    channelKey = '',
    lastTrack = '',
    settled = false
  function draw() {
    raf = requestAnimationFrame(draw)
    if (document.hidden) return
    const v = virtual
    const now = v ? v.now() : clock.now()
    if (v && embedded && now - v.targetMs >= 60000 && v.playing) {
      v.pause()
      v.seek(60000)
    }
    const snap = snapshot(v && !v.playing ? v.now() : now, data.settings.event, zone())
    if (v && snap.t >= 65000 && !embedded) {
      simulate(null)
      return
    }
    const f = runner.frame(snap, data.settings.script, data.settings.event.scriptRev)
    const key = zone() + f.eventKey + sequence
    if (key !== channelKey) {
      if (channelKey) {
        cues = []
        if (cueKey) {
          cueKey = ''
          ui.override = {}
          refreshSettings()
        }
        fired.clear()
      }
      channelKey = key
      clock.setTarget(snap.targetMs)
      bus.subscribe(snap.eventKey, snap.zone, !!v)
    }
    const old = ui.frame
    if (
      changedPlayhead ||
      currentSecond !== second(now) ||
      old.phase !== f.phase ||
      old.remainingSeconds !== f.remainingSeconds ||
      old.zone !== f.zone ||
      old.eventKey !== f.eventKey ||
      old.active[0]?.id !== f.active[0]?.id
    ) {
      currentSecond = second(now)
      changedPlayhead = false
      ui.frame = ref(f)
      ui.hour = localHour(f.now, zone())
      updateNotes()
      if (f.protected && !old.protected) {
        ui.panel = ''
        ui.map = false
        cancelPress()
        ui.talking = ''
        queued.length = 0
        ui.effects = []
      }
      if (!f.protected && old.protected) wake()
    }
    if (!f.protected) live(now)
    if (f.t < -120000 && p.birthday) birthday(now)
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
    if (f.phase === 'farewell' || f.happy) host.style.setProperty('--show-opacity', String(phaseOpacity(f.t)))
    try {
      stage?.render(renderFrame(f))
    } catch {
      stage?.dispose()
      stage = undefined
      ui.ready = false
    }
    if (ui.sound) {
      audio.frame(f, v ? 'virtual-' + sequence : f.eventKey)
      const minute = Math.floor(now / 60000).toString()
      if (f.t < -120000 && second(now) % 60 === 12 && lastTrack !== minute) {
        lastTrack = minute
        audio.effect('train')
      }
    }
  }

  let previous: Scene | undefined,
    loadEpoch = 0,
    lastSceneKey = '',
    lastQuality = '',
    ambientKey = ''
  const stops: (() => void)[] = []
  function refreshSettings() {
    if (cancelled) return
    updateNotes()
    const next = scene(),
      assets = data.settings.assets,
      portrait = ui.portrait
    const sk = [
      next,
      portrait,
      person().custom,
      data.settings.assetRev,
      assets?.[next + (portrait ? '-mobile' : '')],
      assets?.[next === 'winter' ? 'girl' : 'girl-coast'],
    ].join(':')
    if (lastSceneKey !== sk) {
      lastSceneKey = sk
      ui.talking = ''
      if (stage) void load()
    }
    const gains = JSON.stringify(p.gains)
    if (gains !== ambientKey) {
      ambientKey = gains
      for (const k of Object.keys(p.gains) as (keyof typeof p.gains)[]) audio.setGain(k, p.gains[k])
    }
    if (lastQuality !== p.quality) {
      lastQuality = p.quality
      stage?.setQuality(p.quality)
    }
    if (p.reduced && ui.tilt) {
      ui.tilt = false
      stage?.pointer(0.5, 0.5)
    }
    if (data.settings.defaults.sound && !visitor && !ui.sound && !embedded && !hinted) {
      hinted = true
      ui.soundHint = true
      later(() => {
        ui.soundHint = false
      }, 5000)
    }
    syncMusic()
  }
  let hinted = false
  function resize() {
    ui.width = innerWidth
    ui.height = innerHeight
    ui.portrait = innerHeight > innerWidth
    stage?.resize(innerWidth, innerHeight, devicePixelRatio)
    refreshSettings()
  }
  // On software rasterizers a second WebGL context for glass competes with the scene.
  let software = false
  function refreshGlass() {
    ui.lightGlass = software || canvas.dataset.post === 'off' || canvas.dataset.renderer === 'canvas2d'
  }
  async function init() {
    const { createStage } = await import('@yozora/renderer')
    if (cancelled) return
    stage = createStage()
    await stage.init(canvas)
    if (cancelled) return
    if (canvas.dataset.renderer === 'webgl2') {
      const gl = canvas.getContext('webgl2')
      const info = gl?.getExtension('WEBGL_debug_renderer_info')
      software = !!(
        gl &&
        info &&
        /SwiftShader|llvmpipe|software rasterizer/i.test(
          String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)),
        )
      )
    }
    refreshGlass()
    stage.setQuality(p.quality)
    stage.resize(innerWidth, innerHeight, devicePixelRatio)
    await load()
  }
  async function load() {
    const ticket = ++loadEpoch,
      next = scene(),
      current = stage
    if (!current) return
    try {
      await current.loadScene(next, ui.portrait, data.settings.assets, plate, {
        hour: ui.hour,
        staticPortrait: !person().custom,
      })
      if (ticket !== loadEpoch || cancelled || scene() !== next) return
      if (!ui.ready) {
        current.render(renderFrame(ui.frame))
        wake()
      }
      ui.ready = true
      previous = next
      audio.scene(next)
    } catch {
      if (ticket !== loadEpoch || cancelled) return
      if (previous && previous !== next) p.scene = previous
      notify(t('unsupported'))
    }
  }
  let loadedMusic = '',
    localFile = false
  function setLocal(value: boolean) {
    localFile = value
    loadedMusic = ''
    syncMusic()
  }
  function syncMusic() {
    const path = data.settings.assets?.music || ''
    if (!localFile && ui.sound && loadedMusic !== path) {
      loadedMusic = path
      void audio.music(path || null)
    }
  }
  async function toggleSound() {
    ui.soundHint = false
    if (ui.sound) {
      audio.mute(true)
      ui.sound = false
      return
    }
    try {
      audio.mute(false)
      ui.sound = await audio.unlock()
      if (!ui.sound) notify(t('unsupported'))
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
    ui.idle = false
    clearTimeout(idleTimer)
    if (!embedded)
      idleTimer = window.setTimeout(() => {
        if (!ui.panel && !ui.map && !document.querySelector('button:focus-visible')) ui.idle = true
      }, 5000)
  }
  function notify(message: string) {
    ui.toast = message
    clearTimeout(toastTimer)
    toastTimer = window.setTimeout(() => (ui.toast = ''), 3300)
  }
  let lock: WakeLockSentinel | undefined
  async function toggleLock() {
    try {
      if (ui.awake) {
        await lock?.release()
        ui.awake = false
      } else {
        lock = await navigator.wakeLock.request('screen')
        ui.awake = true
        lock.onrelease = () => (ui.awake = false)
      }
    } catch {
      notify(t('unsupported'))
    }
  }
  function orientation(e: DeviceOrientationEvent) {
    if (ui.tilt && !p.reduced)
      stage?.pointer(
        Math.min(1, Math.max(0, 0.5 + (e.gamma ?? 0) / 50)),
        Math.min(1, Math.max(0, 0.5 + ((e.beta ?? 45) - 45) / 50)),
      )
  }
  async function toggleTilt() {
    if (ui.tilt) {
      ui.tilt = false
      stage?.pointer(0.5, 0.5)
      return
    }
    try {
      const sensor = DeviceOrientationEvent as typeof DeviceOrientationEvent & {
        requestPermission?: () => Promise<string>
      }
      if (!sensor.requestPermission || (await sensor.requestPermission()) === 'granted') {
        ui.tilt = true
        window.addEventListener('deviceorientation', orientation, { signal })
      } else notify(t('unsupported'))
    } catch {
      notify(t('unsupported'))
    }
  }
  function posted(post: Post) {
    ui.panel = ''
    if (post.state === 'approved') {
      if (post.kind === 'wish') ui.selected = post.id
      else meteor()
    }
    notify(t(post.state === 'approved' ? 'sent' : 'pending'))
    wake()
  }
  async function action(post: Post, task: 'like' | 'remove' | 'report') {
    try {
      await bus.action(post, task)
      if (task === 'report') {
        ui.notice = t('reported')
        notify(t('reported'))
      }
    } catch {
      ui.notice = t('busy')
      notify(t('busy'))
    }
  }
  function open(name: Panel) {
    if (embedded) return
    ui.talking = ''
    cancelPress()
    ui.notice = ''
    if (name === 'history') void bus.posts('blessing').catch(() => (ui.notice = t('offline')))
    if (name === 'wish' && !ui.map) {
      ui.map = true
      void bus.posts('wish').catch(() => notify(t('offline')))
    } else ui.panel = name
    wake()
  }
  function closeMap() {
    ui.map = false
    ui.selected = ''
    wake()
    later(() => document.querySelector<HTMLButtonElement>('[data-wishes]')?.focus(), 0)
  }
  function cancelPress() {
    press = undefined
    ui.charge = null
  }
  let press: { x: number; y: number; ms: number; id: number } | undefined
  function pressStart(e: PointerEvent) {
    if (ui.idle) return
    if (
      e.button !== 0 ||
      embedded ||
      !e.isPrimary ||
      !data.settings.features.fireworks ||
      !data.settings.features.interaction ||
      ui.panel ||
      ui.map ||
      ui.frame.protected ||
      e.clientY > innerHeight * 0.56
    )
      return
    press = { x: e.clientX, y: e.clientY, ms: nowMs(), id: e.pointerId }
    if (!p.reduced) ui.charge = { x: e.clientX, y: e.clientY }
  }
  function pointerMove(e: PointerEvent) {
    wake()
    if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 12) cancelPress()
    if (!p.reduced) stage?.pointer(e.clientX / innerWidth, e.clientY / innerHeight)
  }
  function launch(e: PointerEvent) {
    if (!press || e.pointerId !== press.id) return
    const power = chargedPower(nowMs() - press.ms)
    cancelPress()
    if (!data.settings.features.fireworks || ui.frame.protected || !data.settings.features.interaction) return
    const id = uid(),
      now = virtual?.now() ?? clock.now()
    const fw = {
      power,
      x: e.clientX / innerWidth,
      y: e.clientY / innerHeight,
      shape: p.shape,
      color: p.color,
      seed: seedFor(id),
    }
    stage?.fire(fw, now)
    if (ui.sound) audio.effect('firework')
    if (channel()) {
      echoed.add(id)
      later(() => echoed.delete(id), 5000)
      bus.fire(fw, id)
    }
  }
  function meteor() {
    if (p.extras && !ui.frame.protected && !p.reduced) stage?.meteor(virtual?.now() ?? clock.now())
  }
  let keys = ''
  function keydown(e: KeyboardEvent) {
    wake()
    if (!ui.panel && !ui.map && !ui.frame.protected && !p.reduced && p.extras) {
      keys = (keys + (e.key.startsWith('Arrow') ? e.key.slice(5, 6) : e.key.toLowerCase())).slice(-10)
      if (keys === 'UUDDLRLRba')
        stage?.fire(
          { shape: 'star', color: 'pixel', x: 0.48, y: 0.18, power: 0.88, seed: seedFor(ui.frame.eventKey) },
          virtual?.now() ?? clock.now(),
        )
    }
    if (!e.defaultPrevented && e.key === 'Escape' && !ui.panel) {
      if (ui.map) closeMap()
      else if (virtual && !embedded) simulate(null)
    }
  }
  function mount() {
    setLanguage(locale.current)
    plate.src = sceneImage(scene(), ui.portrait, ui.hour >= 6.25 && ui.hour < 17.75)
    const observer = new MutationObserver(refreshGlass)
    observer.observe(canvas, { attributes: true, attributeFilter: ['data-post', 'data-renderer'] })
    stops.push(
      () => observer.disconnect(),
      subscribe(p, () => {
        save('preferences', p)
        refreshSettings()
      }),
      subscribe(data, refreshSettings),
      subscribe(locale, () => {
        ui.talking = ''
      }),
    )
    canvas.addEventListener('pointerdown', pressStart, { signal })
    canvas.addEventListener('pointerup', launch, { signal })
    canvas.addEventListener('pointerleave', cancelPress, { signal })
    canvas.addEventListener('pointercancel', cancelPress, { signal })
    canvas.addEventListener('contextmenu', (e) => e.preventDefault(), { signal })
    window.addEventListener('blur', cancelPress, { signal })
    refreshSettings()
    clock.start()

    if (!visitor && ui.frame.t < -60000 && !embedded && !args.has('rehearse') && !p.reduced) {
      ui.intro = true
      later(() => (ui.intro = false), 780)
    }
    save('visited', true)
    window.addEventListener('resize', resize, { signal })
    window.addEventListener('keydown', keydown, { signal })
    window.addEventListener('pointermove', pointerMove, { signal })
    window.addEventListener('pointerdown', wake, { signal })
    window.addEventListener('focusin', wake, { signal })
    window.addEventListener('online', () => (ui.offline = false), { signal })
    window.addEventListener('offline', () => (ui.offline = true), { signal })
    document.addEventListener('fullscreenchange', () => (ui.full = !!document.fullscreenElement), { signal })
    window.addEventListener('message', postMessageReceived, { signal })
    if (embedded) parent.postMessage({ type: 'yozora.ready' }, location.origin)
    else
      void bus.bootstrap().then(() => {
        if (!settled && !virtual) {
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
          now: () => ui.frame,
        },
      })
    }
    void init().catch(() => (ui.ready = false))
    draw()
    wake()
  }
  function dispose() {
    cancelled = true
    for (const stop of stops) stop()
    if (import.meta.env.MODE === 'test') Reflect.deleteProperty(window, 'yozoraTest')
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
  }
  mount()
  return {
    ui,
    bus,
    clock,
    audio,
    canvas,
    scene,
    weather,
    person,
    zone,
    channel,
    visible,
    day,
    caption,
    renderFrame,
    open,
    closeMap,
    posted,
    action,
    simulate,
    greet,
    discover,
    toggleSound,
    fullscreen,
    toggleLock,
    toggleTilt,
    setLocal,
    notify,
    dispose,
  }
}
