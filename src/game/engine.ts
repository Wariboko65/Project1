import { freshFirst, loadSeen } from './seen'
import { NAMES, PALETTE, QUESTIONS, type Question } from './content'

// ---------- Seeded randomness (so the Daily puzzle is identical for everyone) ----------

export function hashSeed(str: string): number {
  let h = 1779033703 ^ str.length
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353)
    h = (h << 13) | (h >>> 19)
  }
  return h >>> 0
}

export function mulberry32(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export type Rng = () => number

export function shuffle<T>(arr: readonly T[], rng: Rng): T[] {
  const a = arr.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

// ---------- Types ----------

export interface Face {
  eyes: 0 | 1 | 2 | 3
  mouth: 0 | 1 | 2 | 3
  shape: 0 | 1 | 2
}

export interface Suspect {
  id: string
  name: string
  color: string
  face: Face
  isAI: boolean
  alive: boolean
  /** round number in which they were eliminated */
  outRound?: number
}

export interface Answer {
  suspectId: string
  text: string
  tell?: string
}

export interface RoundRecord {
  round: number
  questionId: string
  eliminatedId: string
  wasAI: boolean
  seconds: number
}

export type Mode = 'daily' | 'quick'

export const SUSPECT_COUNT = 6
export const AI_COUNT = 2
export const START_LIVES = 2
export const VOTE_SECONDS = 30

export interface Game {
  mode: Mode
  seedLabel: string
  dayNumber: number
  suspects: Suspect[]
  questionOrder: Question[]
  round: number // 1-based
  lives: number
  answers: Answer[]
  history: RoundRecord[]
  /** seed for dealing each round's answers */
  rngState: number
}

// ---------- Daily helpers ----------

const EPOCH = Date.UTC(2026, 11, 1) // Daily #1 = 1 Dec 2026

export function todayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function dayNumber(d = new Date()): number {
  const local = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())
  return Math.floor((local - EPOCH) / 86_400_000) + 1
}

// ---------- Setup ----------

export function newGame(mode: Mode): Game {
  const seedLabel = mode === 'daily' ? `daily-${todayKey()}` : `quick-${Date.now()}-${Math.random()}`
  const seed = hashSeed(seedLabel)
  const rng = mulberry32(seed)

  const names = shuffle(NAMES, rng).slice(0, SUSPECT_COUNT)
  const colors = shuffle(PALETTE, rng)
  const aiIdx = new Set(shuffle([...Array(SUSPECT_COUNT).keys()], rng).slice(0, AI_COUNT))

  const suspects: Suspect[] = names.map((name, i) => ({
    id: `s${i}`,
    name,
    color: colors[i % colors.length],
    face: {
      eyes: (i % 4) as Face['eyes'],
      mouth: ((i * 3 + 1) % 4) as Face['mouth'],
      shape: (i % 3) as Face['shape'],
    },
    isAI: aiIdx.has(i),
    alive: true,
  }))

  const game: Game = {
    mode,
    seedLabel,
    dayNumber: dayNumber(),
    suspects,
    // Daily is the same for everyone; other games lead with questions this device hasn't played.
    questionOrder: mode === 'daily' ? shuffle(QUESTIONS, rng) : freshFirst(shuffle(QUESTIONS, rng), loadSeen()),
    round: 1,
    lives: START_LIVES,
    answers: [],
    history: [],
    rngState: Math.floor(rng() * 2 ** 32),
  }
  game.answers = dealAnswers(game)
  return game
}

export function currentQuestion(g: Game): Question {
  return g.questionOrder[(g.round - 1) % g.questionOrder.length]
}

function dealAnswers(g: Game): Answer[] {
  const rng = mulberry32(g.rngState + g.round * 7919)
  const q = currentQuestion(g)
  const human = shuffle(q.human, rng)
  const ai = shuffle(q.ai, rng)
  let hi = 0
  let ai_i = 0
  const answers: Answer[] = g.suspects
    .filter((s) => s.alive)
    .map((s) => {
      if (s.isAI) {
        const pick = ai[ai_i++ % ai.length]
        return { suspectId: s.id, text: pick.text, tell: pick.tell }
      }
      return { suspectId: s.id, text: human[hi++ % human.length] }
    })
  return shuffle(answers, rng)
}

// ---------- Actions ----------

export type Outcome = 'continue' | 'win' | 'lose'

export function eliminate(g: Game, suspectId: string, seconds: number): { game: Game; wasAI: boolean; outcome: Outcome } {
  const target = g.suspects.find((s) => s.id === suspectId)
  if (!target) throw new Error('unknown suspect')
  const wasAI = target.isAI
  const suspects = g.suspects.map((s) => (s.id === suspectId ? { ...s, alive: false, outRound: g.round } : s))
  const lives = wasAI ? g.lives : g.lives - 1
  const history = [...g.history, { round: g.round, questionId: currentQuestion(g).id, eliminatedId: suspectId, wasAI, seconds }]
  const aiLeft = suspects.filter((s) => s.isAI && s.alive).length
  const outcome: Outcome = aiLeft === 0 ? 'win' : lives <= 0 ? 'lose' : 'continue'
  return { game: { ...g, suspects, lives, history }, wasAI, outcome }
}

export function nextRound(g: Game): Game {
  const next = { ...g, round: g.round + 1 }
  next.answers = dealAnswers(next)
  return next
}

// ---------- Scoring & sharing ----------

export function score(g: Game, outcome: Outcome): number {
  let s = 0
  for (const h of g.history) {
    if (h.wasAI) s += 500 + Math.max(0, VOTE_SECONDS - h.seconds) * 10
  }
  if (outcome === 'win') s += g.lives * 300 + Math.max(0, 6 - g.history.length) * 100
  return s
}

export function shareText(g: Game, outcome: Outcome, pts: number): string {
  const title = g.mode === 'daily' ? `Who's the AI? Daily #${g.dayNumber}` : `Who's the AI?`
  const trail = g.history.map((h) => (h.wasAI ? '🤖' : '🙋')).join('')
  const hearts = '❤️'.repeat(g.lives) + '🖤'.repeat(START_LIVES - g.lives)
  const verdict = outcome === 'win' ? `Caught both AIs in ${g.history.length} rounds` : 'The AIs got away'
  return `${title}\n${trail}  ${hearts}\n${verdict} · ${pts} pts`
}

// ---------- Local stats ----------

export interface Stats {
  played: number
  wins: number
  streak: number
  best: number
  lastDaily?: string
  lastDailyWin?: boolean
  /** Days in a row with at least one game played. */
  dayStreak?: number
  bestDayStreak?: number
  lastPlayedDay?: string
}

const STATS_KEY = 'wta.stats.v1'

export function loadStats(): Stats {
  try {
    const raw = localStorage.getItem(STATS_KEY)
    if (raw) return JSON.parse(raw) as Stats
  } catch {
    /* ignore */
  }
  return { played: 0, wins: 0, streak: 0, best: 0 }
}

export function recordResult(g: Game, outcome: Outcome, pts: number): Stats {
  return recordOutcome(outcome === 'win', pts, g.mode === 'daily')
}

/** The day streak as it stands today: it lapses after a full day without playing. */
export function dayStreak(s: Stats): number {
  if (!s.lastPlayedDay || !s.dayStreak) return 0
  const today = todayKey()
  const yesterday = todayKey(new Date(Date.now() - 86_400_000))
  return s.lastPlayedDay === today || s.lastPlayedDay === yesterday ? s.dayStreak : 0
}

function bumpDay(s: Stats) {
  const today = todayKey()
  if (s.lastPlayedDay === today) return
  s.dayStreak = dayStreak(s) + 1
  s.bestDayStreak = Math.max(s.bestDayStreak ?? 0, s.dayStreak)
  s.lastPlayedDay = today
}

function saveStats(s: Stats) {
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(s))
  } catch {
    /* ignore */
  }
}

/** Party games don't change your solo stats, but they keep your day streak alive. */
export function recordPlayedToday(): Stats {
  const s = loadStats()
  bumpDay(s)
  saveStats(s)
  return s
}

export function recordOutcome(won: boolean, pts: number, daily: boolean): Stats {
  const s = loadStats()
  bumpDay(s)
  s.played += 1
  if (won) {
    s.wins += 1
    s.streak += 1
  } else {
    s.streak = 0
  }
  s.best = Math.max(s.best, pts)
  if (daily) {
    s.lastDaily = todayKey()
    s.lastDailyWin = won
  }
  saveStats(s)
  return s
}
