import { useState, useRef, useEffect, useLayoutEffect, type PointerEvent } from 'react'
import { motion, useIsPresent } from 'motion/react'
import { ChevronLeft, Minus, Plus, LocateFixed, List, X } from 'lucide-react'
import { seedFor } from '@yozora/show'
import { t } from '../locales'
import type { Session } from './session'
import { preferences as p } from './preferences'
import { Logo, Constellation } from './Controls'
import { LensGroup, Segment } from './Glass'
import { PostRow, PostList } from './Posts'
import './wishes.css'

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

export function starPosition(id: string) {
  const seed = seedFor(id)
  const x = 8 + ((seed % 5000) / 5000) * 84,
    y = 16 + ((Math.floor(seed / 5000) % 5000) / 5000) * 56
  const near = marks.reduce((a, b) => (Math.hypot(x - a.x, y - a.y) < Math.hypot(x - b.x, y - b.y) ? a : b))
  return { x, y, near }
}

export default function WishMap({ s }: { s: Session }) {
  const active = useIsPresent()
  const [list, switchMode] = useState(false),
    [zoom, setZoom] = useState(1)
  const [offset, pan] = useState([0, 0])
  const [focus, setFocus] = useState(s.ui.selected),
    [moving, dragging] = useState(false)
  const start = useRef<number[] | null>(null)
  const root = useRef<HTMLElement>(null)
  const page = s.bus.state.pages.wish
  const stars = page.items.map((post) => ({ ...starPosition(post.id), post })),
    target = stars.find((v) => v.post.id === focus)
  const selected = s.ui.selected
  const select = (id: string) => {
    setFocus(id)
    pan([0, 0])
  }
  function viewHome() {
    const star = target || stars.find((v) => v.post.mine) || stars[0]
    if (star) select(star.post.id)
    else {
      pan([0, 0])
      setZoom(1)
    }
  }
  function scale(delta: number) {
    const n = Math.min(3, Math.max(1, zoom + delta))
    setZoom(n)
    if (n === 1) pan([0, 0])
  }
  function dismiss() {
    setFocus('')
    const el = document.getElementById('star-' + focus)
    el?.focus({ preventScroll: true })
  }
  useLayoutEffect(() => {
    root.current?.querySelector('button')?.focus({ preventScroll: true })
  }, [])
  useEffect(() => {
    if (selected) {
      switchMode(false)
      select(selected)
    }
  }, [selected])
  const x = target ? (50 - target.x) * zoom - (innerWidth > 680 ? 13 : 0) : offset[0]
  const y = target ? (50 - target.y) * zoom - (innerWidth > 680 ? 2 : 20) : offset[1]
  function move(e: PointerEvent) {
    if (!start.current || !active) return
    const [sx, sy, ox, oy] = start.current,
      dx = e.clientX - sx,
      dy = e.clientY - sy,
      limit = zoom * 46
    if (Math.hypot(dx, dy) <= 5 && !moving) return
    setFocus('')
    dragging(true)
    pan(
      [ox + (dx / innerWidth) * 100, oy + (dy / innerHeight) * 100].map((v) =>
        Math.max(-limit, Math.min(limit, v)),
      ),
    )
  }
  const finish = () => {
    start.current = null
    dragging(false)
  }
  const spring =
    moving || p.reduced
      ? { duration: 0 }
      : { type: 'spring' as const, stiffness: 204, damping: 27, mass: 0.9 }
  const duration = p.reduced ? 0 : 0.32
  return (
    <motion.section
      ref={root}
      className="map"
      inert={!active}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration }}
      onPointerDown={(e) => {
        if (
          list ||
          !e.isPrimary ||
          e.button !== 0 ||
          (e.target as Element).closest('button,.popup,header,footer')
        )
          return
        start.current = [e.clientX, e.clientY, x, y]
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={move}
      onPointerUp={finish}
      onPointerCancel={finish}
      onLostPointerCapture={finish}
      onWheel={(e) => {
        if (!list && !(e.target as Element).closest('.popup')) scale(e.deltaY > 0 ? -0.2 : 0.2)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          if (target && !list) dismiss()
          else s.closeMap()
        }
      }}
    >
      <header>
        <button onClick={s.closeMap}>
          <ChevronLeft />
          {t('back')}
        </button>
        <h2>
          <Logo />
          {t('wishes')}
        </h2>
        <LensGroup className="tabs" label={t('viewMode')}>
          <motion.span
            className="traveller"
            aria-hidden="true"
            animate={{ x: list ? '100%' : '0%' }}
            transition={spring}
          />
          <Segment aria-pressed={!list} onClick={() => switchMode(false)}>
            <Constellation />
            {t('starMap')}
          </Segment>
          <Segment aria-pressed={list} onClick={() => switchMode(true)}>
            <List />
            {t('list')}
          </Segment>
        </LensGroup>
      </header>
      {!list ? (
        <motion.div
          className="constellations"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration }}
        >
          <motion.div
            className="star-field"
            animate={{ x: x + '%', y: y + '%', scale: zoom }}
            transition={spring}
          >
            <svg
              className="routes"
              width="100%"
              height="100%"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
            >
              {guides.map((g, k) => (
                <polyline key={k} points={g.map((x) => x.join(',')).join(' ')} pathLength="1" />
              ))}
              {stars.map((v) => (
                <line key={v.post.id} x1={v.x} y1={v.y} x2={v.near.x} y2={v.near.y} />
              ))}
            </svg>
            {marks.map((m, k) => (
              <i key={k} className={m.big ? 'big' : ''} style={{ left: m.x + '%', top: m.y + '%' }} />
            ))}
            {stars.map((v) => (
              <button
                key={v.post.id}
                id={'star-' + v.post.id}
                className={'star' + (v === target ? ' lit' : '')}
                aria-label={v.post.body}
                style={{ left: v.x + '%', top: v.y + '%', scale: 1 / zoom }}
                onClick={() => select(v.post.id)}
              >
                <i />
              </button>
            ))}
          </motion.div>
        </motion.div>
      ) : (
        <motion.div
          className="results"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={spring}
        >
          <PostList kind="wish" s={s} />
        </motion.div>
      )}
      {!list && target && (
        <div className="popup" key={target.post.id}>
          <button className="x" aria-label={t('close')} onClick={dismiss}>
            <X />
          </button>
          <PostRow post={target.post} s={s} />
        </div>
      )}
      <footer>
        <span>{t('starCount', page.total.toLocaleString())}</span>
        <button className="gold" onClick={() => s.open('wish')}>
          <Logo />
          {page.total ? t('wish') : t('first')}
        </button>
        {!list && (
          <div className="zoom">
            <button aria-label={t('minus')} onClick={() => scale(-0.25)}>
              <Minus />
            </button>
            <button aria-label={t('center')} onClick={viewHome}>
              <LocateFixed />
            </button>
            <button aria-label={t('plus')} onClick={() => scale(0.25)}>
              <Plus />
            </button>
          </div>
        )}
      </footer>
    </motion.section>
  )
}
