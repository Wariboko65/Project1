import { animate, motion, useMotionValue, useTransform } from 'framer-motion'
import { useEffect, useState } from 'react'
import { Avatar } from '../components/Avatar'
import { Confetti } from '../components/Confetti'
import { Screen } from '../components/Screen'
import { dayStreak, shareText, type Game, type Outcome, type Stats } from '../game/engine'
import { downloadCard, shareResult, type CardData } from '../game/share'
import { sfx } from '../game/sfx'

function useCountdownToMidnight() {
  const calc = () => {
    const now = new Date()
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
    const ms = next.getTime() - now.getTime()
    const h = Math.floor(ms / 3.6e6)
    const m = Math.floor((ms % 3.6e6) / 6e4)
    const s = Math.floor((ms % 6e4) / 1000)
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  }
  const [t, setT] = useState(calc)
  useEffect(() => {
    const id = window.setInterval(() => setT(calc()), 1000)
    return () => clearInterval(id)
  }, [])
  return t
}

export function ResultScreen({
  game,
  outcome,
  points,
  stats,
  onAgain,
  onHome,
}: {
  game: Game
  outcome: Outcome
  points: number
  stats: Stats
  onAgain: () => void
  onHome: () => void
}) {
  const won = outcome === 'win'
  const count = useMotionValue(0)
  const rounded = useTransform(count, (v) => Math.round(v).toLocaleString())
  const [copied, setCopied] = useState(false)
  const countdown = useCountdownToMidnight()

  useEffect(() => {
    const c = animate(count, points, { duration: 1.4, ease: [0.22, 1, 0.36, 1], delay: 0.4 })
    return () => c.stop()
  }, [count, points])

  const card: CardData = {
    kicker: game.mode === 'daily' ? `Daily #${game.dayNumber}` : 'Quick play',
    title: won ? 'Case closed.' : 'They fooled me.',
    won,
    trail: game.history.map((h) => h.wasAI),
    lines: [`${points.toLocaleString()} points`, dayStreak(stats) > 1 ? `🔥 ${dayStreak(stats)}-day streak` : won ? `Both AIs caught in ${game.history.length} votes` : 'The AIs got away'],
  }
  const share = async () => {
    sfx.tap()
    const res = await shareResult(shareText(game, outcome, points), card)
    if (res === 'copied') {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    }
  }

  const winPct = stats.played ? Math.round((stats.wins / stats.played) * 100) : 0

  return (
    <Screen className="result-screen">
      <Confetti fire={won ? 1 : 0} />
      <motion.div
        className={`result-hero ${won ? 'won' : 'lost'}`}
        initial={{ scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 220, damping: 14 }}
      >
        <span className="result-kicker">{game.mode === 'daily' ? `Daily #${game.dayNumber}` : 'Quick play'}</span>
        <h1 className={`result-title ${won ? '' : 'glitch'}`} data-text={won ? 'Case closed.' : 'They fooled you.'}>
          {won ? 'Case closed.' : 'They fooled you.'}
        </h1>
        <p className="muted">
          {won ? `Both AIs caught in ${game.history.length} rounds.` : 'You ran out of lives before finding both AIs.'}
        </p>
        <div className="score">
          <motion.span className="score-num">{rounded}</motion.span>
          <span className="score-label">points</span>
        </div>
      </motion.div>

      <motion.div className="card lineup" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5 }}>
        <h3>The lineup</h3>
        <div className="lineup-grid">
          {game.suspects.map((s, i) => (
            <motion.div
              key={s.id}
              className={`lineup-item ${s.isAI ? 'ai' : ''}`}
              initial={{ opacity: 0, rotateY: 90 }}
              animate={{ opacity: 1, rotateY: 0 }}
              transition={{ delay: 0.7 + i * 0.12, type: 'spring', stiffness: 200, damping: 16 }}
            >
              <Avatar suspect={s} size={46} state={s.isAI ? 'robot' : s.alive ? 'idle' : 'human-out'} />
              <span className="lineup-name">{s.name}</span>
              <span className={`lineup-tag ${s.isAI ? 'ai' : ''}`}>{s.isAI ? (s.alive ? 'AI · escaped' : 'AI · caught') : 'human'}</span>
            </motion.div>
          ))}
        </div>
      </motion.div>

      <motion.div className="stats-row" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.2 }}>
        {[
          [stats.played, 'played'],
          [`${winPct}%`, 'win rate'],
          [`🔥 ${dayStreak(stats)}`, 'day streak'],
          [stats.best.toLocaleString(), 'best'],
        ].map(([v, l]) => (
          <div key={l as string} className="stat">
            <b>{v}</b>
            <span>{l}</span>
          </div>
        ))}
      </motion.div>

      <motion.div className="cta-stack" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.3 }}>
        <motion.button className="btn btn-primary btn-xl" whileTap={{ scale: 0.96 }} onClick={share}>
          {copied ? 'Copied! Paste it anywhere' : 'Share result'}
        </motion.button>
        <div className="row-2">
          <motion.button
            className="btn btn-ghost"
            whileTap={{ scale: 0.96 }}
            onClick={() => {
              sfx.pop()
              onAgain()
            }}
          >
            Play again
          </motion.button>
          <motion.button
            className="btn btn-ghost"
            whileTap={{ scale: 0.96 }}
            onClick={() => {
              sfx.tap()
              onHome()
            }}
          >
            Home
          </motion.button>
        </div>
        <button className="link-btn save-card" onClick={() => void downloadCard(card)}>
          Save result image
        </button>
        {game.mode === 'daily' && <p className="muted small center">Next daily in {countdown}</p>}
      </motion.div>
    </Screen>
  )
}
