// Wire protocol shared by the game client and the game server.
// The server is authoritative: clients send intents, the server sends each
// player their own view of the room after every change.

export type Phase = 'lobby' | 'intro' | 'answer' | 'vote' | 'reveal' | 'over'
export type RoomMode = 'solo' | 'party'
export type Difficulty = 'normal' | 'hard'

export interface FaceView {
  eyes: 0 | 1 | 2 | 3
  mouth: 0 | 1 | 2 | 3
  shape: 0 | 1 | 2
}

export interface SeatView {
  id: string
  /** In-game alias. Real players get one too, so nobody knows who is who. */
  alias: string
  color: string
  face: FaceView
  alive: boolean
  /** Only set once a seat has been voted out. */
  revealed: 'ai' | 'human' | null
  isYou: boolean
}

export interface LobbyPlayer {
  id: string
  name: string
  isHost: boolean
  connected: boolean
}

export interface AnswerView {
  seatId: string
  text: string
}

export interface RevealView {
  /** No clear majority: nobody leaves this round. */
  hung: boolean
  seatId: string | null
  wasAI: boolean
  tell: string | null
  /** Set when the eliminated seat was a real player in the room. */
  realName: string | null
  protest: string | null
  tally: { seatId: string; votes: number }[]
  /** True when this reveal ends the game. */
  final: boolean
  /** The top vote was tied, so one of the tied players was picked at random. */
  tieBreak: boolean
  tiedSeatIds: string[]
}

export interface LineupEntry {
  seatId: string
  alias: string
  color: string
  face: FaceView
  kind: 'ai' | 'human'
  realName: string | null
  alive: boolean
}

export interface ResultView {
  outcome: 'win' | 'lose'
  lineup: LineupEntry[]
  /** Solo games are scored; party games are a team win or loss. */
  score: number | null
  /** One entry per elimination, true when an AI was caught. */
  trail: boolean[]
  /** Why the game ended. */
  reason: 'caught' | 'lives' | 'rounds' | 'no-voters'
}

export interface YouView {
  playerId: string
  token: string
  name: string
  isHost: boolean
  seatId: string | null
  alive: boolean
  answered: boolean
  vote: string | null
}

export interface RoomView {
  code: string
  mode: RoomMode
  difficulty: Difficulty
  /** True when AI answers are written live by a language model. */
  live: boolean
  phase: Phase
  round: number
  maxRounds: number
  lives: number
  maxLives: number
  aiTotal: number
  aiCaught: number
  serverNow: number
  /** 'hard' ends the phase; 'bonus' only drains the solo speed bonus. */
  deadline: number | null
  deadlineKind: 'hard' | 'bonus' | null
  /** When the answers have finished "typing" and voting opens. */
  voteOpensAt: number | null
  you: YouView
  lobby: LobbyPlayer[]
  seats: SeatView[]
  question: { id: string; prompt: string } | null
  answeredCount: number
  answerNeeded: number
  answers: AnswerView[]
  votesCast: number
  votesNeeded: number
  reveal: RevealView | null
  result: ResultView | null
}

export type ClientMsg =
  | { t: 'create'; name: string; mode: RoomMode; difficulty?: Difficulty }
  | { t: 'join'; code: string; name: string }
  | { t: 'resume'; code: string; token: string }
  | { t: 'start' }
  | { t: 'settings'; difficulty: Difficulty }
  | { t: 'answer'; text: string }
  | { t: 'vote'; seatId: string }
  | { t: 'next' }
  | { t: 'again' }
  | { t: 'leave' }

export type ServerMsg =
  | { t: 'room'; view: RoomView }
  | { t: 'error'; message: string; fatal?: boolean }

export const RULES = {
  /** Never more than this many AIs in a game, and never more AIs than real players. */
  maxAI: 2,
  /** If the AIs are still hiding after this many rounds, they win. */
  maxRounds: 8,
} as const

export const LIMITS = {
  nameMax: 16,
  answerMax: 140,
  maxPlayers: 8,
  minPartyPlayers: 2,
} as const

export const TIMING = {
  introMs: 2600,
  firstIntroMs: 5200,
  answerMs: 50_000,
  perAnswerRevealMs: 1000,
  voteMsParty: 40_000,
  voteBonusSolo: 30,
  revealMsParty: 10_000,
} as const
