import { Fragment, useState } from 'react'
import { paths } from '../../../../packages/contracts/src/digits'
import { locale, t } from '../locales'
import type { Session } from './session'
import './clock.css'
export function ClockFace({ s }: { s: Session }) {
  const { frame: f, ready } = s.ui,
    event = s.bus.state.settings.event
  const fixed = event.mode === 'fixed',
    caption = s.caption()
  const [pinned, pin] = useState(false)
  const heading = fixed ? event.name : t('until', f.year)
  const fields = (['days', 'hours', 'minutes', 'seconds'] as const)
    .slice(4 - f.groups)
    .map((unit) => ({ unit, value: String(f[unit]).padStart(2, '0') }))
  const label = t('progress', (f.yearProgress * 100).toFixed(3))
  const u = f.yearProgress,
    x = 1060 * u - 100 * u * u,
    y = 48 - 150 * u + 131 * u * u
  return (
    <section className={'face' + (locale.current === 'en' ? ' west' : '') + (fixed ? ' custom' : '')}>
      {f.t < -15000 ? (
        <div
          className={'count' + (f.days >= 100 ? ' long' : '') + (f.days > 30 ? ' far' : '')}
          data-groups={fields.length}
        >
          <h1>{heading}</h1>
          <div
            className="fields"
            role="timer"
            aria-label={fields.map((x) => x.value).join(':')}
            aria-live="off"
          >
            {fields.map(({ unit, value }, i) => (
              <Fragment key={unit}>
                {i > 0 && (
                  <svg className="colon" viewBox="0 0 76 100" aria-hidden="true">
                    <path d={paths[':']} />
                  </svg>
                )}
                <div className={'field ' + unit}>
                  <div className="digits" aria-hidden="true">
                    {[...value].map((v, k) => (
                      <svg key={k} viewBox="0 0 76 100">
                        <path key={v} d={paths[v]} fillRule="evenodd" />
                      </svg>
                    ))}
                    {unit === 'days' && <span className="phone-day">{t('day')}</span>}
                  </div>
                  <span className="sr-only">{value}</span>
                  <span className="unit">{t(unit)}</span>
                </div>
              </Fragment>
            ))}
          </div>
          {caption && (
            <p className="phrase" key={caption}>
              {caption}
            </p>
          )}
          {!f.protected && (
            <button
              type="button"
              className="orbit"
              aria-label={label}
              onClick={() => pin(!pinned)}
              onBlur={() => pin(false)}
            >
              <svg viewBox="0 0 960 50" preserveAspectRatio="none" aria-hidden="true">
                <defs>
                  <linearGradient id="gold">
                    <stop stopColor="#f8dfba" stopOpacity=".12" />
                    <stop offset=".5" stopColor="#ffe2af" />
                    <stop offset="1" stopColor="#ffe6b0" />
                  </linearGradient>
                </defs>
                <path d="M0 48 Q530 -27 960 29" stroke="#fcdeb1" strokeOpacity=".2" fill="none" />
                <path
                  d="M0 48 Q530 -27 960 29"
                  pathLength="1"
                  strokeDasharray={u + ' 1'}
                  stroke="url(#gold)"
                  strokeWidth="1.35"
                  fill="none"
                />
              </svg>
              <i className="twinkle" style={{ left: x / 9.6 + '%', top: y * 2 + '%' }} />
              <output className={pinned ? 'pinned' : ''}>{label}</output>
            </button>
          )}
        </div>
      ) : f.t < -10000 ? (
        <div className="farewell">{caption || t('thanks')}</div>
      ) : f.t < 30000 ? (
        <>
          <div className={ready ? 'sr-only' : 'fallback-year'}>{f.digits || f.year}</div>
          {f.happy && <div className="greeting">{fixed ? event.name : t('greetingTitle')}</div>}
        </>
      ) : (
        <div className="celebration">
          <h1>{fixed ? event.name : f.year}</h1>
          <p>{fixed ? event.endText || t('ended') : t('newyear')}</p>
          {f.t >= 60000 && (
            <button type="button" onClick={() => s.simulate(-60000)}>
              {t('replay')}
            </button>
          )}
        </div>
      )}
      <div className="sr-only" aria-live="polite">
        {f.digits || (f.t >= 0 ? t('newyear') : heading)}
      </div>
    </section>
  )
}
