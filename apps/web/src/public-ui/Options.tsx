import { useDeferredValue, useState } from 'react'
import {
  ChevronRight,
  Download,
  Clapperboard,
  NotebookPen,
  Share,
  Volume2,
  Maximize,
  Image,
  UsersRound,
} from 'lucide-react'
import { type Weather, type Quality } from '@yozora/contracts'
import { locale, languages, labels, isStatic, t, setLanguage, type Key } from '../locales'
import { preferences as p } from './preferences'
import type { Session } from './session'
import { stamp } from './Controls'
import { Action, Choice, Toggle } from './Glass'
import { portraitName } from './Companion'
import { sceneImage } from './presentation'
function timeZones() {
  return Array.from(
    new Set([
      'Asia/Shanghai',
      'Asia/Tokyo',
      'UTC',
      Intl.DateTimeFormat().resolvedOptions().timeZone,
      ...(Intl.supportedValuesOf?.('timeZone') ?? ['Europe/London', 'America/New_York', 'Asia/Hong_Kong']),
    ]),
  )
}
const hasWake = 'wakeLock' in navigator
const hasGyro = 'DeviceOrientationEvent' in window && navigator.maxTouchPoints > 0
const panels = [
  ['companion', UsersRound],
  ['scene', Image],
  ['sound', Volume2],
  ['memory', NotebookPen],
  ['share', Share],
  ['pack', Download],
] as const
const weather = ['clear', 'snow', 'rain'] as const
function selection<T extends Key>({
  label,
  values,
  current,
  choose,
  auto,
}: {
  label: Key
  values: readonly T[]
  current: T | ''
  choose: (v: T) => void
  auto?: string
}) {
  return (
    <label>
      {t(label)}
      <select value={current} onChange={(e) => choose(e.currentTarget.value as T)}>
        {auto && <option value="">{auto}</option>}
        {values.map((v) => (
          <option value={v} key={v}>
            {t(v)}
          </option>
        ))}
      </select>
    </label>
  )
}
export function ScenePanel({ s }: { s: Session }) {
  const daylight = s.ui.hour >= 6 && s.ui.hour < 18
  return (
    <>
      <div className="grid2">
        {(['winter', 'coast'] as const).map((name) => (
          <button
            className="scene-btn"
            key={name}
            aria-pressed={s.scene() === name}
            onClick={() => (p.scene = name)}
          >
            <img alt="" src={sceneImage(name, false, daylight)} />
            <span>{t(daylight && name === 'winter' ? 'sceneSnow' : name)}</span>
          </button>
        ))}
      </div>
      <Choice
        label={t('weather')}
        current={s.weather()}
        values={weather.map((value) => ({ value, label: t(value) }))}
        choose={(v) => (p.weather = v)}
      />
      <Toggle label={t('character')} on={s.person().visible} change={(v) => (p.showCompanion = v)} />
      <button className="option" onClick={() => s.open('companion')}>
        <UsersRound />
        <span>{t('companion')}</span>
        <ChevronRight />
      </button>
    </>
  )
}
export function Options({ s }: { s: Session }) {
  // Let the dialog take focus before laying out the full time-zone list and switches.
  const ready = useDeferredValue(true, false)
  const d = s.clock.diagnostics(),
    zone = s.zone()
  return (
    <>
      <section className="time-info">
        <p>{stamp(s).join(' ')}</p>
        <div className="subtle">
          {t(d.source)}
          {d.uncertain ? ' · ± ?' : ''}
          {d.lastSync ? (
            <>
              {' '}
              · RTT {d.rtt.toFixed(1)} ms · σ {d.spread.toFixed(1)} ms · Δ {d.drift.toFixed(1)} ms ·{' '}
              {new Date(d.lastSync).toLocaleTimeString(locale.current, { timeZone: zone })}
            </>
          ) : null}
        </div>
      </section>
      <Action className="main-btn" onClick={() => s.simulate(-12000)}>
        <Clapperboard />
        {t('rehearse')}
      </Action>
      <div className="panel-nav">
        {panels.map(([name, Icon]) => (
          <button key={name} className="option" aria-label={t(name)} onClick={() => s.open(name)}>
            <Icon />
            <span>{t(name)}</span>
            {name === 'companion' && s.person().visible && !s.person().custom && (
              <small>{portraitName(s.person().id)}</small>
            )}
            <ChevronRight />
          </button>
        ))}
        <button className="option" onClick={s.fullscreen}>
          <Maximize />
          <span>{t('full')}</span>
          <ChevronRight />
        </button>
      </div>
      {ready ? <General s={s} /> : <div aria-hidden="true" style={{ height: '90svh' }} />}
    </>
  )
}

