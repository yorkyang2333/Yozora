import { useLayoutEffect, useRef } from 'react'
import { ChevronLeft, X } from 'lucide-react'
import { motion, useIsPresent } from 'motion/react'
import { t } from '../locales'
import type { Session } from './session'
import { preferences as p, type Panel } from './preferences'
import { Options, ScenePanel } from './Options'
import { PortraitPicker } from './Companion'
import { Composer, PostList } from './Posts'
import { MemoryPanel, PackPanel, SoundPanel } from './Panels'
import './sheet.css'

import SharePanel from './SharePanel'

function Contents({ s, screen }: { s: Session; screen: Panel }) {
  switch (screen) {
    case 'settings':
      return <Options s={s} />
    case 'companion':
      return <PortraitPicker s={s} />
    case 'scene':
      return <ScenePanel s={s} />
    case 'blessing':
    case 'wish':
      return <Composer s={s} kind={screen} />
    case 'history':
      return <PostList s={s} kind="blessing" />
    case 'memory':
      return <MemoryPanel s={s} key={s.ui.frame.year} />
    case 'pack':
      return <PackPanel s={s} />
    case 'sound':
      return <SoundPanel s={s} />
    case 'share':
      return <SharePanel s={s} />
    default:
      return null
  }
}

export default function Sheet({ s, screen }: { s: Session; screen: Exclude<Panel, ''> }) {
  const active = useIsPresent()
  const ref = useRef<HTMLDialogElement>(null)
  const invoking = useRef<HTMLElement | null>(null)
  const hasBack = !['settings', 'wish', 'blessing'].includes(screen)
  useLayoutEffect(() => {
    const dialog = ref.current!
    if (!active) return
    const previous = document.activeElement
    if (previous instanceof HTMLElement) invoking.current = previous
    const box = previous?.getBoundingClientRect()
    if (box && box.width > 0 && previous !== document.body) {
      dialog.style.transformOrigin =
        (box.x < innerWidth / 3 ? 'left' : box.x > innerWidth * 0.64 ? 'right' : 'center') +
        ' ' +
        (box.y < innerHeight / 2 ? 'top' : 'bottom')
    }
    dialog.showModal()
    return () => {
      dialog.close()
      if (invoking.current?.isConnected) invoking.current.focus({ preventScroll: true })
    }
  }, [active])
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.scrollTop = 0
    const el =
      dialog.querySelector<HTMLElement>('textarea:not(:disabled)') ?? dialog.querySelector('header button')
    el?.focus({ preventScroll: true })
  }, [screen])
  function close() {
    s.open('')
  }

  return (
    <motion.dialog
      initial={p.reduced ? false : { opacity: 0, scale: 0.92, y: 14 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.94, y: 8, transition: { duration: p.reduced ? 0 : 0.16 } }}
      transition={p.reduced ? { duration: 0 } : { type: 'spring', stiffness: 404, damping: 32 }}
      aria-hidden={!active}
      inert={!active}
      data-leaving={!active}
      ref={ref}
      className={'modal panel-' + screen}
      aria-labelledby="heading"
      data-glass-skip=""
      onClick={(e) => {
        if (e.currentTarget === e.target) close()
      }}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') e.stopPropagation()
      }}
    >
      <section>
        <header>
          {hasBack && (
            <button
              aria-label={t('back')}
              onClick={() => s.open(screen === 'history' ? 'blessing' : 'settings')}
            >
              <ChevronLeft />
            </button>
          )}
          <h2 id="heading">{t(screen)}</h2>
          <button aria-label={t('close')} onClick={close}>
            <X />
          </button>
        </header>
        <motion.div
          key={screen}
          className="contents-panel"
          initial={p.reduced ? false : { opacity: 0.38, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 390, damping: 32 }}
        >
          <Contents screen={screen} s={s} />
          {s.ui.notice && (
            <span role="status" className="notice">
              {s.ui.notice}
            </span>
          )}
        </motion.div>
      </section>
    </motion.dialog>
  )
}
