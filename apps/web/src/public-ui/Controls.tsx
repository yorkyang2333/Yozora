import { useRef } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Volume2,
  VolumeX,
  Settings,
  Maximize,
  Minimize,
  Image,
  Send,
} from 'lucide-react'
import { wallDateTime } from '@yozora/clock'
import { locale, t, isStatic } from '../locales'
import { preferences as p } from './preferences'
import type { Session } from './session'
import { Divider, LensGroup, Segment } from './Glass'
import './controls.css'

export function Logo({ coast = false }: { coast?: boolean }) {
  return coast ? (
    <svg viewBox="0 0 56 34" fill="none" aria-hidden="true">
      <ellipse cx="28" cy="17" rx="28" ry="8.4" transform="rotate(-27 28 17)" stroke="currentColor" />
      <path d="M27 3Q27 17 13 17Q27 17 27 31Q27 17 41 17Q27 17 27 3" fill="currentColor" />
    </svg>
  ) : (
    <svg viewBox="0 0 36 36" aria-hidden="true" fill="currentColor">
      <path
        fillRule="evenodd"
        d="M18 1 21 14 35 18 21 21 18 35 15 21 1 18 15 14ZM18 9 16 16 10 18 16 19 18 26 20 19 26 18 20 16Z"
      />
    </svg>
  )
}
export function Constellation() {
  return (
    <svg viewBox="0 0 44 38" aria-hidden="true" fill="currentColor">
      <path d="M4 33 21 14 24 3M21 14 40 21" fill="none" stroke="currentColor" strokeWidth="1.4" />
      {[
        [4, 33],
        [21, 14],
        [24, 3],
        [40, 21],
      ].map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r="3" />
      ))}
    </svg>
  )
}
export function stamp(s: Session) {
  const timeZone = s.zone(),
    ms = s.ui.frame.now
  const date = new Intl.DateTimeFormat(locale.current, {
    month: 'long',
    day: 'numeric',
    weekday: 'short',
    timeZone,
  }).format(ms)
  return [
    locale.current.startsWith('zh') ? date.replace(/(周|週|星期)/, ' $1') : date,
    wallDateTime(ms, timeZone).slice(-8) +
      '　' +
      (timeZone === 'Asia/Shanghai' ? t('beijing') : timeZone.split('/').pop()?.replaceAll('_', ' ')),
  ]
}
export function Controls({ s, daytime }: { s: Session; daytime: boolean }) {
  const { online, settings } = s.bus.state,
    ui = s.ui,
    scene = s.scene()
  const [date, time] = stamp(s)
  const waking = useRef(false)
  const swap = () => {
    p.scene = scene === 'winter' ? 'coast' : 'winter'
  }
  const status = (compact = false) =>
    isStatic
      ? t('device')
      : ui.offline || online === null
        ? t('offline')
        : t(compact ? 'compact' : 'online', online)
  return (
    <div
      className={'hud' + (ui.idle && !ui.panel ? ' idle' : '') + (locale.current === 'en' ? ' english' : '')}
      aria-hidden={!!ui.panel}
      onPointerDownCapture={() => {
        waking.current = ui.idle
      }}
      onClickCapture={(event) => {
        if (waking.current && event.detail) {
          event.preventDefault()
          event.stopPropagation()
        }
        waking.current = false
      }}
      data-glass-skip=""
    >
      <header>
        <button className="brand" aria-label="Yozora" onClick={s.discover}>
          <Logo coast={scene === 'coast'} />
          Yozora
        </button>
        <nav>
          <span className={'presence' + (online !== null ? ' active' : '')}>
            <i />
            <span className="desk">{status()}</span>
            <span className="mobile">{status(true)}</span>
          </span>
          <LensGroup className="tools" label={t('settings')}>
            <Segment
              aria-label={t('sound')}
              title={t('sound')}
              aria-pressed={ui.sound}
              onClick={s.toggleSound}
            >
              {ui.sound ? <Volume2 /> : <VolumeX />}
            </Segment>
            <Segment
              className="desk"
              aria-label={t('scene')}
              title={t('scene')}
              onClick={() => s.open('scene')}
            >
              <Image />
            </Segment>
            <Segment aria-label={t('settings')} title={t('settings')} onClick={() => s.open('settings')}>
              <Settings />
            </Segment>
            <Segment className="desk" aria-label={t('full')} title={t('full')} onClick={s.fullscreen}>
              {ui.full ? <Minimize /> : <Maximize />}
            </Segment>
          </LensGroup>
        </nav>
      </header>
      <footer>
        <div className="stamp desk">
          <span>{date}</span>
          <span>{time}</span>
        </div>
        {!isStatic && (
          <LensGroup className="actions" label={t('blessing')}>
            <Segment onClick={() => s.open('blessing')}>
              <Send />
              {t('blessing')}
            </Segment>
            {settings.features.wishes && <Divider />}
            {settings.features.wishes && (
              <Segment data-wishes="" onClick={() => s.open('wish')}>
                <Constellation />
                {t('wishes')}
              </Segment>
            )}
          </LensGroup>
        )}
        <LensGroup className="switcher" label={t('scene')}>
          <Segment aria-label={t('previous')} onClick={swap}>
            <ChevronLeft />
          </Segment>
          <Segment onClick={() => s.open('scene')}>
            {t(daytime && scene === 'winter' ? 'sceneSnow' : scene)}
          </Segment>
          <Segment aria-label={t('following')} onClick={swap}>
            <ChevronRight />
          </Segment>
        </LensGroup>
      </footer>
    </div>
  )
}
