import { MAX_ELO, MIN_ELO } from './bot.ts'
import { gameAccuracy, type MoveClass } from './classify.ts'
import type { Outcome } from './points.ts'

export type RecommendMode = 'run' | 'roguelike' | 'free'

export const CALIBRATION_MIN_MOVES = 10
export const CALIBRATION_MAX_ELO = 2400
export const CALIBRATION_MAX_GAIN = 250

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
const roundTo = (n: number, step: number) => Math.round(n / step) * step

export function modeMaxElo(mode: RecommendMode): number {
  return mode === 'free' ? MAX_ELO : 2500
}

/** ELO inicial recomendado para cada modo en función del ELO actual del jugador. */
export function recommendedElo(mode: RecommendMode, playerElo: number): number {
  const offset = mode === 'run' ? -150 : mode === 'roguelike' ? -100 : 0
  return clamp(roundTo(playerElo + offset, 50), MIN_ELO, modeMaxElo(mode))
}

export interface EloPreset {
  id: 'chill' | 'recommended' | 'challenge'
  label: string
  elo: number
}

/** Atajos rápidos relativos al ELO recomendado del modo. */
export function eloPresets(mode: RecommendMode, playerElo: number): EloPreset[] {
  const rec = recommendedElo(mode, playerElo)
  const max = modeMaxElo(mode)
  const chill = clamp(rec - 150, MIN_ELO, max)
  const challenge = clamp(rec + 150, MIN_ELO, max)
  return [
    { id: 'chill', label: 'Tranquilo', elo: chill },
    { id: 'recommended', label: 'Recomendado', elo: rec },
    { id: 'challenge', label: 'Reto', elo: challenge },
  ]
}

const MOVE_CLASS_DELTA: Record<MoveClass, number> = {
  brillante: 24,
  genial: 16,
  mejor: 8,
  excelente: 5,
  buena: 1,
  libro: 0,
  forzada: 0,
  imprecision: -14,
  error: -30,
  omision: -30,
  grave: -50,
}

/** Ajuste dinámico del ELO estimado tras una jugada clasificada del jugador en calibración. */
export function calibrationMoveDelta(cls: MoveClass, playerMoveNumber: number): number {
  const base = MOVE_CLASS_DELTA[cls]
  if (base === 0) return 0
  const decay = Math.max(0.45, 1.05 - Math.max(1, playerMoveNumber) * 0.025)
  return clamp(Math.round(base * decay), -55, 30)
}

/** Aplica un cambio de ELO durante la calibración respetando los límites y múltiplo de 10. */
export function nextCalibrationElo(currentElo: number, cls: MoveClass, playerMoveNumber: number): number {
  const delta = calibrationMoveDelta(cls, playerMoveNumber)
  return clamp(roundTo(currentElo + delta, 10), MIN_ELO, CALIBRATION_MAX_ELO)
}

export interface CalibrationSummaryInput {
  initialElo: number
  liveElo: number
  losses: number[]
  outcome: Outcome | 'finished'
  playerMoves: number
  /** Probabilidad de victoria del jugador (0–100) al finalizar manualmente. */
  playerWinPercent?: number
}

/** Calcula el ELO inicial definitivo al terminar la partida de calibración. */
export function finalizeCalibrationElo(input: CalibrationSummaryInput): number {
  const { initialElo, liveElo, losses, outcome, playerMoves, playerWinPercent = 50 } = input
  if (playerMoves < 3) return clamp(roundTo(initialElo, 10), MIN_ELO, CALIBRATION_MAX_ELO)

  const acc = gameAccuracy(losses)
  const rawAccElo = acc !== null
    ? clamp(250 + Math.pow(acc / 100, 2.2) * 1650, MIN_ELO, CALIBRATION_MAX_ELO)
    : liveElo
  // Contra rivales débiles es fácil lograr alta precisión: limitamos cuánto puede empujar hacia arriba.
  const accElo = Math.min(rawAccElo, liveElo + 150)

  let target = acc !== null ? liveElo * 0.75 + accElo * 0.25 : liveElo

  if (outcome === 'win') {
    target += 40
  } else if (outcome === 'loss') {
    const scale = Math.min(1, playerMoves / 6)
    target -= 70 * scale
  } else if (outcome === 'finished') {
    target += ((playerWinPercent - 50) / 50) * 35
  }

  const confidence = Math.min(1, playerMoves / CALIBRATION_MIN_MOVES)
  const blended = initialElo + (target - initialElo) * confidence
  const maxAllowed = Math.min(CALIBRATION_MAX_ELO, initialElo + CALIBRATION_MAX_GAIN)
  return clamp(roundTo(blended, 10), MIN_ELO, maxAllowed)
}