function General({ s }: { s: Session }) {
  const [zones] = useState(timeZones)
  return (
    <>
      <h3>{t('general')}</h3>
      <label>
        {t('language')}
        <select
          value={locale.current}
          onChange={(e) => setLanguage(languages[e.currentTarget.selectedIndex])}
        >
          {languages.map((code, i) => (
            <option key={code} value={code}>
              {labels[i]}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t('zone')}
        <select value={p.zone} onChange={(e) => (p.zone = e.currentTarget.value)}>
          <option value="">{t('auto')}</option>
          {zones.map((v) => (
            <option value={v} key={v}>
              {v}
            </option>
          ))}
        </select>
      </label>
      {selection<Quality>({
        label: 'quality',
        values: ['auto', 'low', 'standard', 'high', 'ultra'],
        current: p.quality,
        choose: (v) => (p.quality = v),
      })}
      {selection<Weather>({
        label: 'weather',
        values: weather,
        current: p.weather,
        auto: t('auto') + ' · ' + t(s.weather()),
        choose: (v) => (p.weather = v),
      })}
      <Toggle label={t('character')} on={s.person().visible} change={(v) => (p.showCompanion = v)} />
      <Toggle label={t('projection')} on={p.projection} change={(v) => (p.projection = v)} />
      <Toggle native label={t('reduced')} on={p.reduced} change={(v) => (p.reduced = v)} />
      {hasWake && <Toggle label={t('awake')} on={s.ui.awake} change={s.toggleLock} />}
      {hasGyro && <Toggle label={t('tilt')} on={s.ui.tilt} change={s.toggleTilt} disabled={p.reduced} />}
      {!isStatic && (
        <>
          <Toggle label={t('follow')} on={p.follow} change={(v) => (p.follow = v)} />
          {selection({
            label: 'activity',
            values: ['quiet', 'standard', 'lively'] as const,
            current: p.activity,
            choose: (v) => (p.activity = v),
          })}
        </>
      )}
      <div className="line">
        <input
          type="color"
          aria-label={t('firework')}
          value={p.color}
          onChange={(e) => (p.color = e.currentTarget.value)}
        />
        {selection({
          label: 'firework',
          values: ['chrysanthemum', 'heart', 'star', 'willow'] as const,
          current: p.shape,
          choose: (v) => (p.shape = v),
        })}
      </div>
      <small>{t('fireHint')}</small>
      <Toggle label={t('extras')} on={p.extras} change={(v) => (p.extras = v)} />
      {p.extras && (
        <label>
          {t('birthday')}
          <input
            value={p.birthday}
            onChange={(e) => (p.birthday = e.currentTarget.value)}
            maxLength={5}
            pattern="[0-1][0-9]-[0-3][0-9]"
            placeholder="MM-DD"
          />
        </label>
      )}
      <hr />
      <a
        className="subtle"
        href="https://github.com/yorkyang2333/Yozora"
        target="_blank"
        rel="noopener noreferrer"
      >
        Yozora · AGPL-3.0 · {t('source')} ↗
      </a>
    </>
  )
}
