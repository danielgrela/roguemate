import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'

export const PIECE_VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 }

function cheapestCapture(chess: Chess, square: Square): Move | null {
  const turn = chess.turn()
  // Solo inspeccionamos las casillas que atacan `square` en lugar de generar todas las jugadas legales.
  const attackers = chess.attackers(square, turn)
  if (!attackers.length) return null
  let best: Move | null = null
  let bestVal = Infinity
  for (const sq of attackers) {
    const piece = chess.get(sq)
    if (!piece || PIECE_VALUE[piece.type] >= bestVal) continue
    const moves = chess.moves({ square: sq, verbose: true })
    for (const m of moves) {
      if (m.to === square && m.captured) {
        best = m
        bestVal = PIECE_VALUE[m.piece]
        break
      }
    }
  }
  return best
}

/**
 * Material que gana el bando que mueve capturando en `square` si ambos recapturan
 * siempre con la pieza más barata. Al usar jugadas legales respeta las clavadas.
 */
export function exchangeGain(chess: Chess, square: Square, firstCapture?: Move): number {
  const target = chess.get(square)
  if (!target || target.color === chess.turn()) return 0
  const capture = firstCapture ?? cheapestCapture(chess, square)
  if (!capture) return 0
  chess.move(capture)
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
  // Generamos las capturas legales una sola vez: las piezas no atacadas se descartan en O(1).
  const cheapestBySquare = new Map<Square, Move>()
  for (const m of chess.moves({ verbose: true })) {
    if (!m.captured) continue
    const prev = cheapestBySquare.get(m.to)
    if (!prev || PIECE_VALUE[m.piece] < PIECE_VALUE[prev.piece]) {
      cheapestBySquare.set(m.to, m)
    }
  }
  if (!cheapestBySquare.size) return []
  const result: { square: Square; loss: number }[] = []
  for (const [square, firstCapture] of cheapestBySquare) {
    const piece = chess.get(square)
    if (!piece || piece.color !== color || piece.type === 'k') continue
    const loss = exchangeGain(chess, square, firstCapture)
    if (loss > 0) result.push({ square, loss })
  }
  return result
}
