import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js'
import { materialDiff } from './chess.ts'

export type BoardPowerKind =
  | 'resurrect_any'
  | 'resurrect_minor'
  | 'resurrect_rook'
  | 'convert_pawn'
  | 'convert_minor'
  | 'convert_any'
  | 'promote_pawn'
  | 'banish_pawn'

export interface BoardPowerMeta {
  name: string
  short: string
  text: string
}

export const BOARD_POWER_INFO: Record<BoardPowerKind, BoardPowerMeta> = {
  resurrect_any: {
    name: 'Resurrección',
    short: 'Resucitar',
    text: 'Devuelve al tablero tu pieza capturada más valiosa.',
  },
  resurrect_minor: {
    name: 'Retorno menor',
    short: 'Resucitar',
    text: 'Devuelve un caballo o alfil que te hayan comido.',
  },
  resurrect_rook: {
    name: 'Fénix de torre',
    short: 'Torre',
    text: 'Devuelve una torre que te hayan comido a tu primera fila.',
  },
  convert_pawn: {
    name: 'Deserción',
    short: 'Convertir',
    text: 'Convierte un peón rival en un peón tuyo.',
  },
  convert_minor: {
    name: 'Traición táctica',
    short: 'Convertir',
    text: 'Convierte un caballo o alfil rival en tuyo.',
  },
  convert_any: {
    name: 'Golpe de Estado',
    short: 'Convertir',
    text: 'Convierte la pieza rival más fuerte (no rey) en tuya.',
  },
  promote_pawn: {
    name: 'Ascenso súbito',
    short: 'Ascender',
    text: 'Asciende tu peón más avanzado a torre.',
  },
  banish_pawn: {
    name: 'Exilio',
    short: 'Exiliar',
    text: 'Retira del tablero el peón rival más avanzado.',
  },
}

const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 }
const PIECE_NAMES: Record<PieceSymbol, string> = { p: 'peón', n: 'caballo', b: 'alfil', r: 'torre', q: 'dama', k: 'rey' }
const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const

/** Valida que una FEN modificada sea 100 % legal para Stockfish y chess.js (el rival no puede estar en jaque en tu turno). */
function isValidTransformedFen(fen: string, playerColor: Color): boolean {
  try {
    const check = new Chess(fen)
    const rivalColor: Color = playerColor === 'w' ? 'b' : 'w'
    // Comprobar que el rey rival no queda en jaque mientras sigue siendo turno del jugador.
    const board = check.board()
    let rivalKing: Square | null = null
    for (const row of board) {
      for (const cell of row) {
        if (cell && cell.type === 'k' && cell.color === rivalColor) rivalKing = cell.square
      }
    }
    if (!rivalKing) return false
    if (check.isAttacked(rivalKing, playerColor)) return false
    return true
  } catch {
    return false
  }
}

function emptyHomeSquares(chess: Chess, color: Color, allowFirstRank: boolean): Square[] {
  const ranks = color === 'w'
    ? (allowFirstRank ? ['1', '2', '3'] : ['2', '3'])
    : (allowFirstRank ? ['8', '7', '6'] : ['7', '6'])
  const out: Square[] = []
  for (const r of ranks) {
    for (const f of FILES) {
      const sq = `${f}${r}` as Square
      if (!chess.get(sq)) out.push(sq)
    }
  }
  return out
}

/**
 * Aplica un poder de tablero sobre la FEN actual (en turno del jugador).
 * Devuelve la nueva FEN legal y un mensaje descriptivo, o un error si no hay objetivo válido ahora mismo.
 */
