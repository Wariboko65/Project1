import { AnimatePresence, motion, useAnimationControls } from 'framer-motion'
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Avatar } from '../components/Avatar'
import { AnswerFeed, Hud, QuestionCard, RevealOverlay, SuspectStrip, VoteDock, type FeedItem, type SeatLike } from '../components/GameParts'
import { sfx } from '../game/sfx'
import { LIMITS, TIMING, type ClientMsg, type RoomView } from '../shared/protocol'
import { useTicker } from './connection'

const PER = TIMING.perAnswerRevealMs

/** Stands in for you in solo games, where you ask questions but have no seat. */
const DETECTIVE: SeatLike = { id: 'detective', name: 'You', color: '#E5E7EB', face: { eyes: 0, mouth: 0, shape: 0 }, alive: true, revealed: null, isYou: true }

export function OnlinePlay({
  view: v,
  send,
  now,
  onLeave,
}: {
  view: RoomView
  send: (m: ClientMsg) => void
  now: () => number
  onLeave: () => void
}) {
  const [selected, setSelected] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [sent, setSent] = useState<string | null>(null)
  const [skipped, setSkipped] = useState('')
  const [askDraft, setAskDraft] = useState('')
  const [replyDraft, setReplyDraft] = useState('')
  const [doneRound, setDoneRound] = useState(0)
  const [burst, setBurst] = useState(0)
  const [leaveArmed, setLeaveArmed] = useState(false)
  const shake = useAnimationControls()
  const prevVisible = useRef(0)

  useTicker(v.phase !== 'intro', 150)
  const t = now()
  const solo = v.mode === 'solo'
  const reveal = v.reveal

  const phaseKey = `${v.round}-${v.phase}`
  // Fresh state each round, and a fresh pick each phase (a grill target isn't a vote).
  useEffect(() => {
    setDraft('')
    setSent(null)
  }, [v.round])
  useEffect(() => {
    setSelected(null)
    setAskDraft('')
    setReplyDraft('')
    prevVisible.current = 0
  }, [phaseKey])

  useEffect(() => {
    if (v.you.vote) setSelected(v.you.vote)
  }, [v.you.vote])

  useEffect(() => {
    if (v.phase === 'intro') sfx.pop()
  }, [v.phase, v.round])

  // Reveal: suspense first, then the verdict.
  const revealRef = useRef(reveal)
  revealRef.current = reveal
  const mySeatId = useRef(v.you.seatId)
  mySeatId.current = v.you.seatId
  useEffect(() => {
    if (v.phase !== 'reveal') return
    sfx.drumroll()
    const round = v.round
    const id = window.setTimeout(() => {
      setDoneRound(round)
      const r = revealRef.current
      if (!r || r.hung) sfx.select()
      else if (r.wasAI || (r.doubleAgent && r.seatId === mySeatId.current)) {
        sfx.caught()
        setBurst((b) => b + 1)
      } else {
        sfx.wrong()
        void shake.start({ x: [0, -14, 12, -9, 6, -3, 0], transition: { duration: 0.5 } })
      }
    }, 1250)
    return () => clearTimeout(id)
  }, [v.phase, v.round, shake])

  const stage: 'scanning' | 'done' = v.phase === 'reveal' && doneRound !== v.round ? 'scanning' : 'done'
  // Hide the result everywhere until the scan finishes.
  const masking = v.phase === 'reveal' && stage === 'scanning' && reveal && !reveal.hung ? reveal : null

  const seats: SeatLike[] = useMemo(
    () =>
      v.seats.map((s) => {
        const hide = masking?.seatId === s.id
        return {
          id: s.id,
          name: s.alias,
          color: s.color,
          face: s.face,
          alive: hide ? true : s.alive,
          revealed: hide ? null : s.revealed,
          isYou: s.isYou,
        }
      }),
    [v.seats, masking],
  )
  const byId = useMemo(() => Object.fromEntries([...seats, DETECTIVE].map((s) => [s.id, s])), [seats])
  const realById = useMemo(
    () => Object.fromEntries(v.seats.map((s) => [s.id, { id: s.id, name: s.alias, color: s.color, face: s.face, alive: s.alive, revealed: s.revealed, isYou: s.isYou } as SeatLike])),
    [v.seats],
  )
  const mySeat = v.seats.find((s) => s.isYou) ?? null
  const hudLives = masking && !masking.wasAI ? v.lives + 1 : v.lives
  const hudCaught = masking && masking.wasAI ? v.aiCaught - 1 : v.aiCaught

  // ----- the chat feed "typing in" -----
  const answerItems: FeedItem[] = v.answers.map((a) => ({ seatId: a.seatId, text: a.text, key: `a-${v.round}-${a.seatId}` }))
  const exchangeItems: FeedItem[] = v.exchanges.flatMap((e) => {
    const asker = e.askerSeatId ?? DETECTIVE.id
    const targetName = byId[e.targetSeatId]?.name ?? '?'
    const askerName = e.askerSeatId ? (byId[e.askerSeatId]?.name ?? '?') : 'you'
    return [
      { seatId: asker, text: e.question, key: `q-${e.id}`, meta: <>asks {targetName}</>, variant: 'ask' as const },
      { seatId: e.targetSeatId, text: e.reply, key: `r-${e.id}`, meta: <>replying to {askerName}</>, variant: 'reply' as const },
    ]
  })
  let items: FeedItem[] = []
  let prefix = 0
  if (v.phase === 'answer') items = sent && mySeat ? [{ seatId: mySeat.id, text: sent }] : []
  else if (v.phase === 'grill') items = answerItems
  else if (v.phase === 'vote' || v.phase === 'reveal') {
    items = [...answerItems, ...exchangeItems]
    prefix = answerItems.length
  }
  const typingCount = items.length - prefix
  const lead = v.phase === 'grill' ? 600 : 400
  const feedStart = (v.feedReadyAt ?? t) - typingCount * PER - lead
  const typed = Math.max(0, Math.min(typingCount, Math.floor((t - feedStart) / PER)))
  const animating = v.phase === 'grill' || v.phase === 'vote'
  const visible = animating && skipped !== phaseKey ? prefix + typed : items.length
  const feedReady = visible >= items.length

  useEffect(() => {
    if (animating && visible > prevVisible.current) sfx.message()
    prevVisible.current = visible
  }, [visible, animating])

  const typingFeed = animating && visible < items.length ? [items[visible].seatId] : []
  useEffect(() => {
    if (typingFeed.length === 0) return
    const id = window.setInterval(() => Math.random() < 0.5 && sfx.key(), 90)
    return () => clearInterval(id)
  }, [typingFeed.length])

  const answerTyping = v.phase === 'answer' ? seats.filter((s) => s.alive && !s.isYou).map((s) => s.id) : []
  const skipTyping = animating && !feedReady ? () => setSkipped(phaseKey) : undefined

  // ----- picking: a suspect to question, or to vote out -----
  const g = v.grill
  const audience = v.you.audience
  const realVoter = solo || (!!mySeat && mySeat.alive && !audience)
  const grillPicking = v.phase === 'grill' && !!g?.youAsk && feedReady
  const canVote = v.phase === 'vote'
  const picking = grillPicking || (canVote && feedReady)
  const pick = (id: string) => {
    if (!picking || id === v.you.seatId || id === DETECTIVE.id) return
    setSelected((cur) => (cur === id ? null : id))
    sfx.select()
  }
  const castVote = () => {
    if (!selected || !canVote) return
    send({ t: 'vote', seatId: selected })
    sfx.tap()
  }
  const submitAsk = (e: FormEvent) => {
    e.preventDefault()
    const text = askDraft.trim()
    if (!selected || !text) return
    send({ t: 'ask', seatId: selected, text })
    setAskDraft('')
    setSelected(null)
    sfx.message()
  }
  const submitReply = (e: FormEvent, id: string) => {
    e.preventDefault()
    const text = replyDraft.trim()
    if (!text) return
    send({ t: 'reply', id, text })
    setReplyDraft('')
    sfx.message()
  }

  const submitAnswer = (e: FormEvent) => {
    e.preventDefault()
    const text = draft.trim()
    if (!text) return
    send({ t: 'answer', text })
    setSent(text)
    sfx.message()
  }

  const secsLeft = v.deadline ? Math.max(0, Math.ceil((v.deadline - t) / 1000)) : 0
  const selName = selected ? byId[selected]?.name : null

  const handleBack = () => {
    if (solo || leaveArmed) return onLeave()
    setLeaveArmed(true)
    window.setTimeout(() => setLeaveArmed(false), 2200)
  }

  // ----- dock -----
  let dock: ReactNode = null
  if (v.phase === 'answer') {
    const fraction = v.deadline && v.deadlineKind === 'hard' ? (v.deadline - t) / TIMING.answerMs : null
    const progress = `${v.answeredCount}/${v.answerNeeded} answered`
    if (!solo && mySeat?.alive && !v.you.answered && !sent) {
      dock = (
        <motion.form key="compose" className="composer" onSubmit={submitAnswer} initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 30 }}>
          {fraction !== null && (
            <div className="timer-track slim">
              <motion.div className={`timer-fill ${secsLeft <= 10 ? 'urgent' : ''}`} style={{ scaleX: Math.max(0, fraction) }} />
            </div>
          )}
          <div className="composer-row">
            <input
              className="composer-input"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={LIMITS.answerMax}
              placeholder={v.you.doubleAgent ? `Answer as ${mySeat.alias}, but sound like an AI 😈` : `Answer as ${mySeat.alias}, like you'd text a friend`}
              autoFocus
              enterKeyHint="send"
              aria-label="Your answer"
            />
            <motion.button className="send-btn" type="submit" disabled={!draft.trim()} whileTap={{ scale: 0.9 }} aria-label="Send answer">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </motion.button>
          </div>
          <span className="timer-label">
            {secsLeft}s · {progress}
          </span>
        </motion.form>
      )
    } else {
      dock = (
        <motion.div key="waiting" className="dock-status" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          {fraction !== null && (
            <div className="timer-track slim">
              <motion.div className="timer-fill" style={{ scaleX: Math.max(0, fraction) }} />
            </div>
          )}
          <span className="timer-label">
            {solo
              ? 'Everyone is typing…'
              : audience
                ? `You're in the audience. Watching them answer · ${progress}`
                : mySeat && !mySeat.alive
                  ? `You're out. Watching the others answer · ${progress}`
                  : `Sent. Waiting for the others · ${progress}`}
          </span>
        </motion.div>
      )
    }
  } else if (v.phase === 'grill') {
    const askerNames = (g?.askerSeatIds ?? []).map((id) => byId[id]?.name ?? '?')
    if (!feedReady) {
      dock = (
        <motion.button key="skip" className="link-btn" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSkipped(phaseKey)}>
          Tap to skip ▸▸
        </motion.button>
      )
    } else if (g?.youAsk) {
      const askLeft = g.askDeadline ? Math.max(0, g.askDeadline - t) : null
      dock = (
        <motion.div key="ask" className="composer ask-dock" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 30 }}>
          {askLeft !== null && (
            <div className="timer-track slim">
              <motion.div className={`timer-fill ${askLeft <= 8000 ? 'urgent' : ''}`} style={{ scaleX: Math.max(0, askLeft / TIMING.askMs) }} />
            </div>
          )}
          <div className="ask-head">
            <span className="phase-chip">Interrogation</span>
            {selName ? (
              <span>
                Ask <b>{selName}</b> one question
              </span>
            ) : (
              <span>Tap a suspect to question them</span>
            )}
          </div>
          {selName && (
            <div className="chips">
              {g.suggestions.map((q) => (
                <motion.button key={q} type="button" className="chip" whileTap={{ scale: 0.94 }} onClick={() => setAskDraft(q)}>
                  {q}
                </motion.button>
              ))}
            </div>
          )}
          <form className="composer-row" onSubmit={submitAsk}>
            <input
              className="composer-input"
              value={askDraft}
              onChange={(e) => setAskDraft(e.target.value)}
              maxLength={LIMITS.questionMax}
              placeholder={selName ? `Ask ${selName} anything…` : 'Pick a suspect first'}
              disabled={!selected}
              enterKeyHint="send"
              aria-label="Your question"
            />
            <motion.button className="send-btn" type="submit" disabled={!selected || !askDraft.trim()} whileTap={{ scale: 0.9 }} aria-label="Send question">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </motion.button>
          </form>
          <span className="timer-label">
            {askLeft !== null && `${Math.ceil(askLeft / 1000)}s · `}
            <button
              type="button"
              className="link-btn inline"
              onClick={() => {
                sfx.tap()
                send({ t: 'skipAsk' })
              }}
            >
              Skip, no question
            </button>
          </span>
        </motion.div>
      )
    } else if (g && g.inbox.length > 0) {
      const q = g.inbox[0]
      const askerName = q.askerSeatId ? (byId[q.askerSeatId]?.name ?? 'Someone') : 'The detective'
      const fraction = v.deadline ? (v.deadline - t) / TIMING.grillMs : null
      dock = (
        <motion.form
          key={`reply-${q.id}`}
          className="composer reply-dock"
          onSubmit={(e) => submitReply(e, q.id)}
          initial={{ opacity: 0, y: 30, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 30 }}
        >
          {fraction !== null && (
            <div className="timer-track slim">
              <motion.div className={`timer-fill ${secsLeft <= 10 ? 'urgent' : ''}`} style={{ scaleX: Math.max(0, fraction) }} />
            </div>
          )}
          <div className="ask-head">
            <span className="phase-chip hot">You're being questioned</span>
          </div>
          <div className="incoming">
            <b>{askerName}</b> asks you: <span className="incoming-q">“{q.question}”</span>
          </div>
          <div className="composer-row">
            <input
              className="composer-input"
              value={replyDraft}
              onChange={(e) => setReplyDraft(e.target.value)}
              maxLength={LIMITS.answerMax}
              placeholder={v.you.doubleAgent ? 'Reply like a robot would 😈' : `Reply as ${mySeat?.alias ?? 'yourself'}`}
              autoFocus
              enterKeyHint="send"
              aria-label="Your reply"
            />
            <motion.button className="send-btn" type="submit" disabled={!replyDraft.trim()} whileTap={{ scale: 0.9 }} aria-label="Send reply">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </motion.button>
          </div>
          {fraction !== null && <span className="timer-label">{secsLeft}s to reply</span>}
        </motion.form>
      )
    } else {
      const who =
        solo
          ? 'Waiting for their reply…'
          : askerNames.length
            ? `${askerNames.join(' and ')} ${askerNames.length > 1 ? 'are' : 'is'} asking questions…`
            : 'Questions are flying…'
      dock = (
        <motion.div key="grill-wait" className="dock-status" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <span className="phase-chip">Interrogation</span>
          <span className="timer-label">
            {who}
            {!solo && v.deadline ? ` · ${secsLeft}s` : ''}
          </span>
          <span className="muted small">The questions and replies appear when voting starts.</span>
        </motion.div>
      )
    }
  } else if (v.phase === 'vote') {
    if (!feedReady) {
      dock = (
        <motion.button key="skip" className="link-btn" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSkipped(phaseKey)}>
          Tap to skip ▸▸
        </motion.button>
      )
    } else {
      const bonusMode = v.deadlineKind === 'bonus'
      const total = bonusMode ? TIMING.voteBonusSolo * 1000 : TIMING.voteMsParty
      const left = v.deadline ? Math.max(0, v.deadline - Math.max(t, v.feedReadyAt ?? t)) : 0
      const locked = !!v.you.vote && v.you.vote === selected
      const label = bonusMode
        ? left > 0
          ? `+${Math.round(left / 1000) * 10} speed bonus`
          : 'No bonus, take your time'
        : realVoter
          ? `${secsLeft}s · ${v.votesCast}/${v.votesNeeded} votes in`
          : `${audience ? 'Audience vote' : "You're out, so this vote"} is just for fun · ${secsLeft}s`
      const button = solo
        ? selName
          ? `Eliminate ${selName}`
          : 'Tap who you suspect'
        : locked
          ? realVoter
            ? `Voted ${selName}, waiting for others`
            : `You picked ${selName}`
          : selName
            ? v.you.vote
              ? `Change ${realVoter ? 'vote' : 'pick'} to ${selName}`
              : realVoter
                ? `Vote out ${selName}`
                : `Pick ${selName}`
            : 'Tap who you suspect'
      dock = (
        <VoteDock key="vote" fraction={left / total} urgent={left <= 5000} label={label} button={button} disabled={!selected || locked} onConfirm={castVote} />
      )
    }
  }

  // ----- reveal copy -----
  let revealSub: ReactNode = ''
  if (reveal) {
    const seat = reveal.seatId ? realById[reveal.seatId] : null
    if (reveal.hung) revealSub = 'Nobody voted, so nobody leaves this round.'
    else if (reveal.wasAI) revealSub = solo ? `You caught ${seat?.name}.` : `The room caught ${seat?.name}.`
    else if (reveal.doubleAgent && seat?.isYou)
      revealSub = (
        <>
          You were the <b>Double Agent</b> and they fell for it. You win! 😈 <span className="minus">−1 ♥ for the room</span>
        </>
      )
    else if (reveal.doubleAgent)
      revealSub = (
        <>
          {seat?.name} was <b>{reveal.realName}</b>, the secret <b>Double Agent</b> 😈 They wanted you to do that. <span className="minus">−1 ♥</span>
        </>
      )
    else if (seat?.isYou)
      revealSub = (
        <>
          They voted you out! You're a spectator now. <span className="minus">−1 ♥</span>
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
  const canAdvance = solo || v.you.isHost
  const tieText =
    reveal?.tieBreak && reveal.tiedSeatIds.length > 1
      ? `Tied vote between ${reveal.tiedSeatIds.map((id) => realById[id]?.name ?? '?').join(' and ')}, so one was picked at random.`
      : null
  const audienceText =
    reveal && reveal.audienceTally.length > 0
      ? 'Audience picked: ' + reveal.audienceTally.map((x) => `${realById[x.seatId]?.name ?? '?'} ${x.votes}`).join(' · ')
      : null
  const tallyText =
    !solo && reveal && reveal.tally.length > 0
      ? 'Votes: ' + reveal.tally.map((x) => `${realById[x.seatId]?.name ?? '?'} ${x.votes}`).join(' · ')
      : null

  return (
    <motion.section className="screen play-screen" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, scale: 0.98 }} transition={{ duration: 0.3 }}>
      <AnimatePresence>
        {leaveArmed && (
          <motion.div className="toast" initial={{ y: -60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -60, opacity: 0 }}>
            Tap back again to leave the game
          </motion.div>
        )}
      </AnimatePresence>
      <motion.div animate={shake} className="play-inner">
        <Hud
          title={
            v.round === 1 && v.phase === 'intro'
              ? solo
                ? 'Quick play'
                : `Room ${v.code}`
              : `Round ${v.round} of ${v.maxRounds}${audience ? ' · Audience' : v.audienceCount > 0 ? ` · 👀 ${v.audienceCount}` : ''}`
          }
          lives={hudLives}
          maxLives={v.maxLives}
          aiTotal={v.aiTotal}
          aiCaught={hudCaught}
          onBack={handleBack}
          backLabel="Leave game"
        />
        <SuspectStrip
          seats={seats}
          selected={selected}
          votable={picking}
          typingIds={new Set(v.phase === 'answer' ? answerTyping : typingFeed)}
          onPick={pick}
        />

        {v.phase === 'intro' && v.round === 1 ? (
          <CastIntro seats={seats} solo={solo} aiTotal={v.aiTotal} live={v.live} doubleAgent={v.you.doubleAgent} audience={audience} />
        ) : (
          v.question && <QuestionCard id={v.question.id} round={v.round} prompt={v.question.prompt} big={v.phase === 'intro'} />
        )}

        {!(v.phase === 'intro') && (
          <AnswerFeed
            roundKey={v.round}
            items={items}
            seatsById={byId}
            visibleCount={visible}
            typingSeatIds={v.phase === 'answer' ? answerTyping : typingFeed}
            selected={selected}
            votable={picking}
            onPick={pick}
            onSkip={skipTyping}
          />
        )}

        <div className="dock">
          <AnimatePresence mode="wait">{dock}</AnimatePresence>
        </div>
      </motion.div>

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
            button={canAdvance ? (reveal.final ? 'See results' : 'Next round') : undefined}
            onButton={() => {
              sfx.tap()
              send({ t: 'next' })
            }}
            footer={
              <>
                {tieText && <span className="tie-note">{tieText}</span>}
                {tallyText && <span>{tallyText}</span>}
                {audienceText && <span className="audience-note">{audienceText}</span>}
                {!canAdvance && v.deadline && <span>{reveal.final ? 'Results' : 'Next round'} in {secsLeft}s</span>}
              </>
            }
            burst={burst}
          />
        )}
      </AnimatePresence>
    </motion.section>
  )
}

