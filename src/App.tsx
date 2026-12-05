import { AnimatePresence, MotionConfig, motion } from 'framer-motion'
import { useCallback, useEffect, useState } from 'react'
import { MuteButton } from './components/MuteButton'
import { newGame, recordResult, score, type Game, type Mode, type Outcome, type Stats } from './game/engine'
import { OnlineGame } from './online/OnlineGame'
import { TvEntryScreen, TvGame } from './online/TvGame'
import { loadSession, wakeServer, type OnlineIntent } from './online/connection'
import { HowToScreen } from './screens/HowToScreen'
import { LobbyScreen } from './screens/LobbyScreen'
import { PartyEntryScreen } from './screens/PartyEntryScreen'
import { PlayScreen } from './screens/PlayScreen'
import { ResultScreen } from './screens/ResultScreen'
import { TitleScreen } from './screens/TitleScreen'

type Screen =
  | { name: 'title' }
  | { name: 'howto' }
  | { name: 'lobby'; game: Game }
  | { name: 'play'; game: Game }
  | { name: 'result'; game: Game; outcome: Outcome; points: number; stats: Stats }
  | { name: 'party'; code?: string }
  | { name: 'online'; intent: OnlineIntent; key: number }
  | { name: 'tvEntry'; code?: string }
  | { name: 'tv'; intent: OnlineIntent; key: number }

function initialScreen(): Screen {
  const params = new URLSearchParams(location.search)
  const room = params.get('room')
  if (room && /^[a-z]{4}$/i.test(room)) return { name: 'party', code: room.toUpperCase() }
  const session = loadSession()
  const tv = params.get('tv')
  if (tv !== null) {
    if (/^[a-z]{4}$/i.test(tv)) return { name: 'tv', intent: { kind: 'join', code: tv.toUpperCase(), name: 'TV', display: true }, key: Date.now() }
    if (session?.display) return { name: 'tv', intent: { kind: 'resume', code: session.code, token: session.token }, key: Date.now() }
    return { name: 'tvEntry' }
  }
  if (session?.display) return { name: 'tv', intent: { kind: 'resume', code: session.code, token: session.token }, key: Date.now() }
  if (session) return { name: 'online', intent: { kind: 'resume', code: session.code, token: session.token }, key: Date.now() }
  return { name: 'title' }
}

export default function App() {
  const [screen, setScreen] = useState<Screen>(initialScreen)
  const [toast, setToast] = useState<string | null>(null)

  useEffect(wakeServer, [])

  // Drop ?room= from the address bar once it has been read.
  useEffect(() => {
    if (location.search) history.replaceState(null, '', location.pathname + location.hash)
  }, [])

  useEffect(() => {
    if (!toast) return
    const id = window.setTimeout(() => setToast(null), 3600)
    return () => clearTimeout(id)
  }, [toast])

  const startOffline = useCallback((mode: Mode) => setScreen({ name: 'lobby', game: newGame(mode) }), [])
  const startOnlineSolo = useCallback(
    () => setScreen({ name: 'online', intent: { kind: 'create', mode: 'solo', name: 'Detective' }, key: Date.now() }),
    [],
  )
  const home = useCallback(() => setScreen({ name: 'title' }), [])

  const finish = useCallback((game: Game, outcome: Outcome) => {
    const points = score(game, outcome)
    const stats = recordResult(game, outcome, points)
    setScreen({ name: 'result', game, outcome, points, stats })
  }, [])

  const onlineUnavailable = useCallback(() => {
    setScreen((cur) => {
      if (cur.name !== 'online') return cur
      if (cur.intent.kind === 'create' && cur.intent.mode === 'solo') {
        setToast("Live AI server isn't reachable, so this game uses offline AI players.")
        return { name: 'lobby', game: newGame('quick') }
      }
      setToast("Multiplayer server isn't reachable right now.")
      return { name: 'title' }
    })
  }, [])

  return (
    <MotionConfig reducedMotion="user">
      <div className="bg" aria-hidden>
        <div className="bg-orb bg-orb-a" />
        <div className="bg-orb bg-orb-b" />
        <div className="bg-grain" />
      </div>
      <main className="shell">
        {(screen.name === 'title' || screen.name === 'howto' || screen.name === 'lobby' || screen.name === 'result') && <MuteButton floating />}
        <AnimatePresence>
          {toast && (
            <motion.div className="toast" initial={{ y: -60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -60, opacity: 0 }}>
              {toast}
            </motion.div>
          )}
        </AnimatePresence>
        <AnimatePresence mode="wait">
          {screen.name === 'title' && (
            <TitleScreen
              key="title"
              onDaily={() => startOffline('daily')}
              onQuick={startOnlineSolo}
              onParty={() => setScreen({ name: 'party' })}
              onHowTo={() => setScreen({ name: 'howto' })}
              onTv={() => setScreen({ name: 'tvEntry' })}
            />
          )}
          {screen.name === 'howto' && <HowToScreen key="howto" onBack={home} />}
          {screen.name === 'lobby' && (
            <LobbyScreen key="lobby" game={screen.game} onStart={() => setScreen({ name: 'play', game: screen.game })} />
          )}
          {screen.name === 'play' && <PlayScreen key={`play-${screen.game.seedLabel}`} initial={screen.game} onFinish={finish} onQuit={home} />}
          {screen.name === 'result' && (
            <ResultScreen
              key="result"
              game={screen.game}
              outcome={screen.outcome}
              points={screen.points}
              stats={screen.stats}
              onAgain={startOnlineSolo}
              onHome={home}
            />
          )}
          {screen.name === 'party' && (
            <PartyEntryScreen
              key="party"
              initialCode={screen.code}
              onBack={home}
              onCreate={(name) => setScreen({ name: 'online', intent: { kind: 'create', mode: 'party', name }, key: Date.now() })}
              onJoin={(code, name) => setScreen({ name: 'online', intent: { kind: 'join', code, name }, key: Date.now() })}
            />
          )}
          {screen.name === 'tvEntry' && (
            <TvEntryScreen key="tvEntry" initialCode={screen.code} onBack={home} onStart={(intent) => setScreen({ name: 'tv', intent, key: Date.now() })} />
          )}
          {screen.name === 'online' && (
            <OnlineGame key={`online-${screen.key}`} intent={screen.intent} onExit={home} onUnavailable={onlineUnavailable} onRestartSolo={startOnlineSolo} />
          )}
        </AnimatePresence>
      </main>
      {screen.name === 'tv' && <TvGame key={`tv-${screen.key}`} intent={screen.intent} onExit={home} />}
    </MotionConfig>
  )
}
