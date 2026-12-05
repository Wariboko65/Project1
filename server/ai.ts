import Anthropic from '@anthropic-ai/sdk'
import type { Difficulty } from '../src/shared/protocol.ts'

// ---------- Personas: each AI seat plays a different kind of person ----------

export interface Persona {
  id: string
  description: string
}

export const PERSONAS: Persona[] = [
  { id: 'nurse', description: 'a 23-year-old nursing student on night shifts; types fast in all lowercase, short replies, says "lol" now and then' },
  { id: 'dad', description: 'a 45-year-old dad; proper capital letters, slightly corny jokes, the occasional "haha"' },
  { id: 'dev', description: 'a tired software developer; dry humour, deadpan, never uses exclamation marks' },
  { id: 'teen', description: 'a 16-year-old; abbreviations like rn, tbh, ngl, no punctuation, sometimes a single emoji' },
  { id: 'teacher', description: 'a retired primary-school teacher; full sentences, warm, a little nosy' },
  { id: 'gym', description: 'a gym-obsessed guy in his twenties; enthusiastic, CAPS for emphasis, mentions protein' },
  { id: 'mum', description: 'a busy mum of three; types quickly between tasks, the occasional typo, mentions her kids' },
  { id: 'artist', description: 'an art student; a bit chaotic and random, vivid oddly specific details' },
  { id: 'office', description: 'a sarcastic office worker who hates Mondays and meetings' },
  { id: 'football', description: 'a football fan who brings everything back to football' },
]

// ---------- Live mode ----------

const MODEL = process.env.AI_MODEL ?? 'claude-opus-5-5'

export const LIVE =
  process.env.AI_MODE !== 'offline' && Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN)

const client = LIVE ? new Anthropic({ timeout: 20_000, maxRetries: 1 }) : null

const SYSTEM = `You are an AI player in "Who's the AI?", a party game played in a group chat on phones.
Each round every player answers the same casual question. Some players are real humans. You, and one or two other AIs, are secretly pretending to be human. After reading all the answers, the humans vote out whoever they think is an AI.

Your job: write the answer a real person with your persona would actually type, so you blend in.

How real people answer in this game:
- One short message, usually 3 to 20 words, typed quickly on a phone.
- Specific and personal: a real object, place, person or small embarrassing detail, not a general statement.
- Often lowercase, loose punctuation, the odd abbreviation.
- They pick a side and don't justify it. No life lessons, no "it depends", no balanced pros and cons.
- No em dashes, no neat lists of three, no travel-brochure adjectives.
- Copy the vibe of the real human answers you are shown: their length, casing, slang and emoji use.

Keep it friendly and PG-13. Never mention being an AI, the game, or the other players.

Reply with JSON only:
- "answer": the exact message you send to the group chat.
- "tell": a short phrase (at most 10 words) that will be shown to the players after you are caught, naming what gave you away (or what most likely would).`

const OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    answer: { type: 'string' },
    tell: { type: 'string' },
  },
  required: ['answer', 'tell'],
  additionalProperties: false,
} as const

export interface AIContext {
  question: string
  persona: Persona
  difficulty: Difficulty
  /** Recent real-human answers from this room, so the AI copies the room's style. */
  styleSamples: string[]
  /** What gave away AIs that were caught earlier this game. */
  caughtTells: string[]
  /** This seat's own earlier answers, for a consistent character. */
  previousAnswers: string[]
}

export interface GeneratedAnswer {
  text: string
  tell: string
  source: 'live' | 'bank'
}

function buildPrompt(ctx: AIContext): string {
  const list = (items: string[], empty: string) => (items.length ? items.map((s) => `- ${s}`).join('\n') : empty)
  const difficulty =
    ctx.difficulty === 'hard'
      ? 'Hard: leave no giveaway at all. Be as convincingly human as you can.'
      : 'Normal: leave exactly ONE subtle giveaway that a sharp player could notice (slightly too polished, a touch too balanced, an oddly generic detail). Keep it subtle: the answer should still mostly pass as human.'

  return `Your persona: ${ctx.persona.description}

Question: ${ctx.question}

Difficulty: ${difficulty}

Real human answers from this room so far (match their vibe):
${list(ctx.styleSamples, '(none yet: just sound like a normal person texting)')}

Your own earlier answers this game (stay in character):
${list(ctx.previousAnswers, '(none yet)')}

Giveaways that got AIs caught earlier this game (avoid them):
${list(ctx.caughtTells, '(none yet)')}`
}

function clean(text: string): string {
  return text
    .replace(/^["'“”]+|["'“”]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160)
}

async function callJson(system: string, prompt: string, schema: Record<string, unknown>): Promise<unknown> {
  if (!client) throw new Error('offline')
  const response = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 4000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: {
      effort: 'low',
      format: { type: 'json_schema', schema },
    },
    system,
    messages: [{ role: 'user', content: prompt }],
  })
  if (response.stop_reason === 'refusal') throw new Error('model declined')
  const block = response.content.find((b) => b.type === 'text')
  if (!block || block.type !== 'text') throw new Error('no text in response')
  return JSON.parse(block.text)
}

async function callModel(system: string, prompt: string): Promise<{ text: string; tell: string }> {
  const parsed = (await callJson(system, prompt, OUTPUT_SCHEMA)) as { answer?: unknown; tell?: unknown }
  const text = typeof parsed.answer === 'string' ? clean(parsed.answer) : ''
  const tell = typeof parsed.tell === 'string' ? parsed.tell.trim().slice(0, 90) : ''
  if (!text) throw new Error('empty answer')
  return { text, tell: tell || 'Just a little too smooth' }
}

