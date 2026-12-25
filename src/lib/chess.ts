import { Chess, DEFAULT_POSITION, type Move, type PieceSymbol } from 'chess.js'
import type { Key } from '@lichess-org/chessground/types'
import { passTurn } from './see.ts'
import type { Score } from './uci.ts'

export const PASS_MOVE = '--'
export const FEN_MOVE_PREFIX = 'fen:'

export const isPassMove = (uci: string) => uci === PASS_MOVE
export const isFenMove = (uci: string) => uci.startsWith(FEN_MOVE_PREFIX)
export const isSpecialMove = (uci: string) => isPassMove(uci) || isFenMove(uci)

export const uciParts = (uci: string) => ({
  from: uci.slice(0, 2) as Key,
  to: uci.slice(2, 4) as Key,
  promotion: uci[4] as PieceSymbol | undefined,
})

/** Reproduce la partida completa: hace falta el historial para detectar repeticiones. */
export function replay(startFen: string, moves: string[]): Chess {
  const chess = new Chess(startFen)
  for (const uci of moves) {
    if (uci === PASS_MOVE) {
      const flipped = passTurn(chess.fen())
      if (flipped) chess.load(flipped)
    } else if (isFenMove(uci)) {
      chess.load(uci.slice(FEN_MOVE_PREFIX.length))
    } else {
      chess.move(uciParts(uci))
    }
  }
  return chess
}

export function legalDests(chess: Chess): Map<Key, Key[]> {
  const dests = new Map<Key, Key[]>()
  for (const m of chess.moves({ verbose: true })) {
    const list = dests.get(m.from)
    if (list) list.push(m.to)
    else dests.set(m.from, [m.to])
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

const PIECE_VALUES: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 }
const MATERIAL_PIECES: PieceSymbol[] = ['p', 'n', 'b', 'r', 'q']

function countPieces(fen: string) {
  const wCount: Record<string, number> = { p: 0, n: 0, b: 0, r: 0, q: 0 }
  const bCount: Record<string, number> = { p: 0, n: 0, b: 0, r: 0, q: 0 }
  const space = fen.indexOf(' ')
  const end = space === -1 ? fen.length : space
  for (let i = 0; i < end; i++) {
    const ch = fen[i]
    if (ch in bCount) bCount[ch]++
    else {
      const lower = ch.toLowerCase()
      if (lower !== ch && lower in wCount) wCount[lower]++
    }
  }
  return { wCount, bCount }
}

/** `startFen` evita dar por comidas las piezas que un final o un escenario no tenía desde el principio. */
export function materialDiff(fen: string, startFen = DEFAULT_POSITION): { taken: Record<'w' | 'b', PieceSymbol[]>; diff: number } {
  const { wCount, bCount } = countPieces(fen)
  const start = countPieces(startFen)
  const taken: Record<'w' | 'b', PieceSymbol[]> = { w: [], b: [] }
  let diff = 0
  for (const p of MATERIAL_PIECES) {
    const white = wCount[p]
    const black = bCount[p]
    diff += (white - black) * PIECE_VALUES[p]
    // `taken.w` son las piezas negras que han capturado las blancas.
    for (let i = black; i < start.bCount[p]; i++) taken.w.push(p)
    for (let i = white; i < start.wCount[p]; i++) taken.b.push(p)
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
  chess.setHeader('Event', 'ChessRun')
  chess.setHeader('White', game.white)
  chess.setHeader('Black', game.black)
  chess.setHeader('Date', new Date(game.date).toISOString().slice(0, 10).replaceAll('-', '.'))
  chess.setHeader('Result', game.result)
  if (!game.moves.some(isSpecialMove)) {
    for (const uci of game.moves) chess.move(uciParts(uci))
    return chess.pgn()
  }
  // Con saltos de turno o poderes de tablero construimos el PGN anotándolos como comentario.
  const headers = [
    '[Event "ChessRun"]',
    `[White "${game.white}"]`,
    `[Black "${game.black}"]`,
    `[Date "${new Date(game.date).toISOString().slice(0, 10).replaceAll('-', '.')}"]`,
    `[Result "${game.result}"]`,
    ...(game.startFen !== standardFen ? ['[SetUp "1"]', `[FEN "${game.startFen}"]`] : []),
  ]
  const tokens: string[] = []
  let moveNum = Number(game.startFen.split(' ')[5]) || 1
  for (const uci of game.moves) {
    const turn = chess.turn()
    if (uci === PASS_MOVE) {
      const flipped = passTurn(chess.fen())
      if (flipped) chess.load(flipped)
      tokens.push('{Salto de turno}')
      continue
    }
    if (isFenMove(uci)) {
      chess.load(uci.slice(FEN_MOVE_PREFIX.length))
      tokens.push('{Efecto Roguelike}')
      continue
    }
    const san = chess.move(uciParts(uci)).san
    tokens.push(turn === 'w' ? `${moveNum}. ${san}` : `${moveNum}... ${san}`)
    if (turn === 'b') moveNum++
  }
  tokens.push(game.result)
  return `${headers.join('\n')}\n\n${tokens.join(' ')}`
}

export type { Move }

/** Todas las posiciones de una línea en SAN; la primera es la inicial y no tiene jugada. */
export function lineStates(sans: string[]): { fen: string; uci?: string }[] {
  const chess = new Chess()
  return [{ fen: chess.fen() }, ...sans.map((san) => {
    const uci = chess.move(san).lan
    return { fen: chess.fen(), uci }
  })]
}
