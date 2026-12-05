import { randomBytes, randomInt } from 'node:crypto'
import type { WebSocket } from 'ws'
import { AI_DODGES, FOLLOWUPS, HUMAN_DODGES, HUMAN_PROTESTS, NAMES, PALETTE, QUESTIONS, type Followup, type Question } from '../src/game/content.ts'
import {
  LIMITS,
  RULES,
  TIMING,
  type ClientMsg,
  type Difficulty,
  type ExchangeView,
  type FaceView,
  type GrillView,
  type Phase,
  type RevealView,
  type RoomMode,
  type RoomView,
  type ServerMsg,
} from '../src/shared/protocol.ts'
import { LIVE, PERSONAS, generateAnswer, generateFollowups, generateHumanReply, generateReply, type Persona } from './ai.ts'

// ---------- helpers ----------

function shuffle<T>(arr: readonly T[]): T[] {
  const a = arr.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

const token = () => randomBytes(16).toString('hex')
const id = () => randomBytes(6).toString('hex')

export function cleanText(raw: unknown, max: number): string {
  if (typeof raw !== 'string') return ''
  return raw
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

// ---------- types ----------

interface Player {
  id: string
  token: string
  name: string
  socket: WebSocket | null
  seatId: string | null
  joinedAt: number
  /** Watching without a seat: joined mid-game or the room was full. */
  audience: boolean
  /** A shared TV screen: shows the game, never plays. */
  display: boolean
  /** Question ids this player's device has already played, oldest first. */
  seen: string[]
}

type SeatKind = 'human' | 'ai' | 'filler'

interface Seat {
  id: string
  alias: string
  color: string
  face: FaceView
  kind: SeatKind
  playerId: string | null
  persona: Persona | null
  alive: boolean
  previousAnswers: string[]
  /** A real player secretly trying to get voted out as an AI. */
  doubleAgent: boolean
}

interface Answer {
  text: string
  tell: string | null
}

interface Exchange {
  id: string
  /** null = the solo detective. */
  askerSeatId: string | null
  targetSeatId: string
  question: string
  reply: string | null
  tell: string | null
}

interface Elimination {
  round: number
  seatId: string
  wasAI: boolean
  seconds: number
}

const MAX_LIVES = 2

// ---------- Room ----------

export class Room {
  readonly code: string
  readonly mode: RoomMode
  difficulty: Difficulty
  doubleAgentMode = false
  players = new Map<string, Player>()
  hostId = ''
  phase: Phase = 'lobby'
  seats: Seat[] = []
  round = 0
  lives = MAX_LIVES
  questionOrder: Question[] = []
  answers = new Map<string, Answer>()
  answerOrder: string[] = []
  votes = new Map<string, string>()
  /** Votes from the audience and from players who are already out. */
  audienceVotes = new Map<string, string>()
  feedReadyAt: number | null = null
  // Interrogation state
  askQueue: string[] = []
  askPointer = 0
  askerSeatIds: string[] = []
  askDone = new Set<string>()
  askDeadline: number | null = null
  suggestions: string[] = []
  suggestionsBySeat = new Map<string, string[]>()
  suggestionsLoading = false
  exchanges: Exchange[] = []
  deadline: number | null = null
  deadlineKind: 'hard' | 'bonus' | null = null
  reveal: RevealView | null = null
  history: Elimination[] = []
  styleSamples: string[] = []
  caughtTells: string[] = []
  doubleAgentWon = false
  /** Question ids already played in this room, across games. */
  playedHere: string[] = []
  outcome: 'win' | 'lose' | null = null
  endReason: 'caught' | 'lives' | 'rounds' | 'no-voters' = 'caught'
  lastActive = Date.now()
  private timer: NodeJS.Timeout | null = null
  /** Bumped whenever a round changes, so late async AI results are ignored. */
  private epoch = 0

  constructor(code: string, mode: RoomMode, difficulty: Difficulty) {
    this.code = code
    this.mode = mode
    this.difficulty = difficulty
  }

  // ----- connection management -----

  addPlayer(name: string, socket: WebSocket, display = false, seenRaw?: unknown): Player | string {
    const seen = Array.isArray(seenRaw) ? seenRaw.filter((x): x is string => typeof x === 'string' && x.length <= 32).slice(-80) : []
    if (display) {
      if (this.mode !== 'party') return 'Only friend rooms can be shown on a TV.'
      if ([...this.players.values()].filter((p) => p.display).length >= 4) return 'Too many screens on this room.'
      const p: Player = { id: id(), token: token(), name: 'TV', socket, seatId: null, joinedAt: Date.now(), audience: false, display: true, seen: [] }
      this.players.set(p.id, p)
      this.touch()
      return p
    }
    if (this.mode === 'solo' && this.players.size >= 1) return 'This room is full.'
    // Late arrivals and overflow watch as the audience.
    const audience = this.mode === 'party' && (this.phase !== 'lobby' || this.seatedPlayers().length >= LIMITS.maxPlayers)
    if (audience && this.audienceCount() >= LIMITS.maxAudience) return 'This room is full.'
    const clean = cleanText(name, LIMITS.nameMax) || 'Player'
    let unique = clean
    let n = 2
    const taken = () => [...this.players.values()].some((p) => !p.display && p.name.toLowerCase() === unique.toLowerCase())
    while (taken()) unique = `${clean} ${n++}`
    const p: Player = { id: id(), token: token(), name: unique, socket, seatId: null, joinedAt: Date.now(), audience, display: false, seen }
    this.players.set(p.id, p)
    if (!this.hostId && !audience) this.hostId = p.id
    this.touch()
    return p
  }

  resume(tok: string, socket: WebSocket): Player | null {
    const p = [...this.players.values()].find((x) => x.token === tok)
    if (!p) return null
    if (p.socket && p.socket !== socket) p.socket.close(4000, 'replaced')
    p.socket = socket
    this.touch()
    return p
  }

  detach(socket: WebSocket) {
    for (const p of this.players.values()) {
      if (p.socket === socket) {
        p.socket = null
        // A TV keeps its place so it can reconnect after a refresh.
        if (this.phase === 'lobby' && !p.display) this.players.delete(p.id)
      }
    }
    this.ensureHost()
    // A disconnected voter should not stall the round.
    if (this.phase === 'vote') this.maybeResolveVote()
    if (this.phase === 'answer') this.maybeEndAnswers()
    if (this.phase === 'grill') this.maybeEndGrill()
    this.broadcast()
  }

  leave(p: Player) {
    if (p.socket) p.socket = null
    if (this.phase === 'lobby' || this.phase === 'over' || p.audience) this.players.delete(p.id)
    this.ensureHost()
    this.broadcast()
  }

  connectedCount() {
    return [...this.players.values()].filter((p) => p.socket).length
  }

  /** Players with a seat (or waiting for one), not the audience. */
  seatedPlayers() {
    return [...this.players.values()].filter((p) => !p.audience && !p.display)
  }

  audienceCount() {
    return [...this.players.values()].filter((p) => p.audience && p.socket).length
  }

  private ensureHost() {
    const host = this.players.get(this.hostId)
    if (host?.socket && !host.audience) return
    const next = this.seatedPlayers().filter((p) => p.socket).sort((a, b) => a.joinedAt - b.joinedAt)[0]
    if (next) this.hostId = next.id
  }

  private touch() {
    this.lastActive = Date.now()
  }

  // ----- messages -----

  handle(p: Player, msg: ClientMsg) {
    this.touch()
    if (p.display && msg.t !== 'leave') return
    const isHost = p.id === this.hostId
    switch (msg.t) {
      case 'start':
        if (!isHost) return this.error(p, 'Only the host can start the game.')
        if (this.phase !== 'lobby') return
        if (this.mode === 'party' && this.seatedPlayers().filter((x) => x.socket).length < LIMITS.minPartyPlayers)
          return this.error(p, `You need at least ${LIMITS.minPartyPlayers} players. Share the code!`)
        return this.startGame()
      case 'settings':
        if (!isHost || this.phase !== 'lobby') return
        if (msg.difficulty === 'normal' || msg.difficulty === 'hard') this.difficulty = msg.difficulty
        if (typeof msg.doubleAgent === 'boolean' && this.mode === 'party') this.doubleAgentMode = msg.doubleAgent
        this.broadcast()
        return
      case 'answer':
        return this.submitAnswer(p, msg.text)
      case 'ask':
        return this.ask(p, msg.seatId, msg.text)
      case 'skipAsk':
        return this.skipAsk(p)
      case 'reply':
        return this.submitReply(p, msg.id, msg.text)
      case 'vote':
        return this.castVote(p, msg.seatId)
      case 'next':
        if (this.phase === 'reveal' && (isHost || this.mode === 'solo')) this.advance()
        return
      case 'again':
        if (this.phase === 'over' && isHost) this.backToLobby()
        return
      case 'leave':
        return this.leave(p)
      default:
        return
    }
  }

  private error(p: Player, message: string) {
    send(p.socket, { t: 'error', message })
  }

  // ----- game flow -----

  private setTimer(ms: number, fn: () => void) {
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      this.timer = null
      fn()
    }, ms)
  }

  private clearTimer() {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
  }

  private startGame() {
    // Players who dropped out of the lobby don't get a seat.
    for (const p of [...this.players.values()]) if (!p.socket && !p.display) this.players.delete(p.id)
    const players = this.seatedPlayers()
    const humanSeats = this.mode === 'party' ? players.length : 0
    // At most 2 AIs, and never more AIs than real players.
    const aiCount = this.mode === 'solo' ? RULES.maxAI : Math.min(RULES.maxAI, humanSeats)
    const fillers = this.mode === 'solo' ? 6 - aiCount : Math.max(0, 5 - humanSeats - aiCount)

    const realNames = new Set(players.map((p) => p.name.toLowerCase()))
    const aliases = shuffle(NAMES.filter((n) => !realNames.has(n.toLowerCase())))
    const colors = shuffle(PALETTE)
    const personas = shuffle(PERSONAS)
    const kinds: { kind: SeatKind; playerId: string | null }[] = [
      ...(this.mode === 'party' ? players.map((p) => ({ kind: 'human' as const, playerId: p.id })) : []),
      ...Array.from({ length: aiCount }, () => ({ kind: 'ai' as const, playerId: null })),
      ...Array.from({ length: fillers }, () => ({ kind: 'filler' as const, playerId: null })),
    ]
    const faces = shuffle(
      Array.from({ length: 48 }, (_, i) => ({
        eyes: (i % 4) as FaceView['eyes'],
        mouth: (Math.floor(i / 4) % 4) as FaceView['mouth'],
        shape: (Math.floor(i / 16) % 3) as FaceView['shape'],
      })),
    )

    this.seats = shuffle(kinds).map((k, i) => ({
      id: `seat${i}`,
      alias: aliases[i % aliases.length],
      color: colors[i % colors.length],
      face: faces[i],
      kind: k.kind,
      playerId: k.playerId,
      persona: k.kind === 'ai' ? personas[i % personas.length] : null,
      alive: true,
      previousAnswers: [],
      doubleAgent: false,
    }))
    for (const p of players) p.seatId = this.seats.find((s) => s.playerId === p.id)?.id ?? null
    if (this.mode === 'party' && this.doubleAgentMode && players.length >= RULES.doubleAgentMinPlayers) {
      const humans = this.seats.filter((s) => s.kind === 'human')
      humans[randomInt(humans.length)].doubleAgent = true
    }
    this.askQueue = shuffle(this.seats.map((s) => s.id))
    this.askPointer = 0
    this.doubleAgentWon = false

    this.questionOrder = this.freshQuestions(players)
    this.round = 1
    this.lives = MAX_LIVES
    this.history = []
    this.styleSamples = []
    this.caughtTells = []
    this.outcome = null
    this.startIntro()
  }

  /**
   * Questions nobody here has played come first. Then the ones fewest players
   * have seen, and among those the ones seen longest ago.
   */
  private freshQuestions(players: Player[]): Question[] {
    // This room's own earlier games count too, even if a device forgot.
    const roomSeen = new Set(this.playedHere)
    const score = (q: Question) => {
      let seenBy = roomSeen.has(q.id) ? players.length + 1 : 0
      let recency = 0
      for (const p of players) {
        const i = p.seen.indexOf(q.id)
        if (i >= 0) {
          seenBy++
          recency = Math.max(recency, i + 1)
        }
      }
      return seenBy * 1000 + recency
    }
    return shuffle(QUESTIONS)
      .map((q, i) => ({ q, i, s: score(q) }))
      .sort((a, b) => a.s - b.s || a.i - b.i)
      .map((x) => x.q)
  }

  private startIntro() {
    this.epoch++
    this.phase = 'intro'
    if (this.questionOrder.length) {
      const qid = this.question().id
      if (!this.playedHere.includes(qid)) this.playedHere.push(qid)
    }
    this.answers.clear()
    this.answerOrder = []
    this.votes.clear()
    this.audienceVotes.clear()
    this.reveal = null
    this.feedReadyAt = null
    this.askerSeatIds = []
    this.askDone.clear()
    this.askDeadline = null
    this.suggestions = []
    this.suggestionsBySeat.clear()
    this.suggestionsLoading = false
    this.exchanges = []
    this.deadline = null
    this.deadlineKind = null
    this.setTimer(this.round === 1 ? TIMING.firstIntroMs : TIMING.introMs, () => this.startAnswers())
    this.broadcast()
  }

  private question(): Question {
    return this.questionOrder[(this.round - 1) % this.questionOrder.length]
  }

  private startAnswers() {
    const epoch = this.epoch
    const q = this.question()
    this.phase = 'answer'
    const alive = this.seats.filter((s) => s.alive)

    // Scripted humans answer straight from the human-written bank.
    const humanBank = shuffle(q.human)
    const aiBank = shuffle(q.ai)
    let hb = 0
    let ab = 0
    for (const s of alive.filter((x) => x.kind === 'filler')) {
      this.answers.set(s.id, { text: humanBank[hb++ % humanBank.length], tell: null })
    }

    // Live AIs write fresh answers in parallel.
    for (const s of alive.filter((x) => x.kind === 'ai')) {
      const fallback = () => {
        const pick = aiBank[ab++ % aiBank.length]
        return { text: pick.text, tell: pick.tell }
      }
      void generateAnswer(
        {
          question: q.prompt,
          persona: s.persona ?? PERSONAS[0],
          difficulty: this.difficulty,
          styleSamples: this.styleSamples.slice(-8),
          caughtTells: this.caughtTells.slice(-4),
          previousAnswers: s.previousAnswers.slice(-3),
        },
        fallback,
      ).then((res) => {
        if (epoch !== this.epoch || this.phase !== 'answer') return
        this.answers.set(s.id, { text: res.text, tell: res.tell })
        s.previousAnswers.push(res.text)
        this.maybeEndAnswers()
        this.broadcast()
      })
    }

    if (this.mode === 'party') {
      this.deadline = Date.now() + TIMING.answerMs
      this.deadlineKind = 'hard'
      this.setTimer(TIMING.answerMs, () => {
        // Anyone who didn't answer in time stays silent.
        for (const s of this.seats) if (s.alive && s.kind === 'human' && !this.answers.has(s.id)) this.answers.set(s.id, { text: '…', tell: null })
        this.maybeEndAnswers()
        this.broadcast()
      })
    }
    this.maybeEndAnswers()
    this.broadcast()
  }

  private maybeEndAnswers() {
    if (this.phase !== 'answer') return
    const pending = this.seats.filter((s) => s.alive && !this.answers.has(s.id))
    // Disconnected players don't hold up the round.
    const blocking = pending.filter((s) => s.kind !== 'human' || this.players.get(s.playerId ?? '')?.socket)
    if (blocking.length === 0) {
      for (const s of pending) this.answers.set(s.id, { text: '…', tell: null })
      this.startGrill()
    }
  }

  private submitAnswer(p: Player, raw: unknown) {
    if (this.phase !== 'answer' || !p.seatId) return
    const seat = this.seats.find((s) => s.id === p.seatId)
    if (!seat?.alive || this.answers.has(seat.id)) return
    const text = cleanText(raw, LIMITS.answerMax)
    if (!text) return
    this.answers.set(seat.id, { text, tell: null })
    this.maybeEndAnswers()
    this.broadcast()
  }

  // ----- interrogation -----

  private startGrill() {
    this.clearTimer()
    const epoch = this.epoch
    this.phase = 'grill'
    const alive = this.seats.filter((s) => s.alive)
    this.answerOrder = shuffle(alive.filter((s) => this.answers.has(s.id)).map((s) => s.id))
    const now = Date.now()
    this.feedReadyAt = now + this.answerOrder.length * TIMING.perAnswerRevealMs + 600
    const qid = this.question().id
    const followups = FOLLOWUPS.filter((f) => f.sameAs !== qid)
    this.suggestions = shuffle(followups).slice(0, 3).map((f) => f.q)
    this.suggestionsBySeat.clear()
    this.exchanges = []
    this.askDone.clear()

    // With live AI, write follow-ups about what each suspect actually said,
    // while the answers are still typing in.
    if (LIVE) {
      this.suggestionsLoading = true
      void generateFollowups(
        this.question().prompt,
        this.answerOrder.map((sid) => ({
          seatId: sid,
          name: this.seats.find((s) => s.id === sid)?.alias ?? '?',
          answer: this.answers.get(sid)?.text ?? '…',
        })),
      ).then((map) => {
        if (epoch !== this.epoch || this.phase !== 'grill') return
        this.suggestionsLoading = false
        if (map) this.suggestionsBySeat = map
        this.broadcast()
      })
    }

    if (this.mode === 'solo') {
      // The detective asks one suspect one question; no clock in solo.
      this.askerSeatIds = []
      this.askDeadline = null
      this.deadline = null
      this.deadlineKind = null
      this.broadcast()
      return
    }

    // Askers take turns, so over a game everyone gets to question someone.
    const want = Math.min(alive.length >= 6 ? 3 : 2, alive.length)
    const picked: string[] = []
    for (let i = 0; i < this.askQueue.length && picked.length < want; i++) {
      const sid = this.askQueue[(this.askPointer + i) % this.askQueue.length]
      if (alive.some((s) => s.id === sid)) picked.push(sid)
    }
    const lastIdx = this.askQueue.indexOf(picked[picked.length - 1])
    this.askPointer = (lastIdx + 1) % this.askQueue.length
    this.askerSeatIds = picked

    this.askDeadline = this.feedReadyAt + TIMING.askMs
    this.deadline = this.feedReadyAt + TIMING.grillMs
    this.deadlineKind = 'hard'

    // Bots ask once they've "read" the chat, at a human-ish moment.
    for (const sid of picked) {
      const seat = this.seats.find((s) => s.id === sid)!
      if (seat.kind === 'human') continue
      // Give live AI a few extra seconds to write questions about the answers.
      const tryAsk = (tries: number) => {
        if (epoch !== this.epoch || this.phase !== 'grill') return
        if (this.suggestionsLoading && tries < 5) return void setTimeout(() => tryAsk(tries + 1), 1500)
        this.botAsk(seat)
        this.broadcast()
      }
      setTimeout(() => tryAsk(0), this.feedReadyAt - now + 2000 + randomInt(6000))
    }
    // Real players who haven't asked by the ask deadline pass their turn.
    setTimeout(() => {
      if (epoch !== this.epoch || this.phase !== 'grill') return
      for (const sid of this.askerSeatIds) {
        const seat = this.seats.find((s) => s.id === sid)
        if (seat?.kind === 'human') this.askDone.add(sid)
      }
      this.maybeEndGrill()
      this.broadcast()
    }, this.askDeadline - now)
    this.setTimer(this.deadline - now, () => this.endGrill())
    this.broadcast()
  }

  private botAsk(seat: Seat) {
    if (this.askDone.has(seat.id) || !seat.alive) return
    const targets = this.seats.filter((s) => s.alive && s.id !== seat.id)
    if (!targets.length) return this.askDone.add(seat.id)
    const target = targets[randomInt(targets.length)]
    const used = new Set(this.exchanges.map((e) => e.question))
    // Prefer a question about what the target actually said.
    const tailored = (this.suggestionsBySeat.get(target.id) ?? []).filter((q) => !used.has(q))
    if (tailored.length) return this.addExchange(seat.id, target, tailored[randomInt(tailored.length)])
    const pool = FOLLOWUPS.filter((f) => f.sameAs !== this.question().id)
    const options = pool.filter((f) => !used.has(f.q))
    const f = (options.length ? options : pool)[randomInt((options.length ? options : pool).length)]
    this.addExchange(seat.id, target, f.q)
  }

  private addExchange(askerSeatId: string | null, target: Seat, question: string) {
    const epoch = this.epoch
    const ex: Exchange = { id: id(), askerSeatId, targetSeatId: target.id, question, reply: null, tell: null }
    this.exchanges.push(ex)
    this.askDone.add(askerSeatId ?? 'solo')
    const followup: Followup | undefined = FOLLOWUPS.find((f) => f.q === question)

    if (target.kind === 'filler') {
      const bank = followup?.human ?? HUMAN_DODGES
      const fromBank = () => bank[randomInt(bank.length)]
      if (followup || !LIVE) ex.reply = fromBank()
      else {
        // A question about their own answer: with live AI, reply in that person's voice
        // instead of dodging (always dodging would be a giveaway).
        void generateHumanReply(
          {
            question: this.question().prompt,
            ownAnswer: this.answers.get(target.id)?.text ?? '',
            followup: question,
            styleSamples: this.styleSamples.slice(-6),
          },
          fromBank,
        ).then((text) => {
          if (epoch !== this.epoch || this.phase !== 'grill' || ex.reply !== null) return
          ex.reply = text
          this.maybeEndGrill()
          this.broadcast()
        })
      }
    } else if (target.kind === 'ai') {
      const fallback = () => {
        const bank = followup?.ai ?? AI_DODGES
        const pick = bank[randomInt(bank.length)]
        return { text: pick.text, tell: pick.tell }
      }
      void generateReply(
        {
          question: this.question().prompt,
          persona: target.persona ?? PERSONAS[0],
          difficulty: this.difficulty,
          styleSamples: this.styleSamples.slice(-8),
          caughtTells: this.caughtTells.slice(-4),
          previousAnswers: target.previousAnswers.slice(-3),
          followup: question,
          ownAnswer: this.answers.get(target.id)?.text ?? '',
        },
        fallback,
      ).then((res) => {
        if (epoch !== this.epoch || this.phase !== 'grill' || ex.reply !== null) return
        ex.reply = res.text
        ex.tell = res.tell
        this.maybeEndGrill()
        this.broadcast()
      })
    }
    this.maybeEndGrill()
  }

  private ask(p: Player, seatId: unknown, raw: unknown) {
    if (this.phase !== 'grill' || typeof seatId !== 'string') return
    const key = this.mode === 'solo' ? 'solo' : p.seatId
    if (!key || this.askDone.has(key)) return
    if (this.mode === 'party' && !this.askerSeatIds.includes(key)) return
    const target = this.seats.find((s) => s.id === seatId)
    if (!target?.alive || target.id === p.seatId) return
    const text = cleanText(raw, LIMITS.questionMax)
    if (!text) return
    this.addExchange(this.mode === 'solo' ? null : key, target, text)
    this.broadcast()
  }

  private skipAsk(p: Player) {
    if (this.phase !== 'grill') return
    const key = this.mode === 'solo' ? 'solo' : p.seatId
    if (!key || (this.mode === 'party' && !this.askerSeatIds.includes(key))) return
    this.askDone.add(key)
    this.maybeEndGrill()
    this.broadcast()
  }

  private submitReply(p: Player, exId: unknown, raw: unknown) {
    if (this.phase !== 'grill' || typeof exId !== 'string') return
    const ex = this.exchanges.find((e) => e.id === exId)
    if (!ex || ex.reply !== null || ex.targetSeatId !== p.seatId) return
    const text = cleanText(raw, LIMITS.answerMax)
    if (!text) return
    ex.reply = text
    this.maybeEndGrill()
    this.broadcast()
  }

  private isConnectedHuman(seatId: string) {
    const seat = this.seats.find((s) => s.id === seatId)
    return seat?.kind === 'human' && !!this.players.get(seat.playerId ?? '')?.socket
  }

  private maybeEndGrill() {
    if (this.phase !== 'grill') return
    const askersPending =
      this.mode === 'solo'
        ? !this.askDone.has('solo')
        : this.askerSeatIds.some((sid) => {
            if (this.askDone.has(sid)) return false
            const seat = this.seats.find((s) => s.id === sid)
            return seat?.kind !== 'human' || this.isConnectedHuman(sid)
          })
    const repliesPending = this.exchanges.some((e) => {
      if (e.reply !== null) return false
      const seat = this.seats.find((s) => s.id === e.targetSeatId)
      return seat?.kind !== 'human' || this.isConnectedHuman(e.targetSeatId)
    })
    if (!askersPending && !repliesPending) this.endGrill()
  }

  private endGrill() {
    if (this.phase !== 'grill') return
    for (const e of this.exchanges) {
      if (e.reply !== null) continue
      const seat = this.seats.find((s) => s.id === e.targetSeatId)
      if (seat?.kind === 'ai') {
        // The live reply was too slow: use a scripted one.
        const f = FOLLOWUPS.find((x) => x.q === e.question)
        const bank = f?.ai ?? AI_DODGES
        const pick = bank[randomInt(bank.length)]
        e.reply = pick.text
        e.tell = pick.tell
      } else if (seat?.kind === 'filler') e.reply = HUMAN_DODGES[randomInt(HUMAN_DODGES.length)]
      else e.reply = '…'
    }
    this.startVote()
  }

  private startVote() {
    this.clearTimer()
    this.phase = 'vote'
    const now = Date.now()
    // Each interrogation types in as a question, then a reply.
    this.feedReadyAt = now + this.exchanges.length * 2 * TIMING.perAnswerRevealMs + 400
    if (this.mode === 'party') {
      this.deadline = this.feedReadyAt + TIMING.voteMsParty
      this.deadlineKind = 'hard'
      this.setTimer(this.deadline - now, () => this.resolveVote())
    } else {
      this.deadline = this.feedReadyAt + TIMING.voteBonusSolo * 1000
      this.deadlineKind = 'bonus'
    }
    this.broadcast()
  }

  private voters(): Player[] {
    if (this.mode === 'solo') return [...this.players.values()].filter((p) => p.socket)
    return this.seatedPlayers().filter((p) => {
      const seat = this.seats.find((s) => s.id === p.seatId)
      return p.socket && seat?.alive
    })
  }

  private castVote(p: Player, seatId: unknown) {
    if (this.phase !== 'vote' || typeof seatId !== 'string') return
    const target = this.seats.find((s) => s.id === seatId)
    if (!target?.alive || target.id === p.seatId) return
    if (p.display) return
    if (!this.voters().includes(p)) {
      // The audience and players who are out vote just for fun.
      if (this.mode === 'party') {
        this.audienceVotes.set(p.id, seatId)
        this.broadcast()
      }
      return
    }
    this.votes.set(p.id, seatId)
    this.maybeResolveVote()
    this.broadcast()
  }

  private maybeResolveVote() {
    if (this.phase !== 'vote') return
    const voters = this.voters()
    if (voters.length > 0 && voters.every((v) => this.votes.has(v.id))) this.resolveVote()
  }

  private resolveVote() {
    if (this.phase !== 'vote') return
    this.clearTimer()
    const tallyMap = new Map<string, number>()
    for (const [pid, sid] of this.votes) {
      if (this.players.has(pid)) tallyMap.set(sid, (tallyMap.get(sid) ?? 0) + 1)
    }
    const tally = [...tallyMap.entries()].map(([seatId, votes]) => ({ seatId, votes })).sort((a, b) => b.votes - a.votes)
    // Most votes leaves. A tie is broken at random so the game always moves on.
    const leaders = tally.length ? tally.filter((x) => x.votes === tally[0].votes) : []
    const hung = leaders.length === 0
    const tieBreak = leaders.length > 1
    const chosen = leaders[randomInt(Math.max(1, leaders.length))]

    const audienceMap = new Map<string, number>()
    for (const [pid, sid] of this.audienceVotes) {
      if (this.players.has(pid)) audienceMap.set(sid, (audienceMap.get(sid) ?? 0) + 1)
    }
    const audienceTally = [...audienceMap.entries()].map(([seatId, votes]) => ({ seatId, votes })).sort((a, b) => b.votes - a.votes)

    // Real-human and scripted-human messages teach the AIs how this room talks.
    // (Not the Double Agent's: they're trying to sound like a machine.)
    for (const s of this.seats) {
      if (!s.alive || s.kind === 'ai' || s.doubleAgent) continue
      const a = this.answers.get(s.id)
      if (a && a.text !== '…') this.styleSamples.push(a.text)
      for (const e of this.exchanges) if (e.targetSeatId === s.id && e.reply && e.reply !== '…') this.styleSamples.push(e.reply)
    }
    this.styleSamples = this.styleSamples.slice(-12)

    if (hung) {
      this.reveal = {
        hung: true,
        seatId: null,
        wasAI: false,
        tell: null,
        realName: null,
        protest: null,
        tally,
        final: false,
        tieBreak: false,
        tiedSeatIds: [],
        doubleAgent: false,
        audienceTally,
      }
    } else {
      const seat = this.seats.find((s) => s.id === chosen.seatId)!
      seat.alive = false
      const wasAI = seat.kind === 'ai'
      const answer = this.answers.get(seat.id)
      const replyTell = this.exchanges.find((e) => e.targetSeatId === seat.id && e.tell)?.tell ?? null
      const tell = answer?.tell ?? replyTell
      if (wasAI) {
        if (tell) this.caughtTells.push(tell)
      } else {
        this.lives -= 1
      }
      if (seat.doubleAgent) this.doubleAgentWon = true
      const seconds = this.feedReadyAt ? Math.max(0, (Date.now() - this.feedReadyAt) / 1000) : TIMING.voteBonusSolo
      this.history.push({ round: this.round, seatId: seat.id, wasAI, seconds })
      const realName = seat.playerId ? (this.players.get(seat.playerId)?.name ?? null) : null
      this.reveal = {
        hung: false,
        seatId: seat.id,
        wasAI,
        tell: wasAI ? tell : null,
        realName,
        protest: !wasAI && !realName ? HUMAN_PROTESTS[randomInt(HUMAN_PROTESTS.length)] : null,
        tally,
        final: false,
        tieBreak,
        tiedSeatIds: tieBreak ? leaders.map((x) => x.seatId) : [],
        doubleAgent: seat.doubleAgent,
        audienceTally,
      }
    }

    const aiLeft = this.seats.filter((s) => s.alive && s.kind === 'ai').length
    const humanVotersLeft = this.mode === 'solo' || this.seats.some((s) => s.alive && s.kind === 'human')
    const maxRounds = Math.min(RULES.maxRounds, this.questionOrder.length)
    if (aiLeft === 0) {
      this.outcome = 'win'
      this.endReason = 'caught'
    } else if (this.lives <= 0) {
      this.outcome = 'lose'
      this.endReason = 'lives'
    } else if (!humanVotersLeft) {
      this.outcome = 'lose'
      this.endReason = 'no-voters'
    } else if (this.round >= maxRounds) {
      this.outcome = 'lose'
      this.endReason = 'rounds'
    }
    this.reveal.final = this.outcome !== null

    this.phase = 'reveal'
    this.deadline = null
    this.deadlineKind = null
    if (this.mode === 'party') {
      this.deadline = Date.now() + TIMING.revealMsParty
      this.deadlineKind = 'hard'
      this.setTimer(TIMING.revealMsParty, () => this.advance())
    }
    this.broadcast()
  }

  private advance() {
    if (this.phase !== 'reveal') return
    this.clearTimer()
    if (this.outcome) {
      this.phase = 'over'
      this.deadline = null
      this.deadlineKind = null
      this.epoch++
      this.broadcast()
      return
    }
    this.round += 1
    this.startIntro()
  }

  private backToLobby() {
    this.clearTimer()
    this.epoch++
    let seated = 0
    for (const p of [...this.players.values()].sort((a, b) => Number(a.audience) - Number(b.audience) || a.joinedAt - b.joinedAt)) {
      if (p.display) continue
      if (!p.socket) {
        this.players.delete(p.id)
        continue
      }
      p.seatId = null
      // The audience gets to play next game, while there's room.
      p.audience = seated >= LIMITS.maxPlayers
      if (!p.audience) seated++
    }
    this.ensureHost()
    this.phase = 'lobby'
    this.seats = []
    this.round = 0
    this.reveal = null
    this.outcome = null
    this.deadline = null
    this.deadlineKind = null
    this.broadcast()
  }

  /** Solo scoring matches the offline game so stats stay comparable. */
  private score(): number | null {
    if (this.mode !== 'solo' || !this.outcome) return null
    let s = 0
    for (const h of this.history) if (h.wasAI) s += 500 + Math.max(0, Math.round(TIMING.voteBonusSolo - h.seconds)) * 10
    if (this.outcome === 'win') s += this.lives * 300 + Math.max(0, 6 - this.history.length) * 100
    return s
  }

  // ----- views -----

  view(p: Player): RoomView {
    const showAnswers = this.phase === 'grill' || this.phase === 'vote' || this.phase === 'reveal'
    const showExchanges = this.phase === 'vote' || this.phase === 'reveal'
    const mySeat = this.seats.find((s) => s.id === p.seatId)
    const answering = this.seats.filter((s) => s.alive)
    return {
      code: this.code,
      mode: this.mode,
      difficulty: this.difficulty,
      doubleAgentMode: this.doubleAgentMode,
      live: LIVE,
      phase: this.phase,
      round: this.round,
      maxRounds: Math.min(RULES.maxRounds, this.questionOrder.length || RULES.maxRounds),
      lives: this.lives,
      maxLives: MAX_LIVES,
      aiTotal: this.seats.filter((s) => s.kind === 'ai').length,
      aiCaught: this.seats.filter((s) => s.kind === 'ai' && !s.alive).length,
      serverNow: Date.now(),
      deadline: this.deadline,
      deadlineKind: this.deadlineKind,
      feedReadyAt: this.feedReadyAt,
      you: {
        playerId: p.id,
        token: p.token,
        name: p.name,
        isHost: p.id === this.hostId,
        seatId: p.seatId,
        alive: mySeat ? mySeat.alive : true,
        answered: mySeat ? this.answers.has(mySeat.id) : false,
        vote: this.votes.get(p.id) ?? this.audienceVotes.get(p.id) ?? null,
        audience: p.audience,
        doubleAgent: !!mySeat?.doubleAgent,
        display: p.display,
      },
      lobby: this.seatedPlayers().map((x) => ({ id: x.id, name: x.name, isHost: x.id === this.hostId, connected: !!x.socket })),
      seats: this.seats.map((s) => ({
        id: s.id,
        alias: s.alias,
        color: s.color,
        face: s.face,
        alive: s.alive,
        revealed: s.alive && this.phase !== 'over' ? null : s.kind === 'ai' ? 'ai' : 'human',
        isYou: s.id === p.seatId,
      })),
      question: this.phase === 'lobby' || this.phase === 'over' ? null : { id: this.question().id, prompt: this.question().prompt },
      answeredCount: answering.filter((s) => this.answers.has(s.id)).length,
      answerNeeded: answering.length,
      answers: showAnswers ? this.answerOrder.map((sid) => ({ seatId: sid, text: this.answers.get(sid)?.text ?? '…' })) : [],
      grill: this.phase === 'grill' ? this.grillView(p) : null,
      exchanges: showExchanges
        ? this.exchanges.map(
            (e): ExchangeView => ({ id: e.id, askerSeatId: e.askerSeatId, targetSeatId: e.targetSeatId, question: e.question, reply: e.reply ?? '…' }),
          )
        : [],
      audienceCount: this.audienceCount(),
      votesCast: this.votes.size,
      votesNeeded: this.voters().length,
      reveal: this.phase === 'reveal' ? this.reveal : null,
      result:
        this.phase === 'over' && this.outcome
          ? {
              outcome: this.outcome,
              reason: this.endReason,
              score: this.score(),
              trail: this.history.map((h) => h.wasAI),
              doubleAgent: (() => {
                const da = this.seats.find((s) => s.doubleAgent)
                return da ? { seatId: da.id, won: this.doubleAgentWon } : null
              })(),
              lineup: this.seats.map((s) => ({
                seatId: s.id,
                alias: s.alias,
                color: s.color,
                face: s.face,
                kind: s.kind === 'ai' ? 'ai' : 'human',
                realName: s.playerId ? (this.players.get(s.playerId)?.name ?? null) : null,
                alive: s.alive,
                doubleAgent: s.doubleAgent,
              })),
            }
          : null,
    }
  }

  private grillView(p: Player): GrillView {
    const key = this.mode === 'solo' ? 'solo' : p.seatId
    const youAsk =
      this.mode === 'solo' ? !this.askDone.has('solo') : !!key && this.askerSeatIds.includes(key) && !this.askDone.has(key)
    return {
      askerSeatIds: this.askerSeatIds,
      youAsk,
      inbox: this.exchanges
        .filter((e) => e.reply === null && !!p.seatId && e.targetSeatId === p.seatId)
        .map((e) => ({ id: e.id, askerSeatId: e.askerSeatId, question: e.question })),
      suggestions: this.suggestions,
      suggestionsBySeat: Object.fromEntries(this.suggestionsBySeat),
      suggestionsLoading: this.suggestionsLoading,
      askDeadline: this.askDeadline,
      asked: this.exchanges.length,
      replied: this.exchanges.filter((e) => e.reply !== null).length,
      total: this.mode === 'solo' ? 1 : this.askerSeatIds.length,
    }
  }

  broadcast() {
    for (const p of this.players.values()) send(p.socket, { t: 'room', view: this.view(p) })
  }

  dispose() {
    this.clearTimer()
    this.epoch++
  }
}

export function send(socket: WebSocket | null, msg: ServerMsg) {
  if (socket && socket.readyState === 1) socket.send(JSON.stringify(msg))
}
