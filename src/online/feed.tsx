import type { FeedItem, SeatLike } from '../components/GameParts'
import { TIMING, type RoomView } from '../shared/protocol'

const PER = TIMING.perAnswerRevealMs

/** Stands in for the solo detective, who asks questions but has no seat. */
export const DETECTIVE: SeatLike = { id: 'detective', name: 'You', color: '#E5E7EB', face: { eyes: 0, mouth: 0, shape: 0 }, alive: true, revealed: null, isYou: true }

/**
 * The group chat as it "types in": answers during the interrogation, then the
 * questions and replies during the vote. Timed from the server clock so every
 * phone and the TV show the same message at the same moment.
 */
export function chatFeed(v: RoomView, byId: Record<string, SeatLike>, t: number, skipped: boolean) {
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
  if (v.phase === 'grill') items = answerItems
  else if (v.phase === 'vote' || v.phase === 'reveal') {
    items = [...answerItems, ...exchangeItems]
    prefix = answerItems.length
  }
  const typingCount = items.length - prefix
  const lead = v.phase === 'grill' ? 600 : 400
  const start = (v.feedReadyAt ?? t) - typingCount * PER - lead
  const typed = Math.max(0, Math.min(typingCount, Math.floor((t - start) / PER)))
  const animating = v.phase === 'grill' || v.phase === 'vote'
  const visible = animating && !skipped ? prefix + typed : items.length
  const feedReady = visible >= items.length
  const typingFeed = animating && visible < items.length ? [items[visible].seatId] : []
  return { items, visible, feedReady, typingFeed, animating }
}
