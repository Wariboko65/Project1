import { AnimatePresence, motion } from 'framer-motion'
import { useState } from 'react'
import { Screen } from '../components/Screen'
import { sfx } from '../game/sfx'
import { LIMITS, RULES, type ClientMsg, type RoomView } from '../shared/protocol'
import { inviteLink, tvLink } from './connection'

const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

const HUES = ['#FF6B6B', '#FFB547', '#4ADE80', '#38BDF8', '#A78BFA', '#F472B6', '#2DD4BF', '#FB923C']

export function RoomLobby({ view, send, onLeave }: { view: RoomView; send: (m: ClientMsg) => void; onLeave: () => void }) {
  const [copied, setCopied] = useState(false)
  const host = view.lobby.find((p) => p.isHost)
  const connected = view.lobby.filter((p) => p.connected).length
  const enough = connected >= LIMITS.minPartyPlayers
  const daAllowed = connected >= RULES.doubleAgentMinPlayers
  const link = inviteLink(view.code)

  const invite = async () => {
    sfx.tap()
    const text = `Join my game of Who's the AI? Code ${view.code}`
    try {
      if (navigator.share) {
        await navigator.share({ text, url: link })
        return
      }
    } catch {
      /* cancelled or unavailable: fall back to copying */
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${link}`)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      /* ignore */
    }
  }

  return (
    <Screen className="room-lobby">
      <div className="lobby-head">
        <button className="link-btn back-link" onClick={onLeave}>
          ‹ Leave
        </button>
        <span className="muted small">Room code</span>
        <div className="code-tiles" aria-label={`Room code ${view.code.split('').join(' ')}`}>
          {view.code.split('').map((ch, i) => (
            <motion.span
              key={i}
              className="code-tile"
              initial={{ y: 20, opacity: 0, rotate: -8 }}
              animate={{ y: 0, opacity: 1, rotate: 0 }}
              transition={{ delay: 0.08 * i, type: 'spring', stiffness: 400, damping: 18 }}
            >
              {ch}
            </motion.span>
          ))}
        </div>
        <motion.button className="btn btn-ghost invite-btn" whileTap={{ scale: 0.96 }} onClick={invite}>
          {copied ? 'Invite link copied' : 'Invite friends'}
        </motion.button>
      </div>

      <div className="card players-card">
        <div className="players-head">
          <h3>Players</h3>
          <span className="muted small">
            {connected}/{LIMITS.maxPlayers}
          </span>
        </div>
        <ul className="players">
          <AnimatePresence initial={false}>
            {view.lobby.map((p, i) => (
              <motion.li
                key={p.id}
                layout
                initial={{ opacity: 0, x: -20, scale: 0.9 }}
                animate={{ opacity: p.connected ? 1 : 0.45, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: 20 }}
                transition={{ type: 'spring', stiffness: 380, damping: 26 }}
              >
                <span className="initials" style={{ background: HUES[i % HUES.length] }}>
                  {initials(p.name)}
                </span>
                <span className="player-name">
                  {p.name}
                  {p.id === view.you.playerId && <span className="muted"> (you)</span>}
                </span>
                {p.isHost && <span className="pill tiny">host</span>}
              </motion.li>
            ))}
          </AnimatePresence>
          {view.lobby.length < LIMITS.minPartyPlayers && (
            <li className="waiting-slot">
              <span className="dots">
                <i />
                <i />
                <i />
              </span>
              <span className="muted">Waiting for friends to join…</span>
            </li>
          )}
        </ul>
      </div>

      <div className="card how-card">
        <p>
          Everyone gets a <b>secret alias</b>, and <b>{Math.min(RULES.maxAI, Math.max(connected, LIMITS.minPartyPlayers))} AIs</b> join the chat pretending to be one of
          you. Answer like yourself, then <b>interrogate</b>: a few players each round get to ask anyone a follow-up question. Vote
          together to find the machines. Most votes leaves; a tie is settled at random. Catch them all within {RULES.maxRounds} rounds
          to win.
        </p>
        {view.doubleAgentMode && daAllowed && (
          <p className="double-agent-note">
            😈 <b>Double Agent is on.</b> One of you is secretly playing the AI's side and wins if the room votes them out.
          </p>
        )}
        <p className="muted small tv-hint">
          📺 Optional: everyone can play on their phones as normal. If you've got a TV or laptop, open <b>{tvLink(view.code).replace(/^https?:\/\//, '')}</b> on it to show the game on the big screen.
        </p>
        {view.audienceCount > 0 && <p className="muted small">👀 {view.audienceCount} watching. They'll get a seat next game if there's room.</p>}
      </div>

      <div className="lobby-foot">
        {view.you.isHost ? (
          <>
            <div className="segmented" role="radiogroup" aria-label="AI difficulty">
              {(['normal', 'hard'] as const).map((d) => (
                <button
                  key={d}
                  role="radio"
                  aria-checked={view.difficulty === d}
                  className={view.difficulty === d ? 'on' : ''}
                  onClick={() => {
                    sfx.tap()
                    send({ t: 'settings', difficulty: d })
                  }}
                >
                  {d === 'normal' ? 'Normal AIs' : 'Sneaky AIs'}
                </button>
              ))}
            </div>
            <button
              className={`toggle-row ${view.doubleAgentMode && daAllowed ? 'on' : ''}`}
              role="switch"
              aria-checked={view.doubleAgentMode && daAllowed}
              disabled={!daAllowed}
              onClick={() => {
                sfx.tap()
                send({ t: 'settings', doubleAgent: !view.doubleAgentMode })
              }}
            >
              <span className="toggle-text">
                <b>😈 Double Agent</b>
                <span className="muted small">
                  {daAllowed ? 'One player secretly helps the AIs' : `Needs ${RULES.doubleAgentMinPlayers}+ players`}
                </span>
              </span>
              <span className="toggle-knob" aria-hidden />
            </button>
            <motion.button
              className="btn btn-primary btn-xl"
              whileTap={{ scale: 0.96 }}
              disabled={!enough}
              onClick={() => {
                sfx.pop()
                send({ t: 'start' })
              }}
            >
              {enough ? 'Start game' : `Need ${LIMITS.minPartyPlayers - connected} more player`}
            </motion.button>
          </>
        ) : (
          <p className="center muted">
            Waiting for <b>{host?.name ?? 'the host'}</b> to start…
          </p>
        )}
      </div>
    </Screen>
  )
}
