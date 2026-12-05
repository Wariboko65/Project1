import { AnimatePresence, motion } from 'framer-motion'
import qrcode from 'qrcode-generator'
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Avatar } from '../components/Avatar'
import { Confetti } from '../components/Confetti'
import { AnswerFeed, QuestionCard, RevealOverlay, SuspectStrip, type SeatLike } from '../components/GameParts'
import { MuteButton } from '../components/MuteButton'
import { Screen } from '../components/Screen'
import { sfx } from '../game/sfx'
import { LIMITS, RULES, TIMING, type RoomView } from '../shared/protocol'
import { inviteLink, useRoom, useTicker, type OnlineIntent } from './connection'
import { DETECTIVE, chatFeed } from './feed'

// The TV is laid out on a fixed 16:9 stage and scaled to fit the screen,
// so it looks the same on a laptop, a projector or a 4K TV.
const STAGE_W = 1024
const STAGE_H = 576

function useStageZoom() {
  const [zoom, setZoom] = useState(1)
  useEffect(() => {
    const fit = () => setZoom(Math.min(window.innerWidth / STAGE_W, window.innerHeight / STAGE_H))
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [])
  return zoom
}

// ---------- Entry: start a room on this screen, or show an existing one ----------

export function TvEntryScreen({ initialCode, onStart, onBack }: { initialCode?: string; onStart: (intent: OnlineIntent) => void; onBack: () => void }) {
  const [code, setCode] = useState(initialCode ?? '')
  const valid = /^[A-Z]{4}$/.test(code)
  const show = (e: FormEvent) => {
    e.preventDefault()
    if (!valid) return
    sfx.pop()
    onStart({ kind: 'join', code, name: 'TV', display: true })
  }
  return (
    <Screen className="entry-screen tv-entry">
      <button className="link-btn back-link" onClick={onBack}>
        ‹ Back
      </button>
      <h2 className="screen-title">📺 Play on a TV</h2>
      <p className="muted">
        Optional extra: open this on a TV, laptop or projector everyone can see. The game shows up big, and everyone still plays on their own phone. Phones work fine without it.
      </p>
      <motion.button
        className="btn btn-primary btn-xl"
        whileTap={{ scale: 0.96 }}
        onClick={() => {
          sfx.pop()
          onStart({ kind: 'create', mode: 'party', name: 'TV', display: true })
        }}
      >
        Start a new room on this screen
      </motion.button>
      <div className="or-row">
        <span>or show a room you already made</span>
      </div>
      <form className="entry-form" onSubmit={show}>
        <label className="field">
          <span>Room code</span>
          <input
            className="code-input"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4))}
            placeholder="ABCD"
            autoCapitalize="characters"
            aria-label="Four-letter room code"
          />
        </label>
        <motion.button className="btn btn-ghost" whileTap={{ scale: 0.96 }} disabled={!valid} type="submit">
          Show this room
        </motion.button>
      </form>
    </Screen>
  )
}

// ---------- The big screen ----------

export function TvGame({ intent, onExit }: { intent: OnlineIntent; onExit: () => void }) {
  const room = useRoom(intent)
  const { view, status, error, waking } = room
  const zoom = useStageZoom()

  const exit = () => {
    room.leave()
    onExit()
  }

  let body: ReactNode
  if (error?.fatal) {
    body = (
      <div className="tv-center">
        <h2 className="tv-h1">Can't show that room</h2>
        <p className="muted">{error.message}</p>
        <button className="btn btn-ghost" onClick={exit}>
          Back
        </button>
      </div>
    )
  } else if (!view) {
    body = (
      <div className="tv-center">
        <span className="dots big">
          <i />
          <i />
          <i />
        </span>
        <p className="muted">
          {status === 'failed' ? 'Game server unreachable.' : waking ? 'Waking up the game server… this can take up to a minute.' : 'Setting up the room…'}
        </p>
        {status === 'failed' && (
          <button className="btn btn-ghost" onClick={exit}>
            Back
          </button>
        )}
      </div>
    )
  } else {
    body = <TvRoom view={view} now={room.now} />
  }

  return (
    <div className="tv">
      <div className="tv-stage" style={{ zoom }}>
        {body}
        <div className="tv-corner">
          <MuteButton />
          <button className="icon-btn" aria-label="Stop showing this room" onClick={exit} title="Stop showing this room">
            ✕
          </button>
        </div>
        <AnimatePresence>
          {status === 'reconnecting' && (
            <motion.div className="tv-toast" initial={{ y: -40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -40, opacity: 0 }}>
              Reconnecting…
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}

function TvRoom({ view: v, now }: { view: RoomView; now: () => number }) {
  useTicker(v.phase !== 'lobby' && v.phase !== 'over', 150)
  const t = now()

  if (v.phase === 'lobby') return <TvLobby view={v} />
  if (v.phase === 'over') return <TvResult view={v} />
  return <TvPlay view={v} t={t} />
}

// ---------- Lobby ----------

function QrCode({ text, size }: { text: string; size: number }) {
  const svg = useMemo(() => {
    const qr = qrcode(0, 'M')
    qr.addData(text)
    qr.make()
    return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true })
  }, [text])
  return <div className="tv-qr" style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: svg }} />
}

