import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useRef, type ReactNode } from 'react'
import type { FaceView } from '../shared/protocol'
import { Avatar } from './Avatar'
import { Confetti } from './Confetti'
import { MuteButton } from './MuteButton'

export interface SeatLike {
  id: string
  name: string
  color: string
  face: FaceView
  alive: boolean
  /** Known identity once voted out. */
  revealed: 'ai' | 'human' | null
  isYou?: boolean
}

const avatarState = (s: SeatLike, typing: boolean) =>
  !s.alive ? (s.revealed === 'ai' ? 'robot' : 'human-out') : typing ? 'typing' : 'idle'

// ---------- HUD ----------

export function Hud({
  title,
  lives,
  maxLives,
  aiTotal,
  aiCaught,
  onBack,
  backLabel = 'Quit to menu',
}: {
  title: string
  lives: number
  maxLives: number
  aiTotal: number
  aiCaught: number
  onBack: () => void
  backLabel?: string
}) {
  return (
    <header className="hud">
      <button className="icon-btn" aria-label={backLabel} onClick={onBack}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
          <path d="M15 6l-6 6 6 6" />
        </svg>
      </button>
      <div className="hud-center">
        <span className="hud-round">{title}</span>
        <div className="hud-meta">
          <span className="lives" aria-label={`${lives} lives left`}>
            {Array.from({ length: maxLives }).map((_, i) => (
              <motion.span
                key={i}
                className={`heart ${i < lives ? 'on' : 'off'}`}
                animate={i < lives ? { scale: 1 } : { scale: [1.6, 0.9, 1] }}
                transition={{ duration: 0.4 }}
              >
                ♥
              </motion.span>
            ))}
          </span>
          <span className="ai-track" aria-label={`${aiCaught} of ${aiTotal} AIs caught`}>
            {Array.from({ length: aiTotal }).map((_, i) => (
              <motion.span key={i} className={`chip ${i < aiCaught ? 'on' : ''}`} animate={i < aiCaught ? { scale: [1, 1.5, 1], rotate: [0, -12, 0] } : {}}>
                AI
              </motion.span>
            ))}
          </span>
        </div>
      </div>
      <MuteButton />
    </header>
  )
}

// ---------- Suspect strip ----------

export function SuspectStrip({
  seats,
  selected,
  votable,
  typingIds,
  onPick,
}: {
  seats: SeatLike[]
  selected: string | null
  votable: boolean
  typingIds?: Set<string>
  onPick: (id: string) => void
}) {
  return (
    <div className="strip" role="list" style={{ gridTemplateColumns: `repeat(${Math.max(seats.length, 5)}, minmax(0, 1fr))` }}>
      {seats.map((s) => {
        const canPick = votable && s.alive && !s.isYou
        const isSel = selected === s.id
        return (
          <motion.button
            key={s.id}
            role="listitem"
            className={`strip-item ${isSel ? 'selected' : ''} ${!s.alive ? 'out' : ''} ${canPick ? 'votable' : ''} ${s.isYou ? 'you' : ''}`}
            onClick={() => canPick && onPick(s.id)}
            disabled={!canPick}
            animate={isSel ? { y: -4 } : { y: 0 }}
            whileTap={canPick ? { scale: 0.92 } : undefined}
            aria-label={`${s.name}${s.isYou ? ' (you)' : ''}${!s.alive ? (s.revealed === 'ai' ? ', caught AI' : ', eliminated human') : ''}`}
          >
            <Avatar suspect={s} size={44} state={avatarState(s, !!typingIds?.has(s.id))} />
            <span className="strip-name">{s.name}</span>
            {s.isYou && s.alive && <span className="strip-badge you">YOU</span>}
            {!s.alive && <span className={`strip-badge ${s.revealed === 'ai' ? 'ai' : 'human'}`}>{s.revealed === 'ai' ? 'AI' : 'HUMAN'}</span>}
          </motion.button>
        )
      })}
    </div>
  )
}

// ---------- Question ----------

