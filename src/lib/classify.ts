import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js'
import { exchangeGain, hangingPieces, PIECE_VALUE } from './see.ts'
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

/** Material que el rival puede ganar en una pieza (no peón) tras la jugada, descontando lo capturado. */
function materialOffered(fen: string, move: Move): number {
  const chess = new Chess(fen)
  const color = chess.turn()
  chess.move(move)
  const captured = move.captured ? PIECE_VALUE[move.captured] : 0
  const losses = hangingPieces(chess.fen(), color)
    .filter(({ square }) => chess.get(square)!.type !== 'p')
    .map(({ loss }) => loss)
  return Math.max(0, ...losses) - captured
}

/**
 * Entrega voluntaria de una pieza: queda en manos del rival por bastante más de lo capturado
 * y había otra jugada legal que no la perdía. Sin esa alternativa (un doble, una pieza atrapada,
 * un jaque del que hay que salir) la pérdida es forzosa y no tiene mérito.
 */
export function isSacrifice(fen: string, uci: string): boolean {
  const chess = new Chess(fen)
  const legal = chess.moves({ verbose: true })
  const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] as PieceSymbol })
  // El rey no se puede entregar: lo que quede colgado al moverlo es una consecuencia, no una oferta.
  if (move.piece === 'k' || move.promotion || chess.isGameOver()) return false
  const offered = materialOffered(fen, move)
  return offered >= 2 && legal.some((m) => m.lan !== move.lan && offered - materialOffered(fen, m) >= 2)
}

/** Jugadas que encuentra cualquiera aunque sean las únicas buenas: no merecen un «genial». */
function isObvious(fen: string, uci: string, previousLoss: number): boolean {
  const chess = new Chess(fen)
  const from = uci.slice(0, 2) as Square
  const to = uci.slice(2, 4) as Square
  if (chess.inCheck() && chess.get(from)?.type === 'k') return true
  // Recapturar, o llevarse material que estaba regalado.
  if (chess.get(to) && (previousLoss < 5 || exchangeGain(new Chess(fen), to) >= 2)) return true
  // Retirar una pieza atacada.
  return hangingPieces(fen, chess.turn()).some(({ square, loss }) => square === from && loss >= 2)
}

export function classifyMove({ uci, before, after, previousLoss = 0, isBook }: MoveContext): Verdict {
  const best = before.lines[0]
  const winBefore = winPercent(best)
  // Si hay varios mates en una, todos valen lo mismo aunque el motor solo nombre uno.
  const isBest = best.pv[0] === uci || after.lines[0].mate === 0
  const winAfter = isBest ? winBefore : 100 - winPercent(after.lines[0])
  const loss = Math.max(0, winBefore - winAfter)
  const verdict = (cls: MoveClass): Verdict => ({ cls, loss, winBefore, winAfter })

  // Va antes que el libro: con una sola jugada legal no hay nada que valorar.
  if (new Chess(before.fen).moves().length === 1) return verdict('forzada')
  if (isBook) return verdict('libro')
  if (after.lines[0].mate === 0) return verdict('mejor')

  if (loss < 2) {
    const second = before.lines[1] ? winPercent(before.lines[1]) : winBefore
    // Sacrificar cuando ya se gana de todas formas no tiene mérito.
    if (winAfter >= 45 && second < 85 && isSacrifice(before.fen, uci)) return verdict('brillante')
    // Si la segunda opción también gana con claridad, no era «la única buena».
    const onlyGood = isBest && winBefore - second >= 12 && winBefore > 30 && second < 80
    if (onlyGood && !isObvious(before.fen, uci, previousLoss)) return verdict('genial')
    return verdict(isBest ? 'mejor' : 'excelente')
  }
  if (loss < 5) return verdict('buena')
  if (loss < 10) return verdict('imprecision')
  if (previousLoss >= 10 && winAfter >= 35) return verdict('omision')
  return verdict(loss < 20 ? 'error' : 'grave')
}
