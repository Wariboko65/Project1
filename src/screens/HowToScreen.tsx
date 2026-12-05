import { motion } from 'framer-motion'
import { Screen } from '../components/Screen'
import { AI_TELLS_SUMMARY } from '../game/content'
import { sfx } from '../game/sfx'

const STEPS = [
  { n: '01', title: 'Read the room', body: 'Each round, six players answer the same question. Two of them are AIs pretending to be human.' },
  { n: '02', title: 'Vote one out', body: 'Tap the player you think is a machine. Faster votes earn bonus points.' },
  { n: '03', title: "Don't accuse humans", body: 'You have two lives. Throw out a real person and you lose one. Catch both AIs to win.' },
]

export function HowToScreen({ onBack }: { onBack: () => void }) {
  return (
    <Screen className="howto-screen">
      <h2 className="screen-title">How to play</h2>
      <div className="steps">
        {STEPS.map((s, i) => (
          <motion.div
            key={s.n}
            className="card step"
            initial={{ opacity: 0, x: -24 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.1 + i * 0.1, type: 'spring', stiffness: 260, damping: 24 }}
          >
            <span className="step-n">{s.n}</span>
            <div>
              <h3>{s.title}</h3>
              <p>{s.body}</p>
            </div>
          </motion.div>
        ))}
      </div>
      <motion.div className="card tells" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.45 }}>
        <h3>Classic AI tells</h3>
        <ul>
          {AI_TELLS_SUMMARY.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
        <p className="muted small">The AIs know these too, so some of them will try to hide them.</p>
      </motion.div>
      <motion.button
        className="btn btn-primary"
        whileTap={{ scale: 0.96 }}
        onClick={() => {
          sfx.tap()
          onBack()
        }}
      >
        Got it
      </motion.button>
    </Screen>
  )
}
