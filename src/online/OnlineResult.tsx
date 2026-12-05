import { animate, motion, useMotionValue, useTransform } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { Avatar } from '../components/Avatar'
import { Confetti } from '../components/Confetti'
import { Screen } from '../components/Screen'
import { dayStreak, loadStats, recordOutcome, recordPlayedToday } from '../game/engine'
import { downloadCard, shareResult, type CardData } from '../game/share'
import { sfx } from '../game/sfx'
import type { ClientMsg, RoomView } from '../shared/protocol'

export function OnlineResult({
  view,
  send,
  onLeave,
  onSoloAgain,
}: {
  view: RoomView
  send: (m: ClientMsg) => void
  onLeave: () => void
  onSoloAgain: () => void
}) {
  const result = view.result
  const won = result?.outcome === 'win'
  const solo = view.mode === 'solo'
  const count = useMotionValue(0)
  const rounded = useTransform(count, (x) => Math.round(x).toLocaleString())
  const [copied, setCopied] = useState(false)
  const recorded = useRef(false)

  useEffect(() => {
    if (!result) return
    won ? sfx.win() : sfx.lose()
    if (!recorded.current) {
      recorded.current = true
      if (solo) recordOutcome(won, result.score ?? 0, false)
      else recordPlayedToday()
    }
    if (result.score !== null) {
      const c = animate(count, result.score, { duration: 1.4, ease: [0.22, 1, 0.36, 1], delay: 0.4 })
      return () => c.stop()
    }
  }, [result, won, solo, count])

  if (!result) return null

  const da = result.doubleAgent ? result.lineup.find((x) => x.seatId === result.doubleAgent!.seatId) : null
  const daIsMe = !!result.doubleAgent && view.you.seatId === result.doubleAgent.seatId
  const card: CardData = {
    kicker: solo ? 'Quick play' : `${view.lobby.length} friends · Room ${view.code}`,
    title: won ? 'Case closed.' : solo ? 'They fooled me.' : 'They fooled us.',
    won,
    trail: result.trail,
    lines: [
      result.score !== null ? `${result.score.toLocaleString()} points` : won ? 'Every AI caught' : 'The AIs got away',
      daIsMe && result.doubleAgent?.won ? '😈 I was the Double Agent, and I won' : dayStreak(loadStats()) > 1 ? `🔥 ${dayStreak(loadStats())}-day streak` : `${result.trail.length} votes`,
    ],
  }

  const share = async () => {
    sfx.tap()
    const trail = result.trail.map((ai) => (ai ? '🤖' : '🙋')).join('')
    const verdict = won ? `Caught every AI in ${result.trail.length} votes` : 'The AIs got away'
    const text = `Who's the AI? ${solo ? '' : `(${view.lobby.length} friends) `}\n${trail}\n${verdict}${result.score !== null ? ` · ${result.score} pts` : ''}`
    const res = await shareResult(text, card)
    if (res === 'copied') {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    }
  }

  const host = view.lobby.find((p) => p.isHost)

  return (
    <Screen className="result-screen">
      <Confetti fire={won ? 1 : 0} origin={{ x: 0.5, y: 0.2 }} count={70} />
      <motion.div
        className={`result-hero ${won ? 'won' : 'lost'}`}
        initial={{ scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 220, damping: 14 }}
      >
        <span className="result-kicker">{solo ? 'Quick play' : `Room ${view.code}`}</span>
        <h1 className={`result-title ${won ? '' : 'glitch'}`} data-text={won ? 'Case closed.' : 'They fooled you.'}>
          {won ? 'Case closed.' : 'They fooled you.'}
        </h1>
        <p className="muted">
          {won
            ? `Every AI caught in ${result.trail.length} votes.`
            : result.reason === 'rounds'
              ? `The AIs stayed hidden for all ${view.maxRounds} rounds.`
              : result.reason === 'no-voters'
                ? 'Every real player was voted out.'
                : 'Out of lives: too many humans were voted out.'}
        </p>
        {result.doubleAgent && da && (
          <motion.p
            className={`double-agent-result ${result.doubleAgent.won ? 'won' : ''}`}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.6 }}
          >
            😈{' '}
            {daIsMe
              ? result.doubleAgent.won
                ? 'You were the Double Agent, and they voted you out. You win!'
                : "You were the Double Agent, but nobody fell for it."
              : result.doubleAgent.won
                ? `${da.realName ?? da.alias} was the Double Agent, and fooled you all.`
                : `${da.realName ?? da.alias} was the Double Agent, but you never fell for it.`}
          </motion.p>
        )}
        {result.score !== null && (
          <div className="score">
            <motion.span className="score-num">{rounded}</motion.span>
            <span className="score-label">points</span>
          </div>
        )}
      </motion.div>

      <motion.div className="card lineup" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5 }}>
        <h3>Who was who</h3>
        <div className="lineup-grid">
          {result.lineup.map((s, i) => (
            <motion.div
              key={s.seatId}
              className={`lineup-item ${s.kind === 'ai' ? 'ai' : ''} ${s.doubleAgent ? 'double' : ''}`}
              initial={{ opacity: 0, rotateY: 90 }}
              animate={{ opacity: 1, rotateY: 0 }}
              transition={{ delay: 0.7 + i * 0.12, type: 'spring', stiffness: 200, damping: 16 }}
            >
              <Avatar suspect={{ id: s.seatId, color: s.color, face: s.face }} size={46} state={s.kind === 'ai' ? 'robot' : s.alive ? 'idle' : 'human-out'} />
              <span className="lineup-name">{s.alias}</span>
              <span className={`lineup-tag ${s.kind === 'ai' ? 'ai' : ''}`}>
                {s.kind === 'ai' ? (s.alive ? 'AI · escaped' : 'AI · caught') : s.realName ? `${s.doubleAgent ? '😈 ' : ''}${s.realName}` : 'human'}
              </span>
            </motion.div>
          ))}
        </div>
      </motion.div>

      <motion.div className="cta-stack" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.2 }}>
        <motion.button className="btn btn-primary btn-xl" whileTap={{ scale: 0.96 }} onClick={share}>
          {copied ? 'Copied! Paste it anywhere' : 'Share result'}
        </motion.button>
        <div className="row-2">
          {solo ? (
            <motion.button
              className="btn btn-ghost"
              whileTap={{ scale: 0.96 }}
              onClick={() => {
                sfx.pop()
                onSoloAgain()
              }}
            >
              Play again
            </motion.button>
          ) : view.you.isHost ? (
            <motion.button
              className="btn btn-ghost"
              whileTap={{ scale: 0.96 }}
              onClick={() => {
                sfx.pop()
                send({ t: 'again' })
              }}
            >
              New game, same room
            </motion.button>
          ) : (
            <div className="btn btn-ghost waiting-btn">Waiting for {host?.name ?? 'host'}…</div>
          )}
          <motion.button className="btn btn-ghost" whileTap={{ scale: 0.96 }} onClick={onLeave}>
            Home
          </motion.button>
        </div>
        <button className="link-btn save-card" onClick={() => void downloadCard(card)}>
          Save result image
        </button>
      </motion.div>
    </Screen>
  )
}
