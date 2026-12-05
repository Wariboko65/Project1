import { AnimatePresence, motion, useAnimationControls } from 'framer-motion'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Avatar } from '../components/Avatar'
import { Confetti } from '../components/Confetti'
import { MuteButton } from '../components/MuteButton'
import { HUMAN_PROTESTS } from '../game/content'
import {
  AI_COUNT,
  START_LIVES,
  VOTE_SECONDS,
  currentQuestion,
  eliminate,
  nextRound,
  type Answer,
  type Game,
  type Outcome,
  type Suspect,
} from '../game/engine'
import { sfx } from '../game/sfx'

type Phase = 'intro' | 'answering' | 'voting' | 'suspense' | 'reveal'

interface Reveal {
  suspect: Suspect
  answer?: Answer
  wasAI: boolean
  outcome: Outcome
  next: Game
  protest: string
}

const typingMs = (text: string) => Math.min(1500, Math.max(650, 420 + text.length * 11))

export function PlayScreen({
  initial,
  onFinish,
  onQuit,
}: {
  initial: Game
  onFinish: (g: Game, o: Outcome) => void
  onQuit: () => void
}) {
  const [game, setGame] = useState(initial)
  const [phase, setPhase] = useState<Phase>('intro')
  const [shown, setShown] = useState(0)
  const [selected, setSelected] = useState<string | null>(null)
  const [elapsed, setElapsed] = useState(0)
  const [reveal, setReveal] = useState<Reveal | null>(null)
  const [confetti, setConfetti] = useState(0)
  const voteStart = useRef(0)
  const feedEnd = useRef<HTMLDivElement>(null)
  const shake = useAnimationControls()

  const question = currentQuestion(game)
  const byId = useMemo(() => Object.fromEntries(game.suspects.map((s) => [s.id, s])), [game.suspects])
  const caught = game.suspects.filter((s) => s.isAI && !s.alive).length

  // intro -> answering
  useEffect(() => {
    if (phase !== 'intro') return
    sfx.pop()
    const t = window.setTimeout(() => {
      setShown(0)
      setPhase('answering')
    }, 1700)
    return () => clearTimeout(t)
  }, [phase, game.round])

  // reveal answers one by one, with typing indicator + key clicks
  useEffect(() => {
    if (phase !== 'answering') return
    if (shown >= game.answers.length) {
      const t = window.setTimeout(() => {
        voteStart.current = performance.now()
        setElapsed(0)
        setPhase('voting')
      }, 350)
      return () => clearTimeout(t)
    }
    const keys = window.setInterval(() => Math.random() < 0.55 && sfx.key(), 85)
    const t = window.setTimeout(() => {
      setShown((n) => n + 1)
      sfx.message()
    }, typingMs(game.answers[shown].text))
    return () => {
      clearTimeout(t)
      clearInterval(keys)
    }
  }, [phase, shown, game.answers])

  // keep newest message in view
  useEffect(() => {
    feedEnd.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [shown, phase])

  // vote timer
  useEffect(() => {
    if (phase !== 'voting') return
    let lastWhole = -1
    const id = window.setInterval(() => {
      const e = (performance.now() - voteStart.current) / 1000
      setElapsed(e)
      const remaining = Math.ceil(VOTE_SECONDS - e)
      if (remaining <= 5 && remaining > 0 && remaining !== lastWhole) {
        lastWhole = remaining
        sfx.tick()
      }
    }, 100)
    return () => clearInterval(id)
  }, [phase])

  const skip = useCallback(() => {
    if (phase === 'answering') {
      setShown(game.answers.length)
    }
  }, [phase, game.answers.length])

  const pick = (id: string) => {
    if (phase !== 'voting') return
    const s = byId[id]
    if (!s?.alive) return
    setSelected((cur) => (cur === id ? null : id))
    sfx.select()
  }

  const confirm = () => {
    if (!selected || phase !== 'voting') return
    const seconds = (performance.now() - voteStart.current) / 1000
    const res = eliminate(game, selected, seconds)
    const suspect = byId[selected]
    setPhase('suspense')
    sfx.drumroll()
    window.setTimeout(() => {
      setReveal({
        suspect,
        answer: game.answers.find((a) => a.suspectId === selected),
        wasAI: res.wasAI,
        outcome: res.outcome,
        next: res.game,
        protest: HUMAN_PROTESTS[(game.round + suspect.name.length) % HUMAN_PROTESTS.length],
      })
      setGame((g) => ({ ...g, suspects: res.game.suspects, lives: res.game.lives }))
      setPhase('reveal')
      if (res.wasAI) {
        sfx.caught()
        setConfetti((c) => c + 1)
      } else {
        sfx.wrong()
        void shake.start({ x: [0, -14, 12, -9, 6, -3, 0], transition: { duration: 0.5 } })
      }
    }, 1250)
  }

  const proceed = () => {
    if (!reveal) return
    sfx.tap()
    if (reveal.outcome !== 'continue') {
      if (reveal.outcome === 'win') sfx.win()
      else sfx.lose()
      onFinish(reveal.next, reveal.outcome)
      return
    }
    setGame(nextRound(reveal.next))
    setReveal(null)
    setSelected(null)
    setPhase('intro')
  }

  const remaining = Math.max(0, VOTE_SECONDS - elapsed)
  const bonus = Math.round(remaining) * 10
  const typingIdx = phase === 'answering' && shown < game.answers.length ? shown : -1
  const visible = game.answers.slice(0, phase === 'answering' ? shown : game.answers.length)

  return (
    <motion.section
      className="screen play-screen"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 0.98 }}
      transition={{ duration: 0.3 }}
    >
      <Confetti fire={confetti} colors={['#FF3DFF', '#C6FF3D', '#ffffff', '#38BDF8']} />
      <motion.div animate={shake} className="play-inner">
        {/* HUD */}
        <header className="hud">
          <button className="icon-btn" aria-label="Quit to menu" onClick={onQuit}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <path d="M15 6l-6 6 6 6" />
            </svg>
          </button>
          <div className="hud-center">
            <span className="hud-round">Round {game.round}</span>
            <div className="hud-meta">
              <span className="lives" aria-label={`${game.lives} lives left`}>
                {Array.from({ length: START_LIVES }).map((_, i) => (
                  <motion.span
                    key={i}
                    className={`heart ${i < game.lives ? 'on' : 'off'}`}
                    animate={i < game.lives ? { scale: 1 } : { scale: [1.6, 0.9, 1] }}
                    transition={{ duration: 0.4 }}
                  >
                    ♥
                  </motion.span>
                ))}
              </span>
              <span className="ai-track" aria-label={`${caught} of ${AI_COUNT} AIs caught`}>
                {Array.from({ length: AI_COUNT }).map((_, i) => (
                  <motion.span
                    key={i}
                    className={`chip ${i < caught ? 'on' : ''}`}
                    animate={i < caught ? { scale: [1, 1.5, 1], rotate: [0, -12, 0] } : {}}
                  >
                    AI
                  </motion.span>
                ))}
              </span>
            </div>
          </div>
          <MuteButton />
        </header>

        {/* Suspect strip */}
        <div className="strip" role="list">
          {game.suspects.map((s) => {
            const isSel = selected === s.id
            const state = !s.alive ? (s.isAI ? 'robot' : 'human-out') : typingIdx >= 0 && game.answers[typingIdx]?.suspectId === s.id ? 'typing' : 'idle'
            return (
              <motion.button
                key={s.id}
                role="listitem"
                className={`strip-item ${isSel ? 'selected' : ''} ${!s.alive ? 'out' : ''} ${phase === 'voting' && s.alive ? 'votable' : ''}`}
                onClick={() => pick(s.id)}
                disabled={phase !== 'voting' || !s.alive}
                animate={isSel ? { y: -4 } : { y: 0 }}
                whileTap={phase === 'voting' && s.alive ? { scale: 0.92 } : undefined}
                aria-label={`${s.name}${!s.alive ? (s.isAI ? ', caught AI' : ', eliminated human') : ''}`}
              >
                <Avatar suspect={s} size={44} state={state} />
                <span className="strip-name">{s.name}</span>
                {!s.alive && <span className={`strip-badge ${s.isAI ? 'ai' : 'human'}`}>{s.isAI ? 'AI' : 'HUMAN'}</span>}
              </motion.button>
            )
          })}
        </div>

        {/* Question */}
        <AnimatePresence mode="wait">
          <motion.div
            key={question.id}
            className={`question ${phase === 'intro' ? 'question-intro' : ''}`}
            layout
            initial={{ opacity: 0, scale: 0.85, y: 30 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            transition={{ type: 'spring', stiffness: 260, damping: 22 }}
          >
            <span className="question-label">Question {game.round}</span>
            <p>{question.prompt}</p>
          </motion.div>
        </AnimatePresence>

        {/* Feed */}
        <div className="feed" onClick={skip}>
          <AnimatePresence initial={false}>
            {phase !== 'intro' &&
              visible.map((a) => {
                const s = byId[a.suspectId]
                const isSel = selected === s.id
                return (
                  <motion.button
                    key={`${game.round}-${a.suspectId}`}
                    layout
                    className={`bubble-row ${isSel ? 'selected' : ''} ${!s.alive ? 'out' : ''} ${phase === 'voting' && s.alive ? 'votable' : ''}`}
                    initial={{ opacity: 0, y: 16, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 30 }}
                    onClick={(e) => {
                      e.stopPropagation()
                      if (phase === 'answering') skip()
                      else pick(s.id)
                    }}
                    disabled={phase !== 'voting' && phase !== 'answering'}
                  >
                    <Avatar suspect={s} size={34} state={!s.alive ? (s.isAI ? 'robot' : 'human-out') : 'idle'} />
                    <div className="bubble" style={{ ['--accent' as string]: s.color }}>
                      <span className="bubble-name">{s.name}</span>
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
            {typingIdx >= 0 && (
              <motion.div
                key={`typing-${game.round}-${typingIdx}`}
                className="bubble-row typing-row"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, transition: { duration: 0.08 } }}
              >
                <Avatar suspect={byId[game.answers[typingIdx].suspectId]} size={34} state="typing" />
                <div className="bubble bubble-typing">
                  <span className="dots">
                    <i />
                    <i />
                    <i />
                  </span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          <div ref={feedEnd} />
        </div>

        {/* Dock */}
        <div className="dock">
          <AnimatePresence mode="wait">
            {phase === 'answering' && (
              <motion.button
                key="skip"
                className="link-btn"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={skip}
              >
                Tap to skip ▸▸
              </motion.button>
            )}
            {(phase === 'voting' || phase === 'suspense') && (
              <motion.div
                key="vote"
                className="vote-dock"
                initial={{ opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 30 }}
                transition={{ type: 'spring', stiffness: 300, damping: 26 }}
              >
                <div className="timer">
                  <div className="timer-track">
                    <motion.div
                      className={`timer-fill ${remaining <= 5 ? 'urgent' : ''}`}
                      style={{ scaleX: remaining / VOTE_SECONDS }}
                    />
                  </div>
                  <span className="timer-label">{bonus > 0 ? `+${bonus} speed bonus` : 'No bonus, take your time'}</span>
                </div>
                <motion.button
                  className="btn btn-danger btn-xl"
                  disabled={!selected || phase !== 'voting'}
                  onClick={confirm}
                  whileTap={{ scale: 0.96 }}
                  animate={selected ? { scale: [1, 1.04, 1] } : { scale: 1 }}
                  transition={{ duration: 0.3 }}
                >
                  {selected ? `Eliminate ${byId[selected].name}` : 'Tap who you suspect'}
                </motion.button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>

      {/* Suspense + reveal overlay */}
      <AnimatePresence>
        {(phase === 'suspense' || phase === 'reveal') && selected && (
          <motion.div className="overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.div
              className={`reveal-card ${phase === 'reveal' && reveal ? (reveal.wasAI ? 'is-ai' : 'is-human') : 'scanning'}`}
              initial={{ scale: 0.7, y: 40, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 260, damping: 20 }}
            >
              <div className="reveal-avatar">
                {phase === 'suspense' && <div className="scanline" />}
                <motion.div
                  key={phase}
                  initial={phase === 'reveal' ? { rotateY: 90 } : false}
                  animate={{ rotateY: 0 }}
                  transition={{ type: 'spring', stiffness: 200, damping: 14 }}
                >
                  <Avatar
                    suspect={byId[selected]}
                    size={112}
                    state={phase === 'reveal' && reveal ? (reveal.wasAI ? 'robot' : 'idle') : 'idle'}
                  />
                </motion.div>
              </div>

              {phase === 'suspense' && (
                <motion.p className="scanning-text" animate={{ opacity: [0.4, 1, 0.4] }} transition={{ duration: 0.8, repeat: Infinity }}>
                  Scanning {byId[selected].name}…
                </motion.p>
              )}

              {phase === 'reveal' && reveal && (
                <motion.div
                  className="reveal-body"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.15 }}
                >
                  <motion.h2
                    className={`verdict ${reveal.wasAI ? 'glitch' : ''}`}
                    data-text={reveal.wasAI ? 'AI DETECTED' : 'HUMAN'}
                    initial={{ scale: 2.2, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ type: 'spring', stiffness: 400, damping: 16 }}
                  >
                    {reveal.wasAI ? 'AI DETECTED' : 'HUMAN'}
                  </motion.h2>
                  {reveal.wasAI ? (
                    <>
                      <p className="reveal-sub">You caught {reveal.suspect.name}.</p>
                      {reveal.answer?.tell && (
                        <div className="tell">
                          <span className="tell-label">The tell</span>
                          <span>{reveal.answer.tell}</span>
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <p className="reveal-sub">
                        {reveal.suspect.name} was a real person. <span className="minus">−1 ♥</span>
                      </p>
                      <blockquote className="protest">“{reveal.protest}”</blockquote>
                    </>
                  )}
                  <motion.button className="btn btn-primary btn-xl" whileTap={{ scale: 0.96 }} onClick={proceed} autoFocus>
                    {reveal.outcome === 'continue' ? 'Next round' : 'See results'}
                  </motion.button>
                </motion.div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  )
}