const HUES = ['#FF6B6B', '#FFB547', '#4ADE80', '#38BDF8', '#A78BFA', '#F472B6', '#2DD4BF', '#FB923C']

function TvLobby({ view: v }: { view: RoomView }) {
  const link = inviteLink(v.code)
  const shortLink = link.replace(/^https?:\/\//, '').replace(/\/\?room=.*$/, '')
  const players = v.lobby
  const connected = players.filter((p) => p.connected).length
  const host = players.find((p) => p.isHost)
  const prev = useRef(players.length)
  useEffect(() => {
    if (players.length > prev.current) sfx.pop()
    prev.current = players.length
  }, [players.length])

  return (
    <div className="tv-lobby">
      <div className="tv-join">
        <div className="tv-logo">
          <span className="logo-small">who's the</span>
          <span className="logo-big glitch" data-text="AI?">
            AI?
          </span>
        </div>
        <p className="tv-join-label">Scan to join, or go to</p>
        <p className="tv-url">{shortLink}</p>
        <div className="tv-join-row">
          <QrCode text={link} size={150} />
          <div className="tv-code">
            <span className="muted small">Room code</span>
            <div className="code-tiles">
              {v.code.split('').map((ch, i) => (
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
          </div>
        </div>
      </div>

      <div className="tv-players card">
        <div className="players-head">
          <h3>Players</h3>
          <span className="muted small">
            {connected}/{LIMITS.maxPlayers}
          </span>
        </div>
        <ul className="tv-player-grid">
          <AnimatePresence initial={false}>
            {players.map((p, i) => (
              <motion.li
                key={p.id}
                layout
                initial={{ opacity: 0, scale: 0.4, rotate: -10 }}
                animate={{ opacity: p.connected ? 1 : 0.4, scale: 1, rotate: 0 }}
                exit={{ opacity: 0, scale: 0.6 }}
                transition={{ type: 'spring', stiffness: 420, damping: 18 }}
              >
                <span className="initials" style={{ background: HUES[i % HUES.length] }}>
                  {p.name
                    .split(/\s+/)
                    .map((w) => w[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase()}
                </span>
                <span className="player-name">{p.name}</span>
                {p.isHost && <span className="pill tiny">host</span>}
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
        {players.length === 0 && <p className="muted center">Waiting for the first player… they'll be the host.</p>}
        <div className="tv-lobby-foot">
          <span className="pill tiny">{v.difficulty === 'hard' ? 'Sneaky AIs' : 'Normal AIs'}</span>
          {v.doubleAgentMode && connected >= RULES.doubleAgentMinPlayers && <span className="pill tiny">😈 Double Agent</span>}
          <span className="muted small">
            {connected >= LIMITS.minPartyPlayers
              ? `${host?.name ?? 'The host'} starts the game from their phone`
              : `Need ${LIMITS.minPartyPlayers - connected} more player${LIMITS.minPartyPlayers - connected === 1 ? '' : 's'}`}
          </span>
        </div>
      </div>
    </div>
  )
}

// ---------- In game ----------

function TvPlay({ view: v, t }: { view: RoomView; t: number }) {
  const [doneRound, setDoneRound] = useState(0)
  const [burst, setBurst] = useState(0)
  const prevVisible = useRef(0)
  const reveal = v.reveal

  useEffect(() => {
    if (v.phase === 'intro') sfx.pop()
  }, [v.phase, v.round])

  const revealRef = useRef(reveal)
  revealRef.current = reveal
  useEffect(() => {
    if (v.phase !== 'reveal') return
    sfx.drumroll()
    const round = v.round
    const id = window.setTimeout(() => {
      setDoneRound(round)
      const r = revealRef.current
      if (!r || r.hung) sfx.select()
      else if (r.wasAI) {
        sfx.caught()
        setBurst((b) => b + 1)
      } else sfx.wrong()
    }, 1500)
    return () => clearTimeout(id)
  }, [v.phase, v.round])

  const stage: 'scanning' | 'done' = v.phase === 'reveal' && doneRound !== v.round ? 'scanning' : 'done'
  const masking = v.phase === 'reveal' && stage === 'scanning' && reveal && !reveal.hung ? reveal : null

  const seats: SeatLike[] = useMemo(
    () =>
      v.seats.map((s) => {
        const hide = masking?.seatId === s.id
        return { id: s.id, name: s.alias, color: s.color, face: s.face, alive: hide ? true : s.alive, revealed: hide ? null : s.revealed }
      }),
    [v.seats, masking],
  )
  const byId = useMemo(() => Object.fromEntries([...seats, DETECTIVE].map((s) => [s.id, s])), [seats])
  const realById = useMemo(
    () => Object.fromEntries(v.seats.map((s) => [s.id, { id: s.id, name: s.alias, color: s.color, face: s.face, alive: s.alive, revealed: s.revealed } as SeatLike])),
    [v.seats],
  )

  const feed = chatFeed(v, byId, t, false)
  useEffect(() => {
    if (feed.animating && feed.visible > prevVisible.current) sfx.message()
    prevVisible.current = feed.visible
  }, [feed.visible, feed.animating])
  useEffect(() => {
    prevVisible.current = 0
  }, [v.round, v.phase])

  const secsLeft = v.deadline ? Math.max(0, Math.ceil((v.deadline - t) / 1000)) : 0
  const lives = masking && !masking.wasAI ? v.lives + 1 : v.lives
  const caught = masking && masking.wasAI ? v.aiCaught - 1 : v.aiCaught
  const answerTyping = v.phase === 'answer' ? seats.filter((s) => s.alive).map((s) => s.id) : []

  // What the room should be doing right now, in one line.
  let banner: ReactNode = null
  let fraction: number | null = null
  if (v.phase === 'answer') {
    banner = (
      <>
        <b>Answer on your phones</b> · {v.answeredCount}/{v.answerNeeded} in
      </>
    )
    fraction = v.deadline ? (v.deadline - t) / TIMING.answerMs : null
  } else if (v.phase === 'grill') {
    const g = v.grill
    if (!feed.feedReady) banner = <b>Here's what everyone said…</b>
    else {
      const names = (g?.askerSeatIds ?? []).map((id) => byId[id]?.name ?? '?')
      banner = (
        <>
          <span className="phase-chip">Interrogation</span>{' '}
          <b>{names.length ? `${names.join(' and ')} ${names.length > 1 ? 'are' : 'is'} asking questions` : 'Questions are flying'}</b> · answers appear
          when voting starts
        </>
      )
      fraction = v.deadline ? (v.deadline - t) / TIMING.grillMs : null
    }
  } else if (v.phase === 'vote') {
    if (!feed.feedReady) banner = <b>The interrogation…</b>
    else {
      banner = (
        <>
          <b>Vote on your phones</b> · {v.votesCast}/{v.votesNeeded} votes in
        </>
      )
      fraction = v.deadline ? (v.deadline - t) / TIMING.voteMsParty : null
    }
  }

  let revealSub: ReactNode = ''
  if (reveal) {
    const seat = reveal.seatId ? realById[reveal.seatId] : null
    if (reveal.hung) revealSub = 'Nobody voted, so nobody leaves this round.'
    else if (reveal.wasAI) revealSub = `The room caught ${seat?.name}.`
    else if (reveal.doubleAgent)
      revealSub = (
        <>
          {seat?.name} was <b>{reveal.realName}</b>, the secret <b>Double Agent</b> 😈 <span className="minus">−1 ♥</span>
        </>
      )
    else if (reveal.realName)
      revealSub = (
        <>
          {seat?.name} was <b>{reveal.realName}</b>, a real player. <span className="minus">−1 ♥</span>
        </>
      )
    else
      revealSub = (
        <>
          {seat?.name} was a real person. <span className="minus">−1 ♥</span>
        </>
      )
  }
  const names = (list: { seatId: string; votes: number }[]) => list.map((x) => `${realById[x.seatId]?.name ?? '?'} ${x.votes}`).join(' · ')

  return (
    <div className="tv-play">
      <header className="tv-hud">
        <span className="tv-room">
          Join: <b>{v.code}</b>
        </span>
        <span className="tv-round">
          Round {v.round} of {v.maxRounds}
        </span>
        <span className="tv-meta">
          <span className="lives">
            {Array.from({ length: v.maxLives }).map((_, i) => (
              <motion.span key={i} className={`heart ${i < lives ? 'on' : 'off'}`} animate={i < lives ? { scale: 1 } : { scale: [1.6, 0.9, 1] }}>
                ♥
              </motion.span>
            ))}
          </span>
          <span className="tv-caught">
            🤖 {caught}/{v.aiTotal} caught
          </span>
          {v.audienceCount > 0 && <span className="muted">👀 {v.audienceCount}</span>}
        </span>
      </header>

      {v.phase === 'intro' && v.round === 1 ? (
        <TvCast seats={seats} aiTotal={v.aiTotal} live={v.live} doubleAgent={v.doubleAgentMode && v.lobby.length >= RULES.doubleAgentMinPlayers} />
      ) : (
        <div className={`tv-main ${v.phase === 'intro' ? 'intro' : ''}`}>
          <div className="tv-left">
            {v.question && <QuestionCard id={v.question.id} round={v.round} prompt={v.question.prompt} big={v.phase === 'intro'} />}
            {v.phase !== 'intro' && <SuspectStrip seats={seats} selected={null} votable={false} typingIds={new Set(v.phase === 'answer' ? answerTyping : feed.typingFeed)} onPick={() => {}} />}
            {banner && (
              <motion.div key={`${v.phase}-${feed.feedReady}`} className="tv-banner" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
                <span>{banner}</span>
                {fraction !== null && (
                  <div className="timer-track slim">
                    <motion.div className={`timer-fill ${secsLeft <= 10 ? 'urgent' : ''}`} style={{ scaleX: Math.max(0, Math.min(1, fraction)) }} />
                  </div>
                )}
                {fraction !== null && <span className="tv-secs">{secsLeft}s</span>}
              </motion.div>
            )}
          </div>
          {v.phase !== 'intro' && (
            <div className="tv-right">
              {v.phase === 'answer' ? (
                <div className="tv-waiting">
                  <span className="dots big">
                    <i />
                    <i />
                    <i />
                  </span>
                  <p className="muted">Everyone's typing on their phones…</p>
                </div>
              ) : (
                <AnswerFeed
                  roundKey={v.round}
                  items={feed.items}
                  seatsById={byId}
                  visibleCount={feed.visible}
                  typingSeatIds={feed.typingFeed}
                  selected={null}
                  votable={false}
                  onPick={() => {}}
                />
              )}
            </div>
          )}
        </div>
      )}

      <AnimatePresence>
        {v.phase === 'reveal' && reveal && (
          <RevealOverlay
            key={`reveal-${v.round}`}
            seat={reveal.seatId ? realById[reveal.seatId] : null}
            stage={stage}
            verdict={reveal.hung ? 'hung' : reveal.wasAI ? 'ai' : 'human'}
            sub={revealSub}
            tell={reveal.tell}
            quote={reveal.protest}
            footer={
              <>
                {reveal.tieBreak && reveal.tiedSeatIds.length > 1 && (
                  <span className="tie-note">Tied vote between {reveal.tiedSeatIds.map((id) => realById[id]?.name ?? '?').join(' and ')}, so one was picked at random.</span>
                )}
                {reveal.tally.length > 0 && <span>Votes: {names(reveal.tally)}</span>}
                {reveal.audienceTally.length > 0 && <span className="audience-note">Audience picked: {names(reveal.audienceTally)}</span>}
                {v.deadline && (
                  <span>
                    {reveal.final ? 'Results' : 'Next round'} in {secsLeft}s
                  </span>
                )}
              </>
            }
            burst={burst}
          />
        )}
      </AnimatePresence>
    </div>
  )
}

function TvCast({ seats, aiTotal, live, doubleAgent }: { seats: SeatLike[]; aiTotal: number; live: boolean; doubleAgent: boolean }) {
  useEffect(() => {
    const timers = seats.map((_, i) => window.setTimeout(() => sfx.pop(), 250 + i * 200))
    timers.push(window.setTimeout(() => sfx.caught(), 250 + seats.length * 200 + 400))
    return () => timers.forEach(clearTimeout)
  }, [seats.length]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="tv-cast">
      <motion.h2 className="tv-h1" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
        Tonight's group chat
      </motion.h2>
      <p className="muted">Check your phone for your secret alias. Don't tell anyone which one is you.</p>
      <div className="tv-cast-grid">
        {seats.map((s, i) => (
          <motion.div
            key={s.id}
            className="cast-item"
            initial={{ scale: 0, rotate: -20, opacity: 0 }}
            animate={{ scale: 1, rotate: 0, opacity: 1 }}
            transition={{ delay: 0.25 + i * 0.2, type: 'spring', stiffness: 500, damping: 17 }}
          >
            <Avatar suspect={s} size={84} />
            <span>{s.name}</span>
          </motion.div>
        ))}
      </div>
      <motion.p
        className="warning-text glitch tv-warning"
        data-text={`${aiTotal} of them are not human.`}
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ delay: 0.25 + seats.length * 0.2 + 0.4, type: 'spring', stiffness: 300, damping: 18 }}
      >
        {aiTotal} of them are not human.
      </motion.p>
      <div className="tv-cast-pills">
        {doubleAgent && <span className="pill tiny">😈 One of you is a Double Agent</span>}
        {live && (
          <span className="pill tiny live-pill">
            <span className="live-dot" /> AI answers written live
          </span>
        )}
      </div>
    </div>
  )
}

// ---------- Results ----------

function TvResult({ view: v }: { view: RoomView }) {
  const result = v.result
  const won = result?.outcome === 'win'
  useEffect(() => {
    if (result) won ? sfx.win() : sfx.lose()
  }, [result, won])
  if (!result) return null
  const host = v.lobby.find((p) => p.isHost)
  const da = result.doubleAgent ? result.lineup.find((x) => x.seatId === result.doubleAgent!.seatId) : null

  return (
    <div className="tv-result">
      <Confetti fire={won ? 1 : 0} origin={{ x: 0.5, y: 0.25 }} count={90} />
      <motion.div
        className={`result-hero ${won ? 'won' : 'lost'}`}
        initial={{ scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 220, damping: 14 }}
      >
        <h1 className={`result-title ${won ? '' : 'glitch'}`} data-text={won ? 'Case closed.' : 'They fooled you.'}>
          {won ? 'Case closed.' : 'They fooled you.'}
        </h1>
        <p className="muted">
          {won
            ? `Every AI caught in ${result.trail.length} votes.`
            : result.reason === 'rounds'
              ? `The AIs stayed hidden for all ${v.maxRounds} rounds.`
              : result.reason === 'no-voters'
                ? 'Every real player was voted out.'
                : 'Out of lives: too many humans were voted out.'}
        </p>
        {result.doubleAgent && da && (
          <p className={`double-agent-result ${result.doubleAgent.won ? 'won' : ''}`}>
            😈 {da.realName ?? da.alias} was the Double Agent{result.doubleAgent.won ? ', and fooled you all.' : ', but nobody fell for it.'}
          </p>
        )}
      </motion.div>
      <div className="tv-lineup">
        {result.lineup.map((s, i) => (
          <motion.div
            key={s.seatId}
            className={`lineup-item ${s.kind === 'ai' ? 'ai' : ''} ${s.doubleAgent ? 'double' : ''}`}
            initial={{ opacity: 0, rotateY: 90 }}
            animate={{ opacity: 1, rotateY: 0 }}
            transition={{ delay: 0.6 + i * 0.25, type: 'spring', stiffness: 200, damping: 16 }}
          >
            <Avatar suspect={{ id: s.seatId, color: s.color, face: s.face }} size={70} state={s.kind === 'ai' ? 'robot' : s.alive ? 'idle' : 'human-out'} />
            <span className="lineup-name">{s.alias}</span>
            <span className={`lineup-tag ${s.kind === 'ai' ? 'ai' : ''}`}>
              {s.kind === 'ai' ? (s.alive ? 'AI · escaped' : 'AI · caught') : s.realName ? `${s.doubleAgent ? '😈 ' : ''}${s.realName}` : 'human'}
            </span>
          </motion.div>
        ))}
      </div>
      <p className="muted center">{host ? `${host.name} can start a new game from their phone.` : 'Start a new game from a phone.'}</p>
    </div>
  )
}
