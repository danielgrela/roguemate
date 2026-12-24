import { Chess, type PieceSymbol } from 'chess.js'
import { hangingPieces, PIECE_VALUE } from './see.ts'
import type { Analysis, Score } from './uci.ts'

export type MoveClass =
  | 'brillante'
  | 'genial'
  | 'mejor'
  | 'excelente'
  | 'buena'
  | 'libro'
  | 'forzada'
  | 'imprecision'
  | 'error'
  | 'omision'
  | 'grave'

export interface ClassInfo {
  label: string
  symbol: string
  color: string
  /** Continúa la frase «Cf3 …» en el comentario del análisis. */
  phrase: string
}

export const CLASS_INFO: Record<MoveClass, ClassInfo> = {
  brillante: { label: 'Brillante', symbol: '!!', color: '#26c2a3', phrase: 'es una jugada brillante' },
  genial: { label: 'Genial', symbol: '!', color: '#749bbf', phrase: 'es genial: era la única buena' },
  mejor: { label: 'Mejor', symbol: '★', color: '#81b64c', phrase: 'es la mejor jugada' },
  excelente: { label: 'Excelente', symbol: '✓', color: '#81b64c', phrase: 'es excelente' },
  buena: { label: 'Buena', symbol: '✓', color: '#95b776', phrase: 'es una buena jugada' },
  libro: { label: 'Libro', symbol: '≡', color: '#d5a47d', phrase: 'es teoría de aperturas' },
  forzada: { label: 'Forzada', symbol: '→', color: '#96af8b', phrase: 'era la única legal' },
  imprecision: { label: 'Imprecisión', symbol: '?!', color: '#f7c631', phrase: 'es una imprecisión' },
  error: { label: 'Error', symbol: '?', color: '#ffa459', phrase: 'es un error' },
  omision: { label: 'Omisión', symbol: '×', color: '#ff7769', phrase: 'deja escapar el fallo del rival' },
  grave: { label: 'Error grave', symbol: '??', color: '#fa412d', phrase: 'es un error grave' },
}
export const CLASS_ORDER = Object.keys(CLASS_INFO) as MoveClass[]
export const BAD_CLASSES: MoveClass[] = ['error', 'omision', 'grave']

/** Probabilidad de ganar (0–100) según el ajuste de Lichess sobre partidas reales. */
export function winPercent({ cp, mate }: Score): number {
  if (mate !== undefined) return mate > 0 ? 100 : 0
  const c = Math.max(-1000, Math.min(1000, cp ?? 0))
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1)
}

export function moveAccuracy(loss: number): number {
  return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669))
}

/** La media armónica castiga los desastres puntuales que la aritmética diluye. */
export function gameAccuracy(losses: number[]): number | null {
  if (!losses.length) return null
  const acc = losses.map(moveAccuracy)
  const mean = acc.reduce((s, a) => s + a, 0) / acc.length
  const harmonic = acc.length / acc.reduce((s, a) => s + 1 / Math.max(a, 1), 0)
  return (mean + harmonic) / 2
}

export interface Verdict {
  cls: MoveClass
  /** Puntos de probabilidad de victoria que cuesta la jugada. */
  loss: number
  winBefore: number
  winAfter: number
}

export interface MoveContext {
  uci: string
  before: Analysis
  after: Analysis
  /** Pérdida de la jugada anterior del rival: si falló y no se aprovecha, es una omisión. */
  previousLoss?: number
  isBook?: boolean
}

/** Una pieza (no peón) queda en manos del rival por bastante más de lo que se ha capturado. */
export function isSacrifice(fen: string, uci: string): boolean {
  const chess = new Chess(fen)
  const color = chess.turn()
  const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] as PieceSymbol })
  if (move.promotion || chess.isGameOver()) return false
  const captured = move.captured ? PIECE_VALUE[move.captured] : 0
  return hangingPieces(chess.fen(), color).some(
    ({ square, loss }) => chess.get(square)!.type !== 'p' && loss - captured >= 2,
  )
}

export function classifyMove({ uci, before, after, previousLoss = 0, isBook }: MoveContext): Verdict {
  const best = before.lines[0]
  const winBefore = winPercent(best)
  // Si hay varios mates en una, todos valen lo mismo aunque el motor solo nombre uno.
  const isBest = best.pv[0] === uci || after.lines[0].mate === 0
  const winAfter = isBest ? winBefore : 100 - winPercent(after.lines[0])
  const loss = Math.max(0, winBefore - winAfter)
  const verdict = (cls: MoveClass): Verdict => ({ cls, loss, winBefore, winAfter })

  if (isBook) return verdict('libro')
  const chess = new Chess(before.fen)
  if (chess.moves().length === 1) return verdict('forzada')

  if (loss < 2) {
    const second = before.lines[1] ? winPercent(before.lines[1]) : winBefore
    // Sacrificar cuando ya se gana de todas formas no tiene mérito.
    if (winAfter >= 45 && second < 97 && isSacrifice(before.fen, uci)) return verdict('brillante')
    const recapture = chess.get(uci.slice(2, 4) as never) && previousLoss < 5
    if (isBest && winBefore - second >= 12 && winBefore > 30 && !recapture) return verdict('genial')
    return verdict(isBest ? 'mejor' : 'excelente')
  }
  if (loss < 5) return verdict('buena')
  if (loss < 10) return verdict('imprecision')
  if (previousLoss >= 10 && winAfter >= 35) return verdict('omision')
  return verdict(loss < 20 ? 'error' : 'grave')
}
