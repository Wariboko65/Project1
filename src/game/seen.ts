// Remembers which round questions this device has already played, so new
// games lead with fresh ones. Kept small and local; nothing leaves the device
// except the list of question ids sent when joining a game.

const KEY = 'wta.seenQ.v1'
const MAX = 80

export function loadSeen(): string[] {
  try {
    const raw = localStorage.getItem(KEY)
    const list = raw ? (JSON.parse(raw) as unknown) : []
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string').slice(-MAX) : []
  } catch {
    return []
  }
}

export function markSeen(id: string) {
  try {
    const list = loadSeen().filter((x) => x !== id)
    list.push(id)
    localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX)))
  } catch {
    /* ignore */
  }
}

/**
 * Orders questions so unseen ones come first (in their shuffled order), then
 * the ones seen longest ago. When everything has been seen, the oldest repeat first.
 */
export function freshFirst<T extends { id: string }>(shuffled: T[], seen: string[]): T[] {
  const age = new Map(seen.map((id, i) => [id, i]))
  return shuffled
    .map((q, i) => ({ q, i, a: age.has(q.id) ? age.get(q.id)! : -1 }))
    .sort((x, y) => x.a - y.a || x.i - y.i)
    .map((x) => x.q)
}
