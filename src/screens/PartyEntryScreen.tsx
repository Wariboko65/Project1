import { motion } from 'framer-motion'
import { useState, type FormEvent } from 'react'
import { Screen } from '../components/Screen'
import { sfx } from '../game/sfx'
import { LIMITS } from '../shared/protocol'

const NAME_KEY = 'wta.name'

function loadName() {
  try {
    return localStorage.getItem(NAME_KEY) ?? ''
  } catch {
    return ''
  }
}

export function PartyEntryScreen({
  initialCode,
  onCreate,
  onJoin,
  onBack,
}: {
  initialCode?: string
  onCreate: (name: string) => void
  onJoin: (code: string, name: string) => void
  onBack: () => void
}) {
  const [tab, setTab] = useState<'create' | 'join'>(initialCode ? 'join' : 'create')
  const [name, setName] = useState(loadName)
  const [code, setCode] = useState(initialCode ?? '')

  const cleanName = name.trim()
  const valid = cleanName.length > 0 && (tab === 'create' || code.length === 4)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!valid) return
    try {
      localStorage.setItem(NAME_KEY, cleanName)
    } catch {
      /* ignore */
    }
    sfx.pop()
    if (tab === 'create') onCreate(cleanName)
    else onJoin(code, cleanName)
  }

  return (
    <Screen className="entry-screen">
      <button className="link-btn back-link" onClick={onBack}>
        ‹ Back
      </button>
      <motion.h2 className="screen-title" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
        Play with friends
      </motion.h2>
      <p className="muted">Everyone plays on their own phone. Two AIs sneak into your group chat.</p>

      <div className="segmented" role="tablist">
        {(['create', 'join'] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            className={tab === t ? 'on' : ''}
            onClick={() => {
              sfx.tap()
              setTab(t)
            }}
          >
            {t === 'create' ? 'Create a room' : 'Join a room'}
          </button>
        ))}
      </div>

      <form className="entry-form" onSubmit={submit}>
        <label className="field">
          <span>Your name</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={LIMITS.nameMax}
            placeholder="What your friends call you"
            autoComplete="nickname"
            autoFocus={!name}
          />
          <small className="muted">Only shown in the lobby and the final reveal.</small>
        </label>
        {tab === 'join' && (
          <motion.label className="field" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }}>
            <span>Room code</span>
            <input
              className="code-input"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4))}
              placeholder="ABCD"
              inputMode="text"
              autoCapitalize="characters"
              autoComplete="off"
              aria-label="Four-letter room code"
            />
          </motion.label>
        )}
        <motion.button className="btn btn-primary btn-xl" whileTap={{ scale: 0.96 }} disabled={!valid} type="submit">
          {tab === 'create' ? 'Create room' : 'Join room'}
        </motion.button>
      </form>
    </Screen>
  )
}
