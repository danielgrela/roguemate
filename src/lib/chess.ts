import { Chess, type Move, type PieceSymbol } from 'chess.js'
import type { Key } from '@lichess-org/chessground/types'
import type { Score } from './uci.ts'

export const uciParts = (uci: string) => ({
  from: uci.slice(0, 2) as Key,
  to: uci.slice(2, 4) as Key,
  promotion: uci[4] as PieceSymbol | undefined,
})

/** Reproduce la partida completa: hace falta el historial para detectar repeticiones. */
export function replay(startFen: string, moves: string[]): Chess {
  const chess = new Chess(startFen)
  for (const uci of moves) chess.move(uciParts(uci))
  return chess
}

export function legalDests(chess: Chess): Map<Key, Key[]> {
  const dests = new Map<Key, Key[]>()
  for (const m of chess.moves({ verbose: true })) {
    dests.set(m.from, [...(dests.get(m.from) ?? []), m.to])
  }
  return dests
}

const FIGURES: Record<string, string> = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞' }
/** Notación con figuras, para no depender de las iniciales inglesas. */
export const figurine = (san: string) => san.replace(/[KQRBN]/g, (p) => `${FIGURES[p]}\uFE0E`)

export function sanOf(fen: string, uci: string): string {
  try {
    return new Chess(fen).move(uciParts(uci)).san
  } catch {
    return uci
  }
}

export function sanLine(fen: string, pv: string[], max = 8): string[] {
  const chess = new Chess(fen)
  const out: string[] = []
  for (const uci of pv.slice(0, max)) {
    try {
      out.push(chess.move(uciParts(uci)).san)
    } catch {
      break
    }
  }
  return out
}

export function endReason(chess: Chess): string | null {
  if (chess.isCheckmate()) return 'jaque mate'
  if (chess.isStalemate()) return 'rey ahogado'
  if (chess.isInsufficientMaterial()) return 'material insuficiente'
  if (chess.isThreefoldRepetition()) return 'triple repetición'
  if (chess.isDrawByFiftyMoves()) return 'regla de las 50 jugadas'
  return null
}

/** Pasa una puntuación del bando que mueve al punto de vista de las blancas. */
export function toWhite(score: Score, fen: string): Score {
  if (fen.split(' ')[1] === 'w') return { cp: score.cp, mate: score.mate }
  return {
    cp: score.cp === undefined ? undefined : -score.cp,
    mate: score.mate === undefined ? undefined : -score.mate,
  }
}

export function formatScore({ cp, mate }: Score): string {
  if (mate !== undefined) return mate === 0 ? 'Mate' : `M${Math.abs(mate)}`
  const v = (cp ?? 0) / 100
  return `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}`
}

export function materialDiff(fen: string): { taken: Record<'w' | 'b', PieceSymbol[]>; diff: number } {
  const start: Record<string, number> = { p: 8, n: 2, b: 2, r: 2, q: 1 }
  const value: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 }
  const board = fen.split(' ')[0]
  const taken: Record<'w' | 'b', PieceSymbol[]> = { w: [], b: [] }
  let diff = 0
  for (const p of ['p', 'n', 'b', 'r', 'q'] as PieceSymbol[]) {
    const white = board.split(p.toUpperCase()).length - 1
    const black = board.split(p).length - 1
    diff += (white - black) * value[p]
    // `taken.w` son las piezas negras que han capturado las blancas.
    for (let i = black; i < start[p]; i++) taken.w.push(p)
    for (let i = white; i < start[p]; i++) taken.b.push(p)
  }
  return { taken, diff }
}

export function toPgn(game: {
  white: string
  black: string
  date: number
  result: string
  startFen: string
  moves: string[]
}, standardFen: string): string {
  const chess = new Chess(game.startFen)
  if (game.startFen !== standardFen) {
    chess.setHeader('SetUp', '1')
    chess.setHeader('FEN', game.startFen)
  }
  chess.setHeader('Event', 'RogueMate')
  chess.setHeader('White', game.white)
  chess.setHeader('Black', game.black)
  chess.setHeader('Date', new Date(game.date).toISOString().slice(0, 10).replaceAll('-', '.'))
  chess.setHeader('Result', game.result)
  for (const uci of game.moves) chess.move(uciParts(uci))
  return chess.pgn()
}

export type { Move }