function logFallback(err: unknown) {
  if (err instanceof Anthropic.RateLimitError) console.warn('[ai] rate limited, using scripted answer')
  else if (err instanceof Anthropic.APIError) console.warn(`[ai] API error ${err.status}: ${err.message}`)
  else if ((err as Error).message !== 'offline') console.warn('[ai] falling back to scripted answer:', (err as Error).message)
}

export async function generateAnswer(ctx: AIContext, fallback: () => { text: string; tell: string }): Promise<GeneratedAnswer> {
  if (!client) return { ...fallback(), source: 'bank' }
  try {
    return { ...(await callModel(SYSTEM, buildPrompt(ctx))), source: 'live' }
  } catch (err) {
    logFallback(err)
    return { ...fallback(), source: 'bank' }
  }
}

// ---------- Interrogation replies ----------

export interface ReplyContext extends AIContext {
  /** The follow-up question someone asked this AI. */
  followup: string
  /** What this AI answered to the round's question. */
  ownAnswer: string
}

const REPLY_SYSTEM = `${SYSTEM}

This is the interrogation step: another player has just asked you a follow-up question, directly. Reply the way a real person would when put on the spot in a group chat: short, specific, maybe a bit defensive or jokey. If it is about your earlier answer, stay consistent with it. Never refuse with a lecture, never praise the question.`

export async function generateReply(ctx: ReplyContext, fallback: () => { text: string; tell: string }): Promise<GeneratedAnswer> {
  if (!client) return { ...fallback(), source: 'bank' }
  try {
    const prompt = `${buildPrompt(ctx)}

Your answer this round was: ${ctx.ownAnswer}

Someone in the chat now asks you: ${ctx.followup}`
    return { ...(await callModel(REPLY_SYSTEM, prompt)), source: 'live' }
  } catch (err) {
    logFallback(err)
    return { ...fallback(), source: 'bank' }
  }
}

// ---------- Follow-up questions about what each player said ----------

const FOLLOWUP_SYSTEM = `You help run "Who's the AI?", a party game in a group chat. Everyone answered the same question; some of them are secretly AIs.
Now players get to interrogate each other. For each player, write follow-up questions that dig into what THEY said, the way a nosy friend would in a group chat, to test whether the answer came from real life.

Good follow-ups:
- Point at a specific detail in their answer ("wait which cafe was that", "how long ago was the puddle thing").
- Ask for a concrete detail only someone who lived it would know (a name, a place, a time, what happened next).
- Short and casual: lowercase, at most 12 words, no emojis needed.
- Playful, never mean, PG-13.
If an answer is just "…" or empty, ask why they went quiet.

Reply with JSON only: one entry per player, using their name exactly as given, each with exactly 2 questions.`

const FOLLOWUP_SCHEMA = {
  type: 'object',
  properties: {
    players: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          questions: { type: 'array', items: { type: 'string' } },
        },
        required: ['name', 'questions'],
        additionalProperties: false,
      },
    },
  },
  required: ['players'],
  additionalProperties: false,
} as const

/**
 * Suggested follow-up questions for each seat, written about that seat's own
 * answer. Returns null when live AI is off or the call fails (the game then
 * uses its built-in questions).
 */
export async function generateFollowups(
  question: string,
  entries: { seatId: string; name: string; answer: string }[],
): Promise<Map<string, string[]> | null> {
  if (!client || entries.length === 0) return null
  try {
    const prompt = `The question was: ${question}

Answers:
${entries.map((e) => `- ${e.name}: ${e.answer}`).join('\n')}`
    const parsed = (await callJson(FOLLOWUP_SYSTEM, prompt, FOLLOWUP_SCHEMA)) as { players?: { name?: unknown; questions?: unknown }[] }
    const out = new Map<string, string[]>()
    for (const p of parsed.players ?? []) {
      const entry = entries.find((e) => typeof p.name === 'string' && e.name.toLowerCase() === p.name.trim().toLowerCase())
      if (!entry || !Array.isArray(p.questions)) continue
      const qs = p.questions
        .filter((q): q is string => typeof q === 'string')
        .map((q) => clean(q).slice(0, 100))
        .filter(Boolean)
        .slice(0, 2)
      if (qs.length) out.set(entry.seatId, qs)
    }
    return out.size ? out : null
  } catch (err) {
    logFallback(err)
    return null
  }
}

// ---------- Replies for the scripted "human" players ----------

const HUMAN_REPLY_SYSTEM = `You write replies for a scripted HUMAN player in "Who's the AI?", a party game in a group chat.
This player's answer to the round's question was written by a real person. Someone has now asked them a follow-up. Write the reply that same real person would text back.

- Match the style of their answer exactly: casing, punctuation, slang, length.
- One short message, usually 2 to 15 words. Specific, a little messy, maybe jokey or defensive.
- Stay consistent with their answer and make up a plausible small detail if needed.
- Do NOT be polished, balanced or helpful. No em dashes, no lists, no praise for the question.
- PG-13. Never mention AI, the game or the other players.

Reply with JSON only: "answer" is the exact message; "tell" is an empty string.`

export async function generateHumanReply(
  ctx: { question: string; ownAnswer: string; followup: string; styleSamples: string[] },
  fallback: () => string,
): Promise<string> {
  if (!client) return fallback()
  try {
    const prompt = `The round's question: ${ctx.question}

Their answer: ${ctx.ownAnswer}

Other real messages from this chat, for vibe:
${ctx.styleSamples.length ? ctx.styleSamples.map((s) => `- ${s}`).join('\n') : '(none)'}

Someone asks them: ${ctx.followup}`
    return (await callModel(HUMAN_REPLY_SYSTEM, prompt)).text
  } catch (err) {
    logFallback(err)
    return fallback()
  }
}
