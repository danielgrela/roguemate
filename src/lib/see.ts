import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js'

export const PIECE_VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 }

/**
 * Material que gana el bando que mueve capturando en `square` si ambos recapturan
 * siempre con la pieza más barata. Al usar jugadas legales respeta las clavadas.
 */
export function exchangeGain(chess: Chess, square: Square): number {
  const target = chess.get(square)
  if (!target || target.color === chess.turn()) return 0
  const captures = chess
    .moves({ verbose: true })
    .filter((m) => m.to === square && m.captured)
    .sort((a, b) => PIECE_VALUE[a.piece] - PIECE_VALUE[b.piece])
  if (!captures.length) return 0
  chess.move(captures[0])
  const gain = PIECE_VALUE[target.type] - exchangeGain(chess, square)
  chess.undo()
  return Math.max(0, gain)
}

/** La misma posición con el turno cambiado, o null si no es legal pasar (hay jaque). */
export function passTurn(fen: string): string | null {
  if (new Chess(fen).inCheck()) return null
  const parts = fen.split(' ')
  parts[1] = parts[1] === 'w' ? 'b' : 'w'
  parts[3] = '-'
  const flipped = parts.join(' ')
  try {
    new Chess(flipped)
    return flipped
  } catch {
    return null
  }
}

/** Piezas de `color` que el contrario ganaría si le tocara mover. */
export function hangingPieces(fen: string, color: Color): { square: Square; loss: number }[] {
  const toMove = fen.split(' ')[1]
  const attackerFen = toMove === color ? passTurn(fen) : fen
  if (!attackerFen) return []
  const chess = new Chess(attackerFen)
  return chess
    .board()
    .flat()
    .filter((p) => p && p.color === color && p.type !== 'k')
    .map((p) => ({ square: p!.square, loss: exchangeGain(chess, p!.square) }))
    .filter((p) => p.loss > 0)
}
