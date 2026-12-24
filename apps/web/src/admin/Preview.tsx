import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type RefObject,
} from 'react'
import { Pause, Play } from 'lucide-react'
import { useReducedMotion } from 'motion/react'
import { RangeSlider } from '@/components/liquid-glass/controls/RangeSlider'
import { snapshot } from '@yozora/clock'
import type { Settings } from '@yozora/contracts'
import { useAdmin } from './context'
import { formatDuration, publicSettings } from './api'
import { clampTime, duration, midnight, type Timeline } from './timeline'

const marks = [
  { ms: 0, label: 'warmup' },
  { ms: 60_000, label: 'countdown' },
  { ms: midnight, label: 'midnight' },
  { ms: 150_000, label: 'greeting' },
] as const
const percent = (ms: number) => (ms * 100) / duration + '%'

interface PreviewProps {
  settings: Settings
  timeline: Timeline
  frameRef?: RefObject<HTMLIFrameElement | null>
}

export default function Preview({ settings, timeline, frameRef }: PreviewProps) {
  const { t, locale } = useAdmin()
  const ownFrame = useRef<HTMLIFrameElement>(null)
  const iframe = frameRef ?? ownFrame
  const state = useSyncExternalStore(timeline.subscribe, timeline.getState)
  const live = state.mode === 'live'
  const shared = useMemo(
    () =>
      publicSettings({
        ...settings,
        defaults: { ...settings.defaults, ...state.binding },
      }),
    [settings, state.binding],
  )
  const publish = useCallback(() => {
    iframe.current?.contentWindow?.postMessage(
      {
        type: 'yozora.preview',
        ...timeline.playback(),
        settings: shared,
        locale,
      },
      location.origin,
    )
  }, [iframe, timeline, shared, locale])

  // The player runs its own virtual clock. Synchronize on commands, never on animation frames.
  useLayoutEffect(() => {
    timeline.stopIfFinished()
    publish()
  }, [timeline, publish, state])
  useEffect(() => {
    function receive(event: MessageEvent) {
      if (
        event.origin === location.origin &&
        event.source === iframe.current?.contentWindow &&
        event.data?.type === 'yozora.ready'
      )
        publish()
    }
    window.addEventListener('message', receive)
    return () => window.removeEventListener('message', receive)
  }, [iframe, publish])

  return (
    <section className="ya-console" data-mode={state.mode}>
      <div className="ya-frame">
        <iframe
          ref={iframe}
          title={t(live ? 'preview' : 'private')}
          src="/?embed=1"
          tabIndex={-1}
          inert
          onLoad={publish}
        />
        <span className={live ? undefined : 'ya-local'}>
          <i />
          {t(live ? 'preview' : 'private')}
        </span>
      </div>
      <div className="ya-timeline">
        <div className="ya-spread">
          <h2>{t('timeline')}</h2>
          {!live && !timeline.draft && (
            <button className="ya-leave" onClick={timeline.leave}>
              {t('leave')}
            </button>
          )}
        </div>
        <div className="ya-transport">
          <button
            className="ya-play"
            aria-label={t(state.mode === 'playing' ? 'pause' : 'play')}
            onClick={timeline.toggle}
          >
            {state.mode === 'playing' ? <Pause /> : <Play />}
          </button>
          <Scrubber timeline={timeline} />
        </div>
      </div>
    </section>
  )
}

function Scrubber({ timeline }: { timeline: Timeline }) {
  const { t, clock, site } = useAdmin()
  const reduced = useReducedMotion()
  const track = useRef<HTMLDivElement>(null)
  const { mode } = useSyncExternalStore(timeline.subscribe, timeline.getState)
  const [sample, setSample] = useState(0)
  useLayoutEffect(() => {
    if (mode === 'paused') return
    if (mode === 'live') {
      const refresh = () => setSample(clampTime(midnight + snapshot(clock.now(), site.event).t))
      refresh()
      const id = window.setInterval(refresh, 500)
      return () => clearInterval(id)
    }
    let frame = 0
    function draw() {
      timeline.stopIfFinished()
      if (timeline.getState().mode !== 'playing') return
      // Check the endpoint every frame. React only needs to render when the native step changes.
      setSample(Math.floor(timeline.position() / 100) * 100)
      frame = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(frame)
  }, [mode, timeline, clock, site.event])
  const cursor = mode === 'paused' ? timeline.position() : sample
  const elapsed = formatDuration(cursor)
  useLayoutEffect(() => {
    // The SDK exposes the integer milliseconds through its native range input.
    track.current?.querySelector('input[type=range]')?.setAttribute('aria-valuetext', elapsed)
  }, [elapsed, reduced])
  return (
    <div
      className="ya-scrubber"
      onKeyDownCapture={(event) => {
        if (!(event.target instanceof HTMLInputElement)) return
        // A second key can arrive before the SDK syncs its hidden input. Always
        // step from the playhead, including when the live view is at a boundary.
        const base = mode === 'live' ? cursor : timeline.position()
        const at = Math.round(base / 100) * 100
        const positions = {
          Home: 0,
          End: duration,
          ArrowLeft: at - 100,
          ArrowDown: at - 100,
          ArrowRight: at + 100,
          ArrowUp: at + 100,
          PageUp: at + duration / 10,
          PageDown: at - duration / 10,
        }
        if (!Object.hasOwn(positions, event.key)) return
        event.preventDefault()
        event.stopPropagation()
        timeline.seek(positions[event.key as keyof typeof positions])
      }}
    >
      <time>
        {elapsed}
        <span>/</span>
        {formatDuration(duration)}
      </time>
      {reduced ? (
        <input
          type="range"
          aria-label={t('timeline')}
          aria-valuetext={elapsed}
          min={0}
          max={duration}
          step={100}
          value={cursor}
          style={{ '--progress': percent(cursor) } as CSSProperties}
          onInput={(event) => timeline.seek(event.currentTarget.valueAsNumber)}
        />
      ) : (
        <div className="ya-glass-range" ref={track}>
          <RangeSlider
            label={t('timeline')}
            min={0}
            max={duration}
            step={100}
            value={cursor}
            onChange={(position) => timeline.seek(position)}
            theme="dark"
            color="#ffda8a"
            size="sm"
            showValue={false}
            motionSmoothing={92}
            motionStretch={0.45}
            pressBounce={0}
            lensScale={0.83}
          />
        </div>
      )}
      <div className="ya-marks">
        {marks.map((mark) => (
          <button
            key={mark.ms}
            style={{ left: percent(mark.ms) }}
            className={mark.ms === 0 ? 'first' : undefined}
            onClick={() => timeline.seek(mark.ms)}
          >
            <span>{t(mark.label)}</span>
            <time>{formatDuration(mark.ms)}</time>
          </button>
        ))}
      </div>
    </div>
  )
}
