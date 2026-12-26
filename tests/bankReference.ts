import { RECENT_PROBLEMS } from '../src/lib/problemRating.ts'
import type { ProblemEntry } from '../src/lib/problems.ts'

// Las reglas de elección escritas de la forma más directa, con todo el banco en memoria. La app usa `ProblemBank`,
// que solo mira los trozos que necesita; los tests comprueban que siempre elige lo mismo que esto.

const SPREAD = [0, -120, 80, -40, 160, -80, 40]
const REACH = 150

export function pickReference(bank: readonly ProblemEntry[], rating: number, seen: readonly string[], turn = seen.length): { entry: ProblemEntry; repeated: boolean } | undefined {
  const done = new Set(seen)
  const target = rating + SPREAD[turn % SPREAD.length]
  const gap = (e: ProblemEntry) => Math.abs(e.rating - target)
  let best: ProblemEntry | undefined
  let nearest = Infinity
  for (const e of bank) {
    nearest = Math.min(nearest, gap(e))
    if (!done.has(e.id) && (!best || gap(e) < gap(best))) best = e
  }
  const limit = nearest + REACH
  if (best && gap(best) <= limit) return { entry: best, repeated: false }
  const byId = new Map(bank.map((e) => [e.id, e]))
  const again = seen.slice(0, -RECENT_PROBLEMS).find((id) => byId.has(id) && gap(byId.get(id)!) <= limit)
  if (again) return { entry: byId.get(again)!, repeated: true }
  if (best) return { entry: best, repeated: false }
  const oldest = seen.find((id) => byId.has(id))
  return oldest ? { entry: byId.get(oldest)!, repeated: true } : undefined
}

function hashDate(key: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

export function dailyReference(bank: readonly ProblemEntry[], date: string): ProblemEntry | undefined {
  if (!bank.length) return undefined
  const pool = bank.filter((e) => e.rating >= 900 && e.rating <= 1750)
  const list = pool.length ? pool : bank
  return list[hashDate(`DAILY-PUZZLE-${date}`) % list.length]
}