export function QuestionCard({ id, round, prompt, big }: { id: string; round: number; prompt: string; big: boolean }) {
  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={`${round}-${id}`}
        className={`question ${big ? 'question-intro' : ''}`}
        layout
        initial={{ opacity: 0, scale: 0.85, y: 30 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, y: -20 }}
        transition={{ type: 'spring', stiffness: 260, damping: 22 }}
      >
        <span className="question-label">Question {round}</span>
        <p>{prompt}</p>
      </motion.div>
    </AnimatePresence>
  )
}

// ---------- Answer feed ----------

export interface FeedItem {
  seatId: string
  text: string
  /** Unique key when one seat has several messages in a round. */
  key?: string
  /** Small line above the message, e.g. "asks Nia" or "replying to Ravi". */
  meta?: ReactNode
  variant?: 'ask' | 'reply'
}

export function AnswerFeed({
  roundKey,
  items,
  seatsById,
  visibleCount,
  typingSeatIds,
  selected,
  votable,
  onPick,
  onSkip,
  children,
}: {
  roundKey: string | number
  items: FeedItem[]
  seatsById: Record<string, SeatLike>
  visibleCount: number
  /** Seats shown with a "typing…" bubble below the visible answers. */
  typingSeatIds: string[]
  selected: string | null
  votable: boolean
  onPick: (seatId: string) => void
  onSkip?: () => void
  children?: ReactNode
}) {
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [visibleCount, typingSeatIds.length])

  return (
    <div className="feed" onClick={onSkip}>
      {children}
      <AnimatePresence initial={false}>
        {items.slice(0, visibleCount).map((a) => {
          const s = seatsById[a.seatId]
          if (!s) return null
          const isSel = selected === s.id
          const canPick = votable && s.alive && !s.isYou
          return (
            <motion.button
              key={a.key ?? `${roundKey}-${a.seatId}`}
              layout
              className={`bubble-row ${a.variant ?? ''} ${isSel ? 'selected' : ''} ${!s.alive ? 'out' : ''} ${canPick ? 'votable' : ''} ${s.isYou ? 'mine' : ''}`}
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ type: 'spring', stiffness: 420, damping: 30 }}
              onClick={(e) => {
                e.stopPropagation()
                if (canPick) onPick(s.id)
                else onSkip?.()
              }}
            >
              <Avatar suspect={s} size={34} state={avatarState(s, false)} />
              <div className="bubble" style={{ ['--accent' as string]: s.color }}>
                <span className="bubble-name">
                  {s.name}
                  {s.isYou && s.name !== 'You' && <span className="bubble-you"> · you</span>}
                  {a.meta && <span className="bubble-meta"> {a.meta}</span>}
                </span>
                <span className="bubble-text">{a.text}</span>
              </div>
              <AnimatePresence>
                {isSel && (
                  <motion.span
                    className="accuse-tag"
                    initial={{ scale: 0, rotate: 20 }}
                    animate={{ scale: 1, rotate: -8 }}
                    exit={{ scale: 0 }}
                    transition={{ type: 'spring', stiffness: 500, damping: 18 }}
                  >
                    SUS
                  </motion.span>
                )}
              </AnimatePresence>
            </motion.button>
          )
        })}
        {typingSeatIds.map((sid) => {
          const s = seatsById[sid]
          if (!s) return null
          return (
            <motion.div
              key={`typing-${roundKey}-${sid}`}
              className="bubble-row typing-row"
              layout
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, transition: { duration: 0.08 } }}
            >
              <Avatar suspect={s} size={34} state="typing" />
              <div className="bubble bubble-typing">
                <span className="dots">
                  <i />
                  <i />
                  <i />
                </span>
              </div>
            </motion.div>
          )
        })}
      </AnimatePresence>
      <div ref={end} />
    </div>
  )
}

// ---------- Vote dock ----------

