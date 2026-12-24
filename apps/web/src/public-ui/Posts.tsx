import { useContext, useRef, useState } from 'react'
import { Heart, Flag, Trash2 } from 'lucide-react'
import { GlassActionButton } from '@/components/liquid-glass/glass-action-button'
import { save, t, locale } from '../locales'
import type { Post } from '@yozora/contracts'
import { preferences as p } from './preferences'
import type { Kind } from './live'
import type { Session } from './session'
import { PlainGlass, Toggle } from './Glass'
import './post.css'

export function PostRow({ post, s }: { post: Post; s: Session }) {
  const disabled = !s.channel() || !s.bus.state.connected
  const [pending, setPending] = useState(false)
  async function action(task: 'report' | 'remove' | 'like') {
    setPending(true)
    try {
      await s.action(post, task)
    } finally {
      setPending(false)
    }
  }
  return (
    <article className="post-row">
      <p>{post.body}</p>
      <div>
        <span>
          {post.alias} ·{' '}
          {new Intl.DateTimeFormat(locale.current, {
            month: 'short',
            day: 'numeric',
            timeZone: s.zone(),
          }).format(post.createdAt)}
        </span>
        <button
          aria-label={t(post.mine ? 'remove' : 'report')}
          disabled={disabled || pending}
          onClick={() => action(post.mine ? 'remove' : 'report')}
        >
          {post.mine ? <Trash2 /> : <Flag />}
        </button>
        <button
          aria-label={t('like')}
          aria-pressed={post.liked}
          disabled={disabled || pending}
          onClick={() => action('like')}
        >
          <Heart fill={post.liked ? '#ffacbb' : 'none'} />
          {post.count}
        </button>
      </div>
    </article>
  )
}
export function PostList({ kind, s }: { kind: Kind; s: Session }) {
  const page = s.bus.state.pages[kind]
  return (
    <>
      {page.items.map((post) => (
        <PostRow key={post.id} post={post} s={s} />
      ))}
      {page.nextCursor && (
        <button onClick={() => s.bus.posts(kind, true).catch(() => s.notify(t('offline')))}>
          {t('more')}
        </button>
      )}
      {kind === 'blessing' && !page.total && (
        <button onClick={() => s.open('blessing')}>{t('blessing')}</button>
      )}
    </>
  )
}

export function Composer({ s, kind }: { s: Session; kind: Kind }) {
  const key = 'draft.' + kind
  const form = s.bus.state.submissions[kind]
  const { draft, sending } = form
  const [error, setError] = useState('')
  const limit = kind === 'wish' ? 160 : 80,
    body = draft.trim()
  const count =
    typeof Intl.Segmenter === 'function'
      ? Array.from(new Intl.Segmenter(locale.current).segment(body)).length
      : Array.from(body).length
  const offline = !s.bus.state.connected,
    blocked = !s.channel()
  const disabled = sending || blocked || offline || count === 0 || count > limit
  const plain = useContext(PlainGlass)
  const submit = useRef<HTMLDivElement>(null)
  async function send() {
    if (disabled || form.sending) return
    setError('')
    const post = await s.bus.publish({
      kind,
      body,
      alias: p.anonymous ? undefined : p.alias.trim() || undefined,
      trajectory: p.trajectory,
      anonymous: p.anonymous,
    })
    if (post && submit.current?.isConnected && s.ui.panel === kind) s.posted(post)
  }
  function failure(err: unknown) {
    setError(t((err as { status?: number }).status === 429 ? 'busy' : 'retry'))
  }
  function sendNative() {
    void send().catch(failure)
  }
  return (
    <>
      <label>
        {t('alias')}
        <input
          value={p.alias}
          onChange={(e) => (p.alias = e.currentTarget.value)}
          placeholder={s.bus.state.alias}
          maxLength={40}
          disabled={p.anonymous || sending}
        />
      </label>
      <Toggle label={t('anonymous')} on={p.anonymous} disabled={sending} change={(v) => (p.anonymous = v)} />
      <textarea
        rows={4}
        aria-label={t(kind)}
        autoFocus
        value={draft}
        disabled={sending}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) sendNative()
        }}
        onChange={(e) => {
          form.draft = e.currentTarget.value
          save(key, e.currentTarget.value)
          setError('')
        }}
      />
      <div className="line">
        {kind === 'blessing' && (
          <label>
            {t('trajectory')}
            <select value={p.trajectory} onChange={(e) => (p.trajectory = e.currentTarget.value)}>
              <option value="left">{t('left')}</option>
              <option value="right">{t('right')}</option>
            </select>
          </label>
        )}
        <small className={count > limit ? 'notice' : ''}>
          {count} / {limit}
        </small>
      </div>
      {(offline || blocked || error) && (
        <p className="notice" role="alert">
          {offline ? t('offline') : blocked ? t('paused') : error}
        </p>
      )}
      <div className="composer-send" ref={submit}>
        {plain ? (
          <button className="main-btn" disabled={disabled} onClick={sendNative}>
            {sending ? t('sending') : t(kind)}
          </button>
        ) : (
          <GlassActionButton
            className="main-btn"
            size="lg"
            aria-label={t(kind)}
            disabled={disabled}
            pendingLabel={t('sending')}
            onAction={send}
            onActionError={failure}
            errorLabel={t(kind)}
            resetAfter={100}
          >
            {t(kind)}
          </GlassActionButton>
        )}
      </div>
      {kind === 'blessing' && (
        <button disabled={sending} onClick={() => s.open('history')}>
          {t('history')}
        </button>
      )}
    </>
  )
}
