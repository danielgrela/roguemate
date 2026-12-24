import type { MoveClass } from './classify.ts'

export type Outcome = 'win' | 'loss' | 'draw'

export const MOVE_POINTS: Partial<Record<MoveClass, number>> = {
  brillante: 25,
  genial: 10,
  mejor: 3,
  excelente: 2,
  buena: 1,
  libro: 1,
}
const RESULT_POINTS: Record<Outcome, number> = { win: 100, draw: 40, loss: 0 }

/** Con la partida ya decidida solo puntúa lo excepcional; si no, alargarla sería rentable. */
export function movePoints(cls: MoveClass, winBefore: number, assisted: boolean): number {
  if (assisted) return 0
  const special = cls === 'brillante' || cls === 'genial'
  if (!special && (winBefore > 92 || winBefore < 8)) return 0
  return MOVE_POINTS[cls] ?? 0
}

/** Premia el nivel del rival y, además, atreverse con alguien por encima del propio. */
export function eloMultiplier(rivalElo: number, playerElo: number): number {
  const level = Math.pow(rivalElo / 1000, 1.2)
  const daring = Math.min(1.75, Math.max(0.25, 1 + (rivalElo - playerElo) / 800))
  return level * daring
}

export interface Reward {
  moves: number
  result: number
  factors: { label: string; value: number }[]
  total: number
}

export function computeReward(input: {
  movePoints: number
  playerMoves: number
  outcome: Outcome
  rivalElo: number
  playerElo: number
  extra: { label: string; value: number }[]
}): Reward {
  // Rendirse nada más empezar no puede ser una forma de cobrar la apertura.
  const moves = input.outcome === 'loss' && input.playerMoves < 10 ? 0 : input.movePoints
  const result = RESULT_POINTS[input.outcome]
  const factors = [
    { label: `Rival de ${input.rivalElo}`, value: eloMultiplier(input.rivalElo, input.playerElo) },
    ...(input.outcome === 'loss' ? [{ label: 'Derrota', value: 0.5 }] : []),
    ...input.extra.filter((f) => f.value !== 1),
  ]
  const total = Math.round(factors.reduce((t, f) => t * f.value, moves + result))
  return { moves, result, factors, total }
}

export function newRating(player: number, rival: number, outcome: Outcome, gamesPlayed: number): number {
  const expected = 1 / (1 + Math.pow(10, (rival - player) / 400))
  const score = outcome === 'win' ? 1 : outcome === 'draw' ? 0.5 : 0
  const k = gamesPlayed < 20 ? 40 : 20
  return Math.max(100, Math.round(player + k * (score - expected)))
}
