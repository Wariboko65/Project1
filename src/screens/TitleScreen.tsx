import { motion } from 'framer-motion'
import { useMemo } from 'react'
import { Avatar } from '../components/Avatar'
import { Screen } from '../components/Screen'
import { dayNumber, dayStreak, loadStats, todayKey, type Suspect } from '../game/engine'
import { PALETTE } from '../game/content'
import { sfx } from '../game/sfx'

const ORBIT: Pick<Suspect, 'id' | 'color' | 'face'>[] = [0, 1, 2, 3, 4, 5].map((i) => ({
  id: `o${i}`,
  color: PALETTE[(i * 3) % PALETTE.length],
  face: { eyes: (i % 4) as 0, mouth: ((i + 2) % 4) as 0, shape: (i % 3) as 0 },
}))

export function TitleScreen({
  onDaily,
  onQuick,
  onParty,
  onHowTo,
  onTv,
}: {
  onDaily: () => void
  onQuick: () => void
  onParty: () => void
  onHowTo: () => void
  onTv: () => void
}) {
  const stats = useMemo(loadStats, [])
  const playedToday = stats.lastDaily === todayKey()
  const robotIndex = useMemo(() => Math.floor(Math.random() * ORBIT.length), [])

  return (
    <Screen className="title-screen">
      <div className="orbit" aria-hidden>
        {ORBIT.map((s, i) => {
          const angle = (i / ORBIT.length) * Math.PI * 2 - Math.PI / 2
          return (
            <motion.div
              key={s.id}
              className="orbit-item"
              style={{ left: `${50 + Math.cos(angle) * 40}%`, top: `${50 + Math.sin(angle) * 40}%` }}
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: 1, opacity: 1, y: [0, -8, 0] }}
              transition={{
                scale: { type: 'spring', stiffness: 400, damping: 15, delay: 0.25 + i * 0.07 },
                opacity: { delay: 0.25 + i * 0.07 },
                y: { duration: 3 + (i % 3) * 0.6, repeat: Infinity, ease: 'easeInOut', delay: i * 0.3 },
              }}
            >
              <Avatar suspect={s} size={i === robotIndex ? 62 : 54} state={i === robotIndex ? 'robot' : 'idle'} />
            </motion.div>
          )
        })}
        <motion.div
          className="logo"
          initial={{ scale: 0.6, opacity: 0, rotate: -6 }}
          animate={{ scale: 1, opacity: 1, rotate: -3 }}
          transition={{ type: 'spring', stiffness: 260, damping: 14, delay: 0.05 }}
        >
          <span className="logo-small">who's the</span>
          <span className="logo-big glitch" data-text="AI?">
            AI?
          </span>
        </motion.div>
      </div>

      <motion.p
        className="tagline"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.7 }}
      >
        Six players answer. Two of them aren't human.
        <br />
        Find the machines before they fool you.
      </motion.p>

      <motion.div
        className="cta-stack"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.85, type: 'spring', stiffness: 200, damping: 20 }}
      >
        <motion.button
          className="btn btn-primary btn-xl"
          whileTap={{ scale: 0.96 }}
          onClick={() => {
            sfx.pop()
            onDaily()
          }}
        >
          <span>Daily #{dayNumber()}</span>
          <span className="btn-sub">{playedToday ? (stats.lastDailyWin ? 'Solved ✓ · play again' : 'Try again') : 'Same suspects for everyone today'}</span>
        </motion.button>
        <div className="row-2">
          <motion.button
            className="btn btn-ghost"
            whileTap={{ scale: 0.96 }}
            onClick={() => {
              sfx.pop()
              onQuick()
            }}
          >
            <span>Quick play</span>
            <span className="btn-sub">Fresh AI players</span>
          </motion.button>
          <motion.button
            className="btn btn-ghost btn-accent"
            whileTap={{ scale: 0.96 }}
            onClick={() => {
              sfx.pop()
              onParty()
            }}
          >
            <span>With friends</span>
            <span className="btn-sub">Rooms of 2–8</span>
          </motion.button>
        </div>
        <button
          className="link-btn"
          onClick={() => {
            sfx.tap()
            onHowTo()
          }}
        >
          How to play
        </button>
        <button
          className="link-btn"
          onClick={() => {
            sfx.tap()
            onTv()
          }}
        >
          📺 Play on a TV
        </button>
      </motion.div>

      {(stats.played > 0 || dayStreak(stats) > 0) && (
        <motion.div className="mini-stats" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.1 }}>
          {dayStreak(stats) > 0 && (
            <span className="streak-chip" title={stats.lastPlayedDay === todayKey() ? 'Played today' : 'Play today to keep it going'}>
              🔥 <b>{dayStreak(stats)}</b> day{dayStreak(stats) === 1 ? '' : 's'}
              {stats.lastPlayedDay !== todayKey() && <span className="streak-warn"> · play today!</span>}
            </span>
          )}
          {stats.played > 0 && (
            <>
              <span>
                <b>{stats.played}</b> played
              </span>
              <span>
                <b>{Math.round((stats.wins / stats.played) * 100)}%</b> win
              </span>
              <span>
                <b>{stats.streak}</b> win streak
              </span>
            </>
          )}
        </motion.div>
      )}
    </Screen>
  )
}
