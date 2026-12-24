import { useRef, useState, useSyncExternalStore } from 'react'
import { Camera, ChevronDown, Pin, X } from 'lucide-react'
import { snapshot } from '@yozora/clock'
import type { Post, Scene, Weather } from '@yozora/contracts'
import { useAdmin, useSiteTime } from './context'
import { canSendCue, scheduleCue } from './timeline'
import { ActionButton, Modal } from './ui'
import Preview from './Preview'

const operations = ['firework', 'meteor', 'pin', 'camera'] as const
type Operation = (typeof operations)[number]
type Cue =
  | { type: 'firework' | 'meteor'; payload: Record<string, never> }
  | { type: 'camera'; payload: { value: number } }
  | { type: 'pin'; payload: { id: string }; post: Post }
  | { type: 'scene'; payload: { scene: Scene } }
  | { type: 'weather'; payload: { weather: Weather } }

function previewPayload(cue: Cue, executeAtMs: number) {
  if (cue.type === 'pin') return cue.post
  if (cue.type === 'firework') {
    return { x: 0.5, y: 0.24, shape: 'willow', power: 1, color: 'gold', seed: executeAtMs % 2147483647 }
  }
  return cue.payload
}

export default function Director() {
  const {
    site,
    t,
    clock,
    api,
    owner,
    impact,
    audience,
    audienceNow,
    notify,
    confirm,
    time,
    run,
    busy,
    update,
    timeline,
  } = useAdmin()
  const iframe = useRef<HTMLIFrameElement>(null)
  const live = useSyncExternalStore(timeline.subscribe, timeline.isLive)
  const binding = useSyncExternalStore(timeline.subscribe, () => timeline.getState().binding)
  const [camera, setCamera] = useState(false)
  const [posts, setPosts] = useState<Post[]>()
  const [scene, setScene] = useState<{ value: Scene; until: number }>()
  const [weather, setWeather] = useState<{ value: Weather; until: number }>()
  const now = useSiteTime()
  const selectedScene = live ? (scene && scene.until > now ? scene.value : undefined) : binding.scene
  const selectedWeather = live
    ? weather && weather.until > now
      ? weather.value
      : undefined
    : binding.weather
  const interaction = site.features.interaction

  function broadcast(cue: Cue, label: string) {
    if (!timeline.isLive() || busy) return
    void run(() => prepare(cue, label))
  }

  async function prepare(cue: Cue, label: string, expired = false) {
    const origin = timeline.getState()
    const viewers = await audienceNow()
    if (!iframe.current || !timeline.isLive() || timeline.getState() !== origin) return
    const { type, payload } = cue
    const current = clock.now()
    const { zone, eventKey } = snapshot(current, site.event)
    const slot = scheduleCue(type, current)
    const { executeAtMs, expiresAtMs } = slot
    const info = [t('time') + ' · ' + time(executeAtMs, zone) + ' · ' + zone, audience(true, viewers)]
    if (expiresAtMs - executeAtMs === 60000) info.push(t('temporary'))
    if (expired) info.unshift(t('rescheduled'))
    confirm({
      title: label,
      message: info.join('\n'),
      yes: 'launch',
      async onApprove() {
        const status = canSendCue(timeline, slot, clock.now())
        if (status === 'private' || timeline.getState() !== origin) return
        if (status === 'expired') return prepare(cue, label, true)
        // A response to a previously authorized live cue must never enter a new rehearsal.
        await api.post('cues', { type, payload, eventKey, zone, ...slot })
        if (origin === timeline.getState()) {
          iframe.current?.contentWindow?.postMessage(
            {
              type: 'yozora.cue',
              cue: { type, payload: previewPayload(cue, executeAtMs) },
              ...slot,
            },
            location.origin,
          )
        }
        if (cue.type === 'camera') setCamera(!!cue.payload.value)
        if (cue.type === 'scene') setScene({ value: cue.payload.scene, until: expiresAtMs })
        if (cue.type === 'weather') setWeather({ value: cue.payload.weather, until: expiresAtMs })
        notify('scheduled')
      },
    })
  }

  function operate(type: Operation) {
    if (!timeline.isLive() || busy) return
    if (type === 'pin') {
      void run(async () => {
        const origin = timeline.getState()
        const data = await api.get<{ items: Post[] }>('posts?kind=blessing&limit=50')
        if (timeline.getState() === origin) setPosts(data.items ?? [])
      })
    } else if (type === 'camera') {
      broadcast({ type, payload: { value: camera ? 0 : 1 } }, t(type))
    } else {
      broadcast({ type, payload: {} }, t(type))
    }
  }
  function toggle() {
    if (!owner || !timeline.isLive() || busy) return
    const value = !interaction
    const origin = timeline.getState()
    void run(async () => {
      const viewers = await audienceNow()
      if (!iframe.current || timeline.getState() !== origin) return
      confirm({
        title: t(value ? 'enable' : 'disable') + ' · ' + t('interaction'),
        message: impact(viewers),
        yes: 'confirm',
        async onApprove() {
          if (timeline.getState() === origin)
            await update({ features: { ...site.features, interaction: value } })
        },
      })
    })
  }

  return (
    <div className="ya-director">
      <Preview frameRef={iframe} settings={site} timeline={timeline} />
      <section className="ya-controls ya-card" aria-labelledby="ya-controls-title">
        <h2 id="ya-controls-title">{t(live ? 'controls' : 'private')}</h2>
        <div className="ya-selects">
          <label>
            {t('scene')}
            <span>
              <select
                value={selectedScene ?? site.defaults.scene}
                disabled={busy}
                onChange={(event) => {
                  const scene = event.currentTarget.value as Scene
                  if (timeline.isLive())
                    broadcast({ type: 'scene', payload: { scene } }, t('scene') + ' · ' + t(scene))
                  else timeline.choose({ scene })
                }}
              >
                <option value="winter">{t('winter')}</option>
                <option value="coast">{t('coast')}</option>
              </select>
              <ChevronDown aria-hidden="true" />
            </span>
          </label>
          <label>
            {t('weather')}
            <span>
              <select
                value={selectedWeather ?? site.defaults.weather}
                disabled={busy}
                onChange={(event) => {
                  const weather = event.currentTarget.value as Weather
                  if (timeline.isLive())
                    broadcast({ type: 'weather', payload: { weather } }, t('weather') + ' · ' + t(weather))
                  else timeline.choose({ weather })
                }}
              >
                <option value="snow">{t('snow')}</option>
                <option value="clear">{t('clear')}</option>
                <option value="rain">{t('rain')}</option>
              </select>
              <ChevronDown aria-hidden="true" />
            </span>
          </label>
        </div>
        <div className="ya-pad">
          {operations.map((type) => (
            <ActionButton
              key={type}
              className="ya-cue"
              disabled={busy || !live}
              onClick={() => operate(type)}
              icon={<CueIcon type={type} />}
              iconPosition="start"
            >
              {t(type)}
            </ActionButton>
          ))}
        </div>
        <div className="ya-switch">
          {t('interaction')}
          <button
            role="switch"
            aria-label={t('interaction')}
            disabled={!owner || busy || !live}
            aria-checked={interaction}
            onClick={toggle}
          >
            <span />
          </button>
        </div>
        <ActionButton asChild>
          <a href="/?rehearse=1" target="_blank" rel="noopener">
            {t('previewFull')}
          </a>
        </ActionButton>
      </section>
      {posts && live && (
        <Modal
          title={t('pin')}
          onCancel={() => setPosts(undefined)}
          close={
            <button aria-label={t('close')} onClick={() => setPosts(undefined)}>
              <X />
            </button>
          }
        >
          {!posts.length && <p>{t('noPosts')}</p>}
          {posts.map((post) => (
            <button
              key={post.id}
              className="ya-post"
              onClick={() => {
                setPosts(undefined)
                broadcast({ type: 'pin', payload: { id: post.id }, post }, t('pin') + ' · ' + post.body)
              }}
            >
              {post.alias} · {post.body}
            </button>
          ))}
        </Modal>
      )}
    </div>
  )
}

function CueIcon({ type }: { type: Operation }) {
  if (type === 'pin') return <Pin aria-hidden="true" />
  if (type === 'camera') return <Camera aria-hidden="true" />
  return (
    <svg
      viewBox="0 0 44 38"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      aria-hidden="true"
    >
      {type === 'firework' ? (
        <path d="M22 29c0-11 5-18 13-17M23 25c3-6 10-8 16-4M21 27C19 15 10 11 4 13M19 26C13 20 8 20 4 21M22 22Q20 11 12 6M23 18Q26 8 31 7M22 13V5M25 30l4-5M17 30l-3-4M10 26l-2 1M35 26l2 2M5 7l2 1M38 8l-1 1M27 3l-.5 1M10 16l1 .5M30 33l1 1M2 18h1M22 34v1M13 33l1-1" />
      ) : (
        <>
          <path d="M12 21Q21 11 41 6M17 27Q23 20 38 16" />
          <path
            d="M9 23l2 5 5 .5-4 3 1.3 5-4.3-3-4.5 3L6 31.5l-4-3L7 28Z"
            stroke="none"
            fill="currentColor"
          />
        </>
      )}
    </svg>
  )
}