export function VoteDock({
  fraction,
  urgent,
  label,
  button,
  disabled,
  onConfirm,
}: {
  fraction: number | null
  urgent: boolean
  label: string
  button: string
  disabled: boolean
  onConfirm: () => void
}) {
  return (
    <motion.div
      className="vote-dock"
      initial={{ opacity: 0, y: 30 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 30 }}
      transition={{ type: 'spring', stiffness: 300, damping: 26 }}
    >
      <div className="timer">
        {fraction !== null && (
          <div className="timer-track">
            <motion.div className={`timer-fill ${urgent ? 'urgent' : ''}`} style={{ scaleX: Math.max(0, Math.min(1, fraction)) }} />
          </div>
        )}
        <span className="timer-label">{label}</span>
      </div>
      <motion.button
        className="btn btn-danger btn-xl"
        disabled={disabled}
        onClick={onConfirm}
        whileTap={{ scale: 0.96 }}
        animate={!disabled ? { scale: [1, 1.04, 1] } : { scale: 1 }}
        transition={{ duration: 0.3 }}
      >
        {button}
      </motion.button>
    </motion.div>
  )
}

// ---------- Reveal overlay ----------

export function RevealOverlay({
  seat,
  stage,
  verdict,
  sub,
  tell,
  quote,
  button,
  onButton,
  footer,
  burst,
}: {
  seat: SeatLike | null
  stage: 'scanning' | 'done'
  verdict: 'ai' | 'human' | 'hung'
  sub: ReactNode
  tell?: string | null
  quote?: string | null
  button?: string
  onButton?: () => void
  footer?: ReactNode
  burst: number
}) {
  const done = stage === 'done'
  const cls = done ? (verdict === 'ai' ? 'is-ai' : verdict === 'human' ? 'is-human' : 'is-hung') : 'scanning'
  const title = verdict === 'ai' ? 'AI DETECTED' : verdict === 'human' ? 'HUMAN' : 'NO MAJORITY'
  return (
    <motion.div className="overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <Confetti fire={done && verdict === 'ai' ? burst : 0} colors={['#FF3DFF', '#C6FF3D', '#ffffff', '#38BDF8']} />
      <motion.div
        className={`reveal-card ${cls}`}
        initial={{ scale: 0.7, y: 40, opacity: 0 }}
        animate={{ scale: 1, y: 0, opacity: 1 }}
        exit={{ scale: 0.9, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 260, damping: 20 }}
      >
        <div className="reveal-avatar">
          {!done && <div className="scanline" />}
          {seat ? (
            <motion.div
              key={stage}
              initial={done ? { rotateY: 90 } : false}
              animate={{ rotateY: 0 }}
              transition={{ type: 'spring', stiffness: 200, damping: 14 }}
            >
              <Avatar suspect={seat} size={112} state={done && verdict === 'ai' ? 'robot' : 'idle'} />
            </motion.div>
          ) : (
            <div className="hung-mark" aria-hidden>
              ?
            </div>
          )}
        </div>

        {!done && seat && (
          <motion.p className="scanning-text" animate={{ opacity: [0.4, 1, 0.4] }} transition={{ duration: 0.8, repeat: Infinity }}>
            Scanning {seat.name}…
          </motion.p>
        )}

        {done && (
          <motion.div className="reveal-body" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }}>
            <motion.h2
              className={`verdict ${verdict === 'ai' ? 'glitch' : ''}`}
              data-text={title}
              initial={{ scale: 2.2, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 400, damping: 16 }}
            >
              {title}
            </motion.h2>
            <p className="reveal-sub">{sub}</p>
            {tell && (
              <div className="tell">
                <span className="tell-label">The tell</span>
                <span>{tell}</span>
              </div>
            )}
            {quote && <blockquote className="protest">“{quote}”</blockquote>}
            {button && onButton && (
              <motion.button className="btn btn-primary btn-xl" whileTap={{ scale: 0.96 }} onClick={onButton} autoFocus>
                {button}
              </motion.button>
            )}
            {footer && <div className="reveal-footer">{footer}</div>}
          </motion.div>
        )}
      </motion.div>
    </motion.div>
  )
}