function CastIntro({
  seats,
  solo,
  aiTotal,
  live,
  doubleAgent,
  audience,
}: {
  seats: SeatLike[]
  solo: boolean
  aiTotal: number
  live: boolean
  doubleAgent: boolean
  audience: boolean
}) {
  const me = seats.find((s) => s.isYou)
  useEffect(() => {
    const timers = seats.map((_, i) => window.setTimeout(() => sfx.pop(), 250 + i * 180))
    timers.push(window.setTimeout(() => sfx.caught(), 250 + seats.length * 180 + 400))
    return () => timers.forEach(clearTimeout)
  }, [seats.length]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="cast">
      {me ? (
        <motion.div className="cast-you" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 20 }}>
          <span className="muted small">Your secret alias</span>
          <div className="cast-you-row">
            <Avatar suspect={me} size={56} />
            <span className="cast-you-name">{me.name}</span>
          </div>
          {doubleAgent ? (
            <span className="double-agent-note">
              😈 You're the <b>Double Agent</b>. Act like an AI: you win if they vote you out.
            </span>
          ) : (
            <span className="muted small">Don't tell anyone which one is you.</span>
          )}
        </motion.div>
      ) : (
        <motion.h2 className="cast-title" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
          {audience ? "You're in the audience" : `${seats.length} players joined`}
        </motion.h2>
      )}
      <div className="cast-grid">
        {seats.map((s, i) => (
          <motion.div
            key={s.id}
            className={`cast-item ${s.isYou ? 'you' : ''}`}
            initial={{ scale: 0, rotate: -20, opacity: 0 }}
            animate={{ scale: 1, rotate: 0, opacity: 1 }}
            transition={{ delay: 0.25 + i * 0.18, type: 'spring', stiffness: 500, damping: 17 }}
          >
            <Avatar suspect={s} size={50} />
            <span>{s.name}</span>
          </motion.div>
        ))}
      </div>
      <motion.p
        className="warning-text glitch cast-warning"
        data-text={`${aiTotal} of them are not human.`}
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ delay: 0.25 + seats.length * 0.18 + 0.4, type: 'spring', stiffness: 300, damping: 18 }}
      >
        {aiTotal} of them are not human.
      </motion.p>
      {live && (
        <motion.span className="pill tiny live-pill" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.6 }}>
          <span className="live-dot" /> AI answers written live
        </motion.span>
      )}
      {solo && !me && <span className="sr-only">You are the detective this game.</span>}
    </div>
  )
}
