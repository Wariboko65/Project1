import { useState } from 'react'
import { isMuted, setMuted, sfx } from '../game/sfx'

export function MuteButton({ floating = false }: { floating?: boolean }) {
  const [muted, set] = useState(isMuted())
  return (
    <button
      className={`icon-btn ${floating ? 'icon-btn-floating' : ''}`}
      aria-label={muted ? 'Turn sound on' : 'Turn sound off'}
      aria-pressed={!muted}
      onClick={() => {
        setMuted(!muted)
        set(!muted)
        if (muted) sfx.tap()
      }}
    >
      {muted ? (
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M11 5 6 9H2v6h4l5 4V5z" />
          <path d="m23 9-6 6M17 9l6 6" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M11 5 6 9H2v6h4l5 4V5z" />
          <path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" />
        </svg>
      )}
    </button>
  )
}
