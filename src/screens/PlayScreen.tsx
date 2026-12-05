import { AnimatePresence, motion, useAnimationControls } from 'framer-motion'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnswerFeed, Hud, QuestionCard, RevealOverlay, SuspectStrip, VoteDock, type SeatLike } from '../components/GameParts'
import { HUMAN_PROTESTS } from '../game/content'
import { AI_COUNT, START_LIVES, VOTE_SECONDS, currentQuestion, eliminate, nextRound, type Answer, type Game, type Outcome, type Suspect } from '../game/engine'
import { markSeen } from '../game/seen'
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

const toSeat = (s: Suspect): SeatLike => ({
  id: s.id,
  name: s.name,
  color: s.color,
  face: s.face,
  alive: s.alive,
  revealed: s.alive ? null : s.isAI ? 'ai' : 'human',
})

/** Offline game (Daily + fallback Quick play): scripted answers, runs fully on the device. */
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
  const [burst, setBurst] = useState(0)
  const voteStart = useRef(0)
  const shake = useAnimationControls()

  const question = currentQuestion(game)
  const seats = useMemo(() => game.suspects.map(toSeat), [game.suspects])
  const byId = useMemo(() => Object.fromEntries(seats.map((s) => [s.id, s])), [seats])
  const caught = game.suspects.filter((s) => s.isAI && !s.alive).length

  useEffect(() => {
    if (game.mode !== 'daily') markSeen(question.id)
  }, [question.id, game.mode])

  useEffect(() => {
    if (phase !== 'intro') return
    sfx.pop()
    const t = window.setTimeout(() => {
      setShown(0)
      setPhase('answering')
    }, 1700)
    return () => clearTimeout(t)
  }, [phase, game.round])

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
    if (phase === 'answering') setShown(game.answers.length)
  }, [phase, game.answers.length])

  const pick = (id: string) => {
    if (phase !== 'voting') return
    setSelected((cur) => (cur === id ? null : id))
    sfx.select()
  }

  const confirm = () => {
    if (!selected || phase !== 'voting') return
    const seconds = (performance.now() - voteStart.current) / 1000
    const res = eliminate(game, selected, seconds)
    const suspect = game.suspects.find((s) => s.id === selected)!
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
        setBurst((b) => b + 1)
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
  const items = game.answers.map((a) => ({ seatId: a.suspectId, text: a.text }))
  const visible = phase === 'answering' ? shown : phase === 'intro' ? 0 : items.length
  const typingSeat = typingIdx >= 0 ? game.answers[typingIdx].suspectId : null
  const selSeat = selected ? byId[selected] : null

  return (
    <motion.section className="screen play-screen" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, scale: 0.98 }} transition={{ duration: 0.3 }}>
      <motion.div animate={shake} className="play-inner">
        <Hud title={`Round ${game.round}`} lives={game.lives} maxLives={START_LIVES} aiTotal={AI_COUNT} aiCaught={caught} onBack={onQuit} />
        <SuspectStrip seats={seats} selected={selected} votable={phase === 'voting'} typingIds={typingSeat ? new Set([typingSeat]) : undefined} onPick={pick} />
        <QuestionCard id={question.id} round={game.round} prompt={question.prompt} big={phase === 'intro'} />
        <AnswerFeed
          roundKey={game.round}
          items={items}
          seatsById={byId}
          visibleCount={visible}
          typingSeatIds={typingSeat ? [typingSeat] : []}
          selected={selected}
          votable={phase === 'voting'}
          onPick={pick}
          onSkip={skip}
        />
        <div className="dock">
          <AnimatePresence mode="wait">
            {phase === 'answering' && (
              <motion.button key="skip" className="link-btn" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={skip}>
                Tap to skip ▸▸
              </motion.button>
            )}
            {(phase === 'voting' || phase === 'suspense') && (
              <VoteDock
                key="vote"
                fraction={remaining / VOTE_SECONDS}
                urgent={remaining <= 5}
                label={bonus > 0 ? `+${bonus} speed bonus` : 'No bonus, take your time'}
                button={selSeat ? `Eliminate ${selSeat.name}` : 'Tap who you suspect'}
                disabled={!selected || phase !== 'voting'}
                onConfirm={confirm}
              />
            )}
          </AnimatePresence>
        </div>
      </motion.div>

      <AnimatePresence>
        {(phase === 'suspense' || phase === 'reveal') && selSeat && (
          <RevealOverlay
            seat={byId[selSeat.id]}
            stage={phase === 'reveal' && reveal ? 'done' : 'scanning'}
            verdict={reveal?.wasAI ? 'ai' : 'human'}
            sub={
              reveal?.wasAI ? (
                `You caught ${reveal.suspect.name}.`
              ) : (
                <>
                  {reveal?.suspect.name} was a real person. <span className="minus">−1 ♥</span>
                </>
              )
            }
            tell={reveal?.wasAI ? reveal.answer?.tell : null}
            quote={reveal && !reveal.wasAI ? reveal.protest : null}
            button={reveal ? (reveal.outcome === 'continue' ? 'Next round' : 'See results') : undefined}
            onButton={proceed}
            burst={burst}
          />
        )}
      </AnimatePresence>
    </motion.section>
  )
}
