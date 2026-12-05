// Wire protocol shared by the game client and the game server.
// The server is authoritative: clients send intents, the server sends each
// player their own view of the room after every change.

export type Phase = 'lobby' | 'intro' | 'answer' | 'grill' | 'vote' | 'reveal' | 'over'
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

/** One interrogation: someone asks a suspect a follow-up, the suspect replies. */
export interface ExchangeView {
  id: string
  /** null when the asker is the solo detective (you). */
  askerSeatId: string | null
  targetSeatId: string
  question: string
  reply: string
}

/** Your own tasks during the interrogation phase. */
export interface GrillView {
  /** Seats picked to ask a question this round. */
  askerSeatIds: string[]
  /** True while you still get to ask (or skip). */
  youAsk: boolean
  /** Questions waiting for your reply. */
  inbox: { id: string; askerSeatId: string | null; question: string }[]
  /** General suggested questions, for anyone. */
  suggestions: string[]
  /** Questions about what each suspect actually said (live AI only). */
  suggestionsBySeat: Record<string, string[]>
  /** The tailored questions are still being written. */
  suggestionsLoading: boolean
  askDeadline: number | null
  asked: number
  replied: number
  total: number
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
  /** The voted-out player was the secret Double Agent. */
  doubleAgent: boolean
  /** Votes from the audience and players who are already out. Just for fun. */
  audienceTally: { seatId: string; votes: number }[]
}

export interface LineupEntry {
  seatId: string
  alias: string
  color: string
  face: FaceView
  kind: 'ai' | 'human'
  realName: string | null
  alive: boolean
  doubleAgent: boolean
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
  /** The Double Agent, if this game had one. They win if the room voted them out. */
  doubleAgent: { seatId: string; won: boolean } | null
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
  /** Watching and voting for fun, without a seat. */
  audience: boolean
  /** You're the secret Double Agent: get yourself voted out as an AI. */
  doubleAgent: boolean
  /** This connection is a shared TV / big screen, not a player. */
  display: boolean
}

export interface RoomView {
  code: string
  mode: RoomMode
  difficulty: Difficulty
  /** Host setting: one real player is secretly the Double Agent. */
  doubleAgentMode: boolean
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
  /** When the chat has finished "typing in" (answers in the grill phase, the interrogations in the vote phase). */
  feedReadyAt: number | null
  you: YouView
  lobby: LobbyPlayer[]
  seats: SeatView[]
  question: { id: string; prompt: string } | null
  answeredCount: number
  answerNeeded: number
  answers: AnswerView[]
  grill: GrillView | null
  /** Interrogations, shown from the vote phase on. */
  exchanges: ExchangeView[]
  audienceCount: number
  votesCast: number
  votesNeeded: number
  reveal: RevealView | null
  result: ResultView | null
}

export type ClientMsg =
  | { t: 'create'; name: string; mode: RoomMode; difficulty?: Difficulty; display?: boolean; seen?: string[] }
  | { t: 'join'; code: string; name: string; display?: boolean; seen?: string[] }
  | { t: 'resume'; code: string; token: string }
  | { t: 'start' }
  | { t: 'settings'; difficulty?: Difficulty; doubleAgent?: boolean }
  | { t: 'answer'; text: string }
  | { t: 'ask'; seatId: string; text: string }
  | { t: 'skipAsk' }
  | { t: 'reply'; id: string; text: string }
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
  /** The Double Agent role needs at least this many real players. */
  doubleAgentMinPlayers: 3,
} as const

export const LIMITS = {
  nameMax: 16,
  answerMax: 140,
  maxPlayers: 8,
  minPartyPlayers: 2,
  maxAudience: 100,
  questionMax: 100,
} as const

export const TIMING = {
  introMs: 2600,
  firstIntroMs: 5200,
  answerMs: 50_000,
  perAnswerRevealMs: 1000,
  /** Interrogation: time to pick someone and ask, then time left to reply. */
  askMs: 25_000,
  grillMs: 55_000,
  voteMsParty: 40_000,
  voteBonusSolo: 30,
  revealMsParty: 10_000,
} as const
