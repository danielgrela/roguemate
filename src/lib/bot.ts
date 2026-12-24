import type { Line, SearchOptions } from './uci.ts'

export const MIN_ELO = 250
export const MAX_ELO = 3190
/** Por debajo de este valor Stockfish no sabe limitarse y la debilidad la ponemos nosotros. */
export const STOCKFISH_MIN_ELO = 1320

export interface BotPlan {
  search: SearchOptions
  /** Probabilidad de jugar una legal cualquiera, como quien no ve la amenaza. */
  randomChance: number
  /** Cuántos centipeones de diferencia le cuesta distinguir. 0 = siempre la mejor. */
  temperature: number
}

/** Los valores salen de `npm run calibrate`, que enfrenta cada nivel con el anterior. */
const WEAK_LEVELS = [
  { elo: 250, depth: 1, temperature: 240, randomChance: 0.38 },
  { elo: 500, depth: 1, temperature: 170, randomChance: 0.23 },
  { elo: 750, depth: 2, temperature: 130, randomChance: 0.15 },
  { elo: 1000, depth: 2, temperature: 108, randomChance: 0.1 },
  { elo: 1320, depth: 3, temperature: 80, randomChance: 0.06 },
]

export function botPlan(elo: number): BotPlan {
  const e = Math.min(MAX_ELO, Math.max(MIN_ELO, Math.round(elo)))
  if (e >= STOCKFISH_MIN_ELO) {
    return {
      search: { uciElo: e, movetime: Math.round(150 + ((e - STOCKFISH_MIN_ELO) / 1870) * 850) },
      randomChance: 0,
      temperature: 0,
    }
  }
  const hi = WEAK_LEVELS.findIndex((l) => l.elo > e)
  const a = WEAK_LEVELS[hi - 1]
  const b = WEAK_LEVELS[hi]
  const t = (e - a.elo) / (b.elo - a.elo)
  const mix = (x: number, y: number) => x + (y - x) * t
  return {
    search: { depth: Math.round(mix(a.depth, b.depth)), multipv: 12 },
    temperature: mix(a.temperature, b.temperature),
    randomChance: mix(a.randomChance, b.randomChance),
  }
}

const toCp = (l: Line) => (l.mate !== undefined ? (l.mate > 0 ? 3000 : -3000) : (l.cp ?? 0))

export function pickMove(lines: Line[], legal: string[], plan: BotPlan, rng: () => number = Math.random): string {
  if (rng() < plan.randomChance) return legal[Math.floor(rng() * legal.length)]
  if (!plan.temperature) return lines[0].pv[0]
  const best = toCp(lines[0])
  const weights = lines.map((l) => Math.exp((toCp(l) - best) / plan.temperature))
  let r = rng() * weights.reduce((s, w) => s + w, 0)
  for (let i = 0; i < lines.length; i++) {
    r -= weights[i]
    if (r <= 0) return lines[i].pv[0]
  }
  return lines[0].pv[0]
}
