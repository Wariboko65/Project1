import { randomBytes, randomInt } from 'node:crypto'
import type { WebSocket } from 'ws'
import { HUMAN_PROTESTS, NAMES, PALETTE, QUESTIONS, type Question } from '../src/game/content.ts'
import {
  LIMITS,
  RULES,
  TIMING,
  type ClientMsg,
  type Difficulty,
  type FaceView,
  type Phase,
  type RevealView,
  type RoomMode,
  type RoomView,
  type ServerMsg,
} from '../src/shared/protocol.ts'
import { LIVE, PERSONAS, generateAnswer, type Persona } from './ai.ts'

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
}

interface Answer {
  text: string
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
  voteOpensAt: number | null = null
  deadline: number | null = null
  deadlineKind: 'hard' | 'bonus' | null = null
  reveal: RevealView | null = null
  history: Elimination[] = []
  styleSamples: string[] = []
  caughtTells: string[] = []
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

  addPlayer(name: string, socket: WebSocket): Player | string {
    if (this.phase !== 'lobby') return 'That game has already started. Ask the host to start a new one.'
    if (this.players.size >= (this.mode === 'solo' ? 1 : LIMITS.maxPlayers)) return 'This room is full.'
    const clean = cleanText(name, LIMITS.nameMax) || 'Player'
    let unique = clean
    let n = 2
    const taken = () => [...this.players.values()].some((p) => p.name.toLowerCase() === unique.toLowerCase())
    while (taken()) unique = `${clean} ${n++}`
    const p: Player = { id: id(), token: token(), name: unique, socket, seatId: null, joinedAt: Date.now() }
    this.players.set(p.id, p)
    if (!this.hostId) this.hostId = p.id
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
        if (this.phase === 'lobby') this.players.delete(p.id)
      }
    }
    this.ensureHost()
    // A disconnected voter should not stall the round.
    if (this.phase === 'vote') this.maybeResolveVote()
    if (this.phase === 'answer') this.maybeEndAnswers()
    this.broadcast()
  }

  leave(p: Player) {
    if (p.socket) p.socket = null
    if (this.phase === 'lobby' || this.phase === 'over') this.players.delete(p.id)
    this.ensureHost()
    this.broadcast()
  }

  connectedCount() {
    return [...this.players.values()].filter((p) => p.socket).length
  }

  private ensureHost() {
    const host = this.players.get(this.hostId)
    if (host?.socket) return
    const next = [...this.players.values()].filter((p) => p.socket).sort((a, b) => a.joinedAt - b.joinedAt)[0]
    if (next) this.hostId = next.id
  }

  private touch() {
    this.lastActive = Date.now()
  }

  // ----- messages -----

  handle(p: Player, msg: ClientMsg) {
    this.touch()
    const isHost = p.id === this.hostId
    switch (msg.t) {
      case 'start':
        if (!isHost) return this.error(p, 'Only the host can start the game.')
        if (this.phase !== 'lobby') return
        if (this.mode === 'party' && this.connectedCount() < LIMITS.minPartyPlayers)
          return this.error(p, `You need at least ${LIMITS.minPartyPlayers} players. Share the code!`)
        return this.startGame()
      case 'settings':
        if (isHost && this.phase === 'lobby' && (msg.difficulty === 'normal' || msg.difficulty === 'hard')) {
          this.difficulty = msg.difficulty
          this.broadcast()
        }
        return
      case 'answer':
        return this.submitAnswer(p, msg.text)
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
    for (const p of [...this.players.values()]) if (!p.socket) this.players.delete(p.id)
    const players = [...this.players.values()]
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
    }))
    for (const p of players) p.seatId = this.seats.find((s) => s.playerId === p.id)?.id ?? null

    this.questionOrder = shuffle(QUESTIONS)
    this.round = 1
    this.lives = MAX_LIVES
    this.history = []
    this.styleSamples = []
    this.caughtTells = []
    this.outcome = null
    this.startIntro()
  }

  private startIntro() {
    this.epoch++
    this.phase = 'intro'
    this.answers.clear()
    this.answerOrder = []
    this.votes.clear()
    this.reveal = null
    this.voteOpensAt = null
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
      this.startVote()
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

  private startVote() {
    this.clearTimer()
    this.phase = 'vote'
    this.answerOrder = shuffle(this.seats.filter((s) => s.alive && this.answers.has(s.id)).map((s) => s.id))
    const now = Date.now()
    this.voteOpensAt = now + this.answerOrder.length * TIMING.perAnswerRevealMs + 600
    if (this.mode === 'party') {
      this.deadline = this.voteOpensAt + TIMING.voteMsParty
      this.deadlineKind = 'hard'
      this.setTimer(this.deadline - now, () => this.resolveVote())
    } else {
      this.deadline = this.voteOpensAt + TIMING.voteBonusSolo * 1000
      this.deadlineKind = 'bonus'
    }
    this.broadcast()
  }

  private voters(): Player[] {
    if (this.mode === 'solo') return [...this.players.values()].filter((p) => p.socket)
    return [...this.players.values()].filter((p) => {
      const seat = this.seats.find((s) => s.id === p.seatId)
      return p.socket && seat?.alive
    })
  }

  private castVote(p: Player, seatId: unknown) {
    if (this.phase !== 'vote' || typeof seatId !== 'string') return
    if (!this.voters().includes(p)) return
    const target = this.seats.find((s) => s.id === seatId)
    if (!target?.alive || target.id === p.seatId) return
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

    // Real-human and scripted-human answers teach the AIs how this room talks.
    for (const s of this.seats) {
      const a = this.answers.get(s.id)
      if (s.alive && s.kind !== 'ai' && a && a.text !== '…') this.styleSamples.push(a.text)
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
      }
    } else {
      const seat = this.seats.find((s) => s.id === chosen.seatId)!
      seat.alive = false
      const wasAI = seat.kind === 'ai'
      const answer = this.answers.get(seat.id)
      if (wasAI) {
        if (answer?.tell) this.caughtTells.push(answer.tell)
      } else {
        this.lives -= 1
      }
      const seconds = this.voteOpensAt ? Math.max(0, (Date.now() - this.voteOpensAt) / 1000) : TIMING.voteBonusSolo
      this.history.push({ round: this.round, seatId: seat.id, wasAI, seconds })
      const realName = seat.playerId ? (this.players.get(seat.playerId)?.name ?? null) : null
      this.reveal = {
        hung: false,
        seatId: seat.id,
        wasAI,
        tell: wasAI ? (answer?.tell ?? null) : null,
        realName,
        protest: !wasAI && !realName ? HUMAN_PROTESTS[randomInt(HUMAN_PROTESTS.length)] : null,
        tally,
        final: false,
        tieBreak,
        tiedSeatIds: tieBreak ? leaders.map((x) => x.seatId) : [],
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
    for (const p of [...this.players.values()]) {
      if (!p.socket) this.players.delete(p.id)
      else p.seatId = null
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
    const showAnswers = this.phase === 'vote' || this.phase === 'reveal'
    const mySeat = this.seats.find((s) => s.id === p.seatId)
    const answering = this.seats.filter((s) => s.alive)
    return {
      code: this.code,
      mode: this.mode,
      difficulty: this.difficulty,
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
      voteOpensAt: this.voteOpensAt,
      you: {
        playerId: p.id,
        token: p.token,
        name: p.name,
        isHost: p.id === this.hostId,
        seatId: p.seatId,
        alive: mySeat ? mySeat.alive : true,
        answered: mySeat ? this.answers.has(mySeat.id) : false,
        vote: this.votes.get(p.id) ?? null,
      },
      lobby: [...this.players.values()].map((x) => ({ id: x.id, name: x.name, isHost: x.id === this.hostId, connected: !!x.socket })),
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
              lineup: this.seats.map((s) => ({
                seatId: s.id,
                alias: s.alias,
                color: s.color,
                face: s.face,
                kind: s.kind === 'ai' ? 'ai' : 'human',
                realName: s.playerId ? (this.players.get(s.playerId)?.name ?? null) : null,
                alive: s.alive,
              })),
            }
          : null,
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