export function applyBoardPower(
  fen: string,
  playerColor: Color,
  kind: BoardPowerKind,
): { fen: string; message: string } | { error: string } {
  const chess = new Chess(fen)
  const rivalColor: Color = playerColor === 'w' ? 'b' : 'w'

  if (kind === 'resurrect_any' || kind === 'resurrect_minor' || kind === 'resurrect_rook') {
    const { taken } = materialDiff(fen)
    // taken[rivalColor] son las piezas del jugador que el rival ha capturado.
    let lost = taken[rivalColor].slice().sort((a, b) => VALUE[b] - VALUE[a])
    if (kind === 'resurrect_minor') lost = lost.filter((p) => p === 'n' || p === 'b')
    if (kind === 'resurrect_rook') lost = lost.filter((p) => p === 'r')
    if (!lost.length) {
      return {
        error: kind === 'resurrect_rook'
          ? 'Aún no te han capturado ninguna torre.'
          : kind === 'resurrect_minor'
            ? 'Aún no te han capturado ningún caballo ni alfil.'
            : 'Aún no te han capturado ninguna pieza.',
      }
    }
    const piece = lost[0]
    const squares = emptyHomeSquares(chess, playerColor, piece !== 'p')
    for (const sq of squares) {
      const copy = new Chess(fen)
      copy.put({ type: piece, color: playerColor }, sq)
      const nextFen = copy.fen()
      if (isValidTransformedFen(nextFen, playerColor)) {
        return { fen: nextFen, message: `¡${PIECE_NAMES[piece][0].toUpperCase()}${PIECE_NAMES[piece].slice(1)} devuelto en ${sq}!` }
      }
    }
    return { error: 'No hay una casilla libre segura en tu campo para devolver la pieza.' }
  }

  if (kind === 'convert_pawn' || kind === 'convert_minor' || kind === 'convert_any') {
    const targets: { square: Square; type: PieceSymbol }[] = []
    for (const row of chess.board()) {
      for (const cell of row) {
        if (!cell || cell.color !== rivalColor || cell.type === 'k') continue
        if (kind === 'convert_pawn' && cell.type !== 'p') continue
        if (kind === 'convert_minor' && cell.type !== 'n' && cell.type !== 'b') continue
        // Un peón en fila 1 u 8 no es legal.
        const rank = cell.square[1]
        if (cell.type === 'p' && (rank === '1' || rank === '8')) continue
        targets.push({ square: cell.square, type: cell.type })
      }
    }
    targets.sort((a, b) => VALUE[b.type] - VALUE[a.type])
    for (const t of targets) {
      const copy = new Chess(fen)
      copy.put({ type: t.type, color: playerColor }, t.square)
      const nextFen = copy.fen()
      if (isValidTransformedFen(nextFen, playerColor)) {
        return { fen: nextFen, message: `¡${PIECE_NAMES[t.type][0].toUpperCase()}${PIECE_NAMES[t.type].slice(1)} rival convertido en ${t.square}!` }
      }
    }
    return { error: 'No hay ninguna pieza rival que se pueda convertir legalmente ahora.' }
  }

  if (kind === 'promote_pawn') {
    const pawns: Square[] = []
    for (const row of chess.board()) {
      for (const cell of row) {
        if (cell && cell.color === playerColor && cell.type === 'p') pawns.push(cell.square)
      }
    }
    pawns.sort((a, b) => (playerColor === 'w' ? Number(b[1]) - Number(a[1]) : Number(a[1]) - Number(b[1])))
    for (const sq of pawns) {
      const copy = new Chess(fen)
      copy.put({ type: 'r', color: playerColor }, sq)
      const nextFen = copy.fen()
      if (isValidTransformedFen(nextFen, playerColor)) {
        return { fen: nextFen, message: `¡Peón en ${sq} ascendido a torre!` }
      }
    }
    return { error: 'No hay ningún peón que pueda ascender legalmente ahora.' }
  }

  if (kind === 'banish_pawn') {
    const pawns: Square[] = []
    for (const row of chess.board()) {
      for (const cell of row) {
        if (cell && cell.color === rivalColor && cell.type === 'p') pawns.push(cell.square)
      }
    }
    pawns.sort((a, b) => (rivalColor === 'w' ? Number(b[1]) - Number(a[1]) : Number(a[1]) - Number(b[1])))
    for (const sq of pawns) {
      const copy = new Chess(fen)
      copy.remove(sq)
      const nextFen = copy.fen()
      if (isValidTransformedFen(nextFen, playerColor)) {
        return { fen: nextFen, message: `¡Peón rival de ${sq} exiliado del tablero!` }
      }
    }
    return { error: 'El rival no tiene peones que se puedan retirar ahora.' }
  }

  return { error: 'No se pudo aplicar el efecto ahora mismo.' }
}
