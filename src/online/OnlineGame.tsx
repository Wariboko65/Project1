import { AnimatePresence, motion } from 'framer-motion'
import { useEffect } from 'react'
import { Screen } from '../components/Screen'
import { sfx } from '../game/sfx'
import { useRoom, type OnlineIntent } from './connection'
import { OnlinePlay } from './OnlinePlay'
import { OnlineResult } from './OnlineResult'
import { RoomLobby } from './RoomLobby'

export function OnlineGame({
  intent,
  onExit,
  onUnavailable,
  onRestartSolo,
}: {
  intent: OnlineIntent
  onExit: () => void
  /** Called when the game server can't be reached at all. */
  onUnavailable: () => void
  onRestartSolo: () => void
}) {
  const room = useRoom(intent)
  const { view, status, error, waking } = room

  useEffect(() => {
    if (status === 'failed' && !view) onUnavailable()
  }, [status, view, onUnavailable])

  const exit = () => {
    sfx.tap()
    room.leave()
    onExit()
  }

  // Fatal errors (bad code, game already running, room gone).
  if (error?.fatal) {
    return (
      <Screen className="status-screen">
        <h2 className="screen-title">Can't join</h2>
        <p className="muted">{error.message}</p>
        <motion.button className="btn btn-primary" whileTap={{ scale: 0.96 }} onClick={exit}>
          Back
        </motion.button>
      </Screen>
    )
  }

  if (!view) {
    return (
      <Screen className="status-screen">
        <span className="dots big">
          <i />
          <i />
          <i />
        </span>
        <p className="muted">
          {status === 'failed'
            ? 'Game server unreachable.'
            : waking
              ? 'Waking up the game server… this can take up to a minute.'
              : intent.kind === 'join'
                ? 'Joining room…'
                : 'Setting up the room…'}
        </p>
        {status === 'failed' && (
          <motion.button className="btn btn-ghost" whileTap={{ scale: 0.96 }} onClick={exit}>
            Back
          </motion.button>
        )}
      </Screen>
    )
  }

  return (
    <>
      <AnimatePresence>
        {status === 'reconnecting' && (
          <motion.div className="toast" initial={{ y: -60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -60, opacity: 0 }}>
            Reconnecting…
          </motion.div>
        )}
        {error && !error.fatal && (
          <motion.div key={error.message} className="toast" initial={{ y: -60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -60, opacity: 0 }}>
            {error.message}
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence mode="wait">
        {view.phase === 'lobby' && <RoomLobby key="lobby" view={view} send={room.send} onLeave={exit} />}
        {(view.phase === 'intro' || view.phase === 'answer' || view.phase === 'grill' || view.phase === 'vote' || view.phase === 'reveal') && (
          <OnlinePlay key="play" view={view} send={room.send} now={room.now} onLeave={exit} />
        )}
        {view.phase === 'over' && (
          <OnlineResult
            key="over"
            view={view}
            send={room.send}
            onLeave={exit}
            onSoloAgain={() => {
              room.leave()
              onRestartSolo()
            }}
          />
        )}
      </AnimatePresence>
    </>
  )
}
