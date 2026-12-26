import { Chess } from 'chess.js'
import type { Line, SearchOptions } from './uci.ts'

export type PersonalityId = 'aggressive' | 'solid' | 'tactical'

export const PERSONALITIES: Record<PersonalityId, { name: string; text: string }> = {
  aggressive: { name: 'Agresivo', text: 'Busca gambitos y ataque rápido.' },
  solid: { name: 'Sólido', text: 'Estructuras cerradas y defensa firme.' },
  tactical: { name: 'Táctico', text: 'Prefiere líneas agudas y capturas.' },
}

export const PERSONALITY_LIST: PersonalityId[] = ['aggressive', 'solid', 'tactical']

// Respuestas de apertura por personalidad (FEN sin contadores -> jugadas UCI preferidas)
const PERSONALITY_BOOK: Record<PersonalityId, Record<string, string[]>> = {
  aggressive: {
    'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -': ['e2e4', 'f2f4'],
    'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -': ['c7c5', 'e7e5'],
    'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -': ['f2f4', 'd2d4'],
    'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq -': ['f7f5', 'c7c5'],
    'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq -': ['f7f5', 'b8c6'],
  },
  solid: {
    'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -': ['d2d4', 'c2c4'],
    'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -': ['c7c6', 'e7e6'],
    'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq -': ['d7d5', 'g8f6'],
    'rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq -': ['c1f4', 'g1f3'],
    'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -': ['g1f3', 'b1c3'],
  },
  tactical: {
    'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -': ['e2e4', 'd2d4'],
    'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -': ['c7c5', 'd7d5'],
    'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq -': ['g8f6', 'c7c5'],
    'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -': ['g1f3', 'd2d4'],
    'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq -': ['b8c6', 'g8f6'],
  },
}

/** Devuelve una jugada de apertura acorde a la personalidad del rival si encaja con la posición. */
export function personalityBookMove(fen: string, personality?: PersonalityId, rng: () => number = Math.random): string | null {
  if (!personality) return null
  const key = fen.split(' ').slice(0, 4).join(' ')
  const opts = PERSONALITY_BOOK[personality][key]
  if (!opts?.length) return null
  const chess = new Chess(fen)
  const legal = new Set(chess.moves({ verbose: true }).map((m) => m.lan))
  const valid = opts.filter((m) => legal.has(m))
  if (!valid.length) return null
  return valid[Math.floor(rng() * valid.length)]
}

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

/** Fallo de verdad: pierde al menos peón y medio respecto a la mejor o, si ninguna es tan mala, la peor que haya visto. */
export function pickBlunder(lines: Line[], rng: () => number = Math.random): string {
  const best = toCp(lines[0])
  const bad = lines.filter((l) => best - toCp(l) >= 150).slice(0, 4)
  return (bad[Math.floor(rng() * bad.length)] ?? lines[lines.length - 1]).pv[0]
}
