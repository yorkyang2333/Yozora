import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { subscribe, getVersion } from 'valtio/vanilla'
import { AnimatePresence, MotionConfig } from 'motion/react'
import { X } from 'lucide-react'
import { embedded, locale, t } from '../locales'
import { lighting } from '../../../../packages/renderer/src/scenes/lighting'
import { preferences as p } from './preferences'
import { startSession, type Session } from './session'
import { ClockFace } from './ClockFace'
import { Controls } from './Controls'
import { PlainGlass } from './Glass'
import { Companion } from './Companion'
import './home.css'
import './atmosphere.css'

import WishMap from './WishMap'
import Sheet from './Sheet'

function useSessionChanges(s?: Session) {
  const listen = useCallback(
    (fn: () => void) => {
      if (!s) return () => {}
      const release = [s.ui, s.bus.state, p, locale].map((v) => subscribe(v, fn))
      return () => release.forEach((stop) => stop())
    },
    [s],
  )
  useSyncExternalStore(listen, () =>
    s ? [getVersion(s.ui), getVersion(s.bus.state), getVersion(p), getVersion(locale)].join('/') : '',
  )
}

export default function Home() {
  const [s, setSession] = useState<Session>()
  const sky = useRef<HTMLCanvasElement>(null),
    plate = useRef<HTMLImageElement>(null),
    host = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const session = startSession(sky.current!, plate.current!, host.current!)
    setSession(session)
    return session.dispose
  }, [])
  useSessionChanges(s)
  const ui = s?.ui
  const light = lighting(ui?.hour, ui?.frame.t ?? -3600000)
  return (
    <main
      ref={host}
      className={[
        'sky',
        p.reduced ? 'reduced' : '',
        p.projection ? 'projection' : '',
        embedded ? 'embed' : '',
        light.day > 0.55 && !ui?.map ? 'sunlit' : '',
      ].join(' ')}
      data-phase={ui?.frame.phase}
      data-ready={ui?.ready ?? false}
      data-scene={s?.scene()}
      data-hour={ui?.hour.toFixed(3)}
      data-day={light.day.toFixed(3)}
    >
      <img
        ref={plate}
        className="base"
        alt=""
        crossOrigin="anonymous"
        decoding="async"
        fetchPriority="high"
        hidden={ui?.ready}
      />
      <canvas ref={sky} className="world" />
      <div className="veil" />
      {s && ui && (
        <MotionConfig reducedMotion={p.reduced ? 'always' : 'user'}>
          <PlainGlass.Provider
            value={!ui.ready || p.reduced || p.quality === 'low' || ui.lightGlass || embedded}
          >
            <Companion s={s} still={!embedded} />
            {!ui.map && <ClockFace s={s} />}
            {!ui.map && !ui.frame.hideControls && !embedded && <Controls s={s} daytime={light.day > 0.55} />}
            {ui.charge && !ui.frame.protected && (
              <div
                role="status"
                aria-label={t('charging')}
                className="charge"
                style={{ left: ui.charge.x, top: ui.charge.y, color: p.color }}
              />
            )}
            {!embedded && <Extras s={s} />}

            <AnimatePresence initial={false}>
              {ui.map && !ui.frame.protected && <WishMap s={s} key="map" />}
            </AnimatePresence>
            <AnimatePresence>{ui.panel && <Sheet s={s} screen={ui.panel} key="sheet" />}</AnimatePresence>

            {ui.intro && <div className="intro">✧ Yozora</div>}
            {ui.toast && !ui.panel && (
              <p role="status" className="toast">
                {ui.toast}
              </p>
            )}
          </PlainGlass.Provider>
        </MotionConfig>
      )}
    </main>
  )
}

function Extras({ s }: { s: Session }) {
  const { ui } = s
  const showing = !ui.frame.protected && !ui.map
  const festive =
    showing &&
    p.extras &&
    s.scene() === 'winter' &&
    ['12-24', '12-25'].includes(s.day()) &&
    ui.frame.t < -120000
  return (
    <>
      {festive && (
        <svg aria-hidden="true" className="festive" viewBox="0 0 90 62">
          <path d="M0 3 Q45 45 90 1" fill="none" stroke="#f3c073" strokeOpacity=".38" strokeWidth=".9" />
          {[9, 25, 45, 65, 81].map((x, i) => (
            <g
              key={x}
              transform={'translate(' + x + ' ' + [10, 20, 24, 20, 10][i] + ')'}
              style={{ animationDelay: -i * 0.76 + 's' }}
            >
              <path d="M0 0V9" stroke="#ffd795" strokeWidth=".7" />
              {i === 2 ? (
                <path fill="#fff1b8" d="M0 7 2 14 9 16 2 18 0 25 -2 18 -9 16 -2 14 Z" />
              ) : (
                <circle cy="11" r="2.6" fill={i % 2 ? '#ffbc92' : '#bedfff'} />
              )}
            </g>
          ))}
        </svg>
      )}
      {showing && ui.talking && s.person().visible && (
        <div className="speech" role="status">
          {ui.talking}
        </div>
      )}
      {showing && ui.secretSky && (
        <svg className="hidden-stars" viewBox="0 0 240 80" aria-hidden="true">
          <path
            d="M8 25 49 12 88 15 117 34 152 71 210 62 226 25 117 34"
            stroke="currentColor"
            fill="none"
            strokeWidth=".8"
          />
          {[
            [8, 25],
            [49, 12],
            [88, 15],
            [117, 34],
            [152, 71],
            [210, 62],
            [226, 25],
          ].map(([x, y]) => (
            <circle key={x} cx={x} cy={y} r="3" fill="currentColor" />
          ))}
        </svg>
      )}
      {showing && ui.soundHint && <span className="hint">{t('hear')}</span>}
      {showing && s.visible() && !p.reduced && (
        <div className="messages">
          {ui.effects.map((post, i) => (
            <span
              key={post.id}
              className={post.trajectory === 'right' ? 'reverse' : ''}
              style={{ top: 11 + i * 12 + '%' }}
            >
              {post.body}
            </span>
          ))}
          {ui.override.pin && <strong>{ui.override.pin.body}</strong>}
        </div>
      )}
      {ui.preview && (
        <div className="preview">
          <button onClick={() => s.simulate(null)}>
            {t('preview')}
            <X />
          </button>
        </div>
      )}
    </>
  )
}
