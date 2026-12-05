import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { Avatar } from '../components/Avatar'
import { Screen } from '../components/Screen'
import { AI_COUNT, type Game } from '../game/engine'
import { sfx } from '../game/sfx'

export function LobbyScreen({ game, onStart }: { game: Game; onStart: () => void }) {
  const [joined, setJoined] = useState(0)
  const [warn, setWarn] = useState(false)

  useEffect(() => {
    const timers: number[] = []
    game.suspects.forEach((_, i) => {
      timers.push(
        window.setTimeout(() => {
          setJoined(i + 1)
          sfx.pop()
        }, 350 + i * 260),
      )
    })
    timers.push(
      window.setTimeout(() => {
        setWarn(true)
        sfx.caught()
      }, 350 + game.suspects.length * 260 + 350),
    )
    return () => timers.forEach(clearTimeout)
  }, [game])

  return (
    <Screen className="lobby-screen">
      <div className="lobby-head">
        <span className="pill">
          <span className="live-dot" /> {game.mode === 'daily' ? `Daily #${game.dayNumber}` : 'Quick play'}
        </span>
        <h2 className="screen-title">{joined < game.suspects.length ? 'Players joining…' : 'Room full'}</h2>
      </div>

      <div className="lobby-grid">
        {game.suspects.map((s, i) => (
          <div key={s.id} className="lobby-slot">
            <AnimatePresence>
              {i < joined ? (
                <motion.div
                  className="lobby-player"
                  initial={{ scale: 0, rotate: -20, opacity: 0 }}
                  animate={{ scale: 1, rotate: 0, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 500, damping: 17 }}
                >
                  <Avatar suspect={s} size={68} />
                  <span className="lobby-name">{s.name}</span>
                </motion.div>
              ) : (
                <motion.div className="lobby-empty" exit={{ opacity: 0 }}>
                  <span className="dots">
                    <i />
                    <i />
                    <i />
                  </span>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        ))}
      </div>

      <div className="lobby-foot">
        <AnimatePresence>
          {warn && (
            <motion.div
              className="warning"
              initial={{ opacity: 0, scale: 0.9, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ type: 'spring', stiffness: 300, damping: 18 }}
            >
              <span className="glitch warning-text" data-text={`${AI_COUNT} of them are not human.`}>
                {AI_COUNT} of them are not human.
              </span>
            </motion.div>
          )}
        </AnimatePresence>
        <AnimatePresence>
          {warn && (
            <motion.button
              className="btn btn-primary btn-xl"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.5, type: 'spring', stiffness: 220, damping: 20 }}
              whileTap={{ scale: 0.96 }}
              onClick={() => {
                sfx.pop()
                onStart()
              }}
            >
              Start round 1
            </motion.button>
          )}
        </AnimatePresence>
      </div>
    </Screen>
  )
}
