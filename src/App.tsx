import { AnimatePresence, MotionConfig } from 'framer-motion'
import { useCallback, useState } from 'react'
import { newGame, recordResult, score, type Game, type Mode, type Outcome, type Stats } from './game/engine'
import { TitleScreen } from './screens/TitleScreen'
import { HowToScreen } from './screens/HowToScreen'
import { LobbyScreen } from './screens/LobbyScreen'
import { PlayScreen } from './screens/PlayScreen'
import { ResultScreen } from './screens/ResultScreen'
import { MuteButton } from './components/MuteButton'

type Screen =
  | { name: 'title' }
  | { name: 'howto' }
  | { name: 'lobby'; game: Game }
  | { name: 'play'; game: Game }
  | { name: 'result'; game: Game; outcome: Outcome; points: number; stats: Stats }

export default function App() {
  const [screen, setScreen] = useState<Screen>({ name: 'title' })

  const start = useCallback((mode: Mode) => setScreen({ name: 'lobby', game: newGame(mode) }), [])

  const finish = useCallback((game: Game, outcome: Outcome) => {
    const points = score(game, outcome)
    const stats = recordResult(game, outcome, points)
    setScreen({ name: 'result', game, outcome, points, stats })
  }, [])

  return (
    <MotionConfig reducedMotion="user">
      <div className="bg" aria-hidden>
        <div className="bg-orb bg-orb-a" />
        <div className="bg-orb bg-orb-b" />
        <div className="bg-grain" />
      </div>
      <main className="shell">
        {screen.name !== 'play' && <MuteButton floating />}
        <AnimatePresence mode="wait">
          {screen.name === 'title' && (
            <TitleScreen key="title" onPlay={start} onHowTo={() => setScreen({ name: 'howto' })} />
          )}
          {screen.name === 'howto' && <HowToScreen key="howto" onBack={() => setScreen({ name: 'title' })} />}
          {screen.name === 'lobby' && (
            <LobbyScreen key="lobby" game={screen.game} onStart={() => setScreen({ name: 'play', game: screen.game })} />
          )}
          {screen.name === 'play' && (
            <PlayScreen key={`play-${screen.game.seedLabel}`} initial={screen.game} onFinish={finish} onQuit={() => setScreen({ name: 'title' })} />
          )}
          {screen.name === 'result' && (
            <ResultScreen
              key="result"
              game={screen.game}
              outcome={screen.outcome}
              points={screen.points}
              stats={screen.stats}
              onAgain={() => start('quick')}
              onHome={() => setScreen({ name: 'title' })}
            />
          )}
        </AnimatePresence>
      </main>
    </MotionConfig>
  )
}
