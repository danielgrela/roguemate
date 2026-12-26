import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js'
import { materialDiff } from './chess.ts'
import type { SpriteName } from './itemSprites.ts'
import { START_FEN } from './rogue.ts'

export const BOARD_POWER_KINDS = [
  'freeze_short', 'freeze', 'freeze_long', 'shield', 'repel', 'shove', 'shuffle', 'demote',
  'banish_pawn', 'banish_minor', 'banish_any', 'convert_pawn', 'convert_minor', 'convert_any',
  'recall', 'leap', 'morph', 'swap_king', 'pawn_to_knight', 'promote_pawn', 'upgrade_minor',
  'drop_pawn', 'drop_knight', 'clone', 'bomb', 'resurrect_minor', 'resurrect_rook', 'resurrect_any',
] as const
export type BoardPowerKind = (typeof BOARD_POWER_KINDS)[number]

export interface BoardPowerMeta {
  name: string
  short: string
  text: string
  /** Continúa la frase «Puedes …» en el texto de los objetos. */
  use: string
  sprite: SpriteName
}

export const BOARD_POWER_INFO: Record<BoardPowerKind, BoardPowerMeta> = {
  freeze_short: { name: 'Escalofrío', short: 'Paralizar 1', sprite: 'icecube', text: 'Paraliza una pieza rival 1 turno.', use: 'paralizar una pieza rival 1 turno' },
  freeze: { name: 'Parálisis', short: 'Paralizar 2', sprite: 'snowflake', text: 'Paraliza una pieza rival 2 turnos.', use: 'paralizar una pieza rival 2 turnos' },
  freeze_long: { name: 'Coma', short: 'Paralizar 4', sprite: 'ice-eternal', text: 'Paraliza una pieza rival 4 turnos.', use: 'paralizar una pieza rival 4 turnos' },
  shield: { name: 'Escudo', short: 'Proteger', sprite: 'shield', text: 'Nadie puede capturar la pieza tuya que elijas durante 3 turnos.', use: 'proteger una pieza tuya 3 turnos' },
  repel: { name: 'Empujón', short: 'Repeler', sprite: 'boxingglove', text: 'Devuelve a su campo la pieza rival que elijas.', use: 'devolver una pieza rival a su campo' },
  shove: { name: 'Marcha atrás', short: 'Retroceder', sprite: 'handbrake', text: 'Devuelve un peón rival a su casilla de salida.', use: 'devolver un peón rival a su salida' },
  shuffle: { name: 'Torbellino', short: 'Mezclar', sprite: 'tornado', text: 'Mezcla de sitio las piezas rivales, salvo rey y peones.', use: 'mezclar las piezas rivales' },
  demote: { name: 'Degradación', short: 'Degradar', sprite: 'papercrown', text: 'Baja de rango una pieza rival: dama a torre, torre a alfil, alfil o caballo a peón.', use: 'bajar de rango una pieza rival' },
  banish_pawn: { name: 'Exilio', short: 'Exiliar', sprite: 'toll-barrier', text: 'Retira del tablero el peón rival que elijas.', use: 'eliminar un peón rival' },
  banish_minor: { name: 'Destierro', short: 'Desterrar', sprite: 'dagger-poison', text: 'Retira del tablero un caballo o alfil rival.', use: 'eliminar un caballo o alfil rival' },
  banish_any: { name: 'Agujero negro', short: 'Tragar', sprite: 'blackhole', text: 'Retira del tablero cualquier pieza rival, salvo el rey.', use: 'eliminar cualquier pieza rival' },
  convert_pawn: { name: 'Deserción', short: 'Convertir', sprite: 'magnet', text: 'Convierte en tuyo el peón rival que elijas.', use: 'quedarte un peón rival' },
  convert_minor: { name: 'Traición táctica', short: 'Convertir', sprite: 'voodoodoll', text: 'Convierte en tuyo el caballo o alfil rival que elijas.', use: 'quedarte un caballo o alfil rival' },
  convert_any: { name: 'Golpe de Estado', short: 'Convertir', sprite: 'coup', text: 'Convierte en tuya la pieza rival que elijas, salvo el rey.', use: 'quedarte cualquier pieza rival' },
  recall: { name: 'Retirada', short: 'Retirar', sprite: 'boomerang', text: 'Devuelve a tu primera fila una pieza tuya.', use: 'retirar una pieza tuya a tu primera fila' },
  leap: { name: 'Salto de peón', short: 'Saltar', sprite: 'spring', text: 'Avanza dos casillas un peón tuyo.', use: 'avanzar dos casillas un peón' },
  morph: { name: 'Metamorfosis', short: 'Cambiar', sprite: 'mirror', text: 'Convierte un caballo tuyo en alfil, o al revés.', use: 'cambiar un caballo por alfil o al revés' },
  swap_king: { name: 'Cambiazo', short: 'Cambiar rey', sprite: 'key', text: 'Intercambia tu rey con una pieza tuya.', use: 'intercambiar tu rey con otra pieza tuya' },
  pawn_to_knight: { name: 'Caballería', short: 'A caballo', sprite: 'horseshoe', text: 'Convierte en caballo el peón que elijas.', use: 'convertir un peón en caballo' },
  promote_pawn: { name: 'Ascenso súbito', short: 'Ascender', sprite: 'elevator', text: 'Asciende a torre el peón que elijas.', use: 'convertir un peón en torre' },
  upgrade_minor: { name: 'Muralla', short: 'A torre', sprite: 'brick', text: 'Convierte en torre un caballo o alfil tuyo.', use: 'convertir un caballo o alfil en torre' },
  drop_pawn: { name: 'Refuerzo', short: 'Poner peón', sprite: 'ace-sleeve', text: 'Pone un peón nuevo en tu campo.', use: 'poner un peón nuevo' },
  drop_knight: { name: 'Caballo de Troya', short: 'Poner caballo', sprite: 'horseshoe-rusty', text: 'Pone un caballo nuevo en tu campo.', use: 'poner un caballo nuevo' },
  clone: { name: 'Copia exacta', short: 'Clonar', sprite: 'inkbottle-exact', text: 'Duplica un peón, caballo o alfil tuyo en una casilla contigua.', use: 'duplicar un peón, caballo o alfil' },
  bomb: { name: 'Peón bomba', short: 'Explotar', sprite: 'bomb', text: 'Un peón tuyo explota y se lleva todo lo que toca, salvo los reyes.', use: 'explotar un peón con todo lo que toca' },
  resurrect_minor: { name: 'Retorno menor', short: 'Resucitar', sprite: 'defibrillator', text: 'Devuelve un caballo o alfil que te hayan comido.', use: 'resucitar un caballo o alfil' },
  resurrect_rook: { name: 'Fénix de torre', short: 'Resucitar', sprite: 'feather-rook', text: 'Devuelve una torre que te hayan comido.', use: 'resucitar una torre' },
  resurrect_any: { name: 'Resurrección', short: 'Resucitar', sprite: 'phoenixfeather', text: 'Devuelve al tablero tu pieza capturada más valiosa.', use: 'resucitar tu mejor pieza perdida' },
}

export const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 }
const PIECE_NAMES: Record<PieceSymbol, string> = { p: 'peón', n: 'caballo', b: 'alfil', r: 'torre', q: 'dama', k: 'rey' }
const FILES = 'abcdefgh'

export const other = (c: Color): Color => (c === 'w' ? 'b' : 'w')
const at = (file: number, rank: number): Square | null =>
  file >= 0 && file < 8 && rank >= 1 && rank <= 8 ? (`${FILES[file]}${rank}` as Square) : null
/** Fila contada desde el lado de `color`: su primera fila es siempre la 1. */
const rankFor = (sq: Square, color: Color) => (color === 'w' ? Number(sq[1]) : 9 - Number(sq[1]))

export interface Placed {
  square: Square
  type: PieceSymbol
  color: Color
}
export const piecesOf = (chess: Chess, color: Color): Placed[] =>
  chess.board().flat().filter((c): c is Placed => !!c && c.color === color)

/** Casillas vacías del campo de `color`, desde su primera fila. */
export function emptyRows(chess: Chess, color: Color, rows: readonly number[]): Square[] {
  return rows.flatMap((row) =>
    Array.from({ length: 8 }, (_, f) => at(f, color === 'w' ? row : 9 - row)!).filter((sq) => !chess.get(sq)),
  )
}

const BASE_ARMY: Record<PieceSymbol, number> = { p: 0, n: 2, b: 2, r: 2, q: 1, k: 1 }

/**
 * Stockfish se cierra ante un bando imposible en una partida real: cada pieza por encima
 * de las iniciales tiene que haber salido de un peón, así que peones y extras no pasan de ocho.
 */
function isPossibleArmy(list: readonly Placed[]): boolean {
  const extras = Object.entries(BASE_ARMY).map(([type, base]) => Math.max(0, list.filter((p) => p.type === type).length - base))
  return extras.reduce((sum, n) => sum + n, 0) <= 8
}

/** Una posición sirve si la acepta el motor, quien no mueve no está en jaque y la partida sigue. */
export function isPlayable(fen: string): boolean {
  try {
    const chess = new Chess(fen)
    const waiting = other(chess.turn())
    const king = piecesOf(chess, waiting).find((p) => p.type === 'k')
    if (!king || chess.isAttacked(king.square, chess.turn())) return false
    return isPossibleArmy(piecesOf(chess, 'w')) && isPossibleArmy(piecesOf(chess, 'b')) && chess.moves().length > 0 && !chess.isInsufficientMaterial()
  } catch {
    return false
  }
}

export type StatusKind = 'frozen' | 'shielded'
/** Estado de una pieza; `turns` cuenta las jugadas que le quedan por hacer al rival. */
export interface PieceStatus {
  square: Square
  kind: StatusKind
  turns: number
}

interface Power {
  prompt: string
  none: string
  targets(chess: Chess, me: Color, startFen: string): Square[]
  /** Modifica `chess` y devuelve el mensaje, o null si no se puede en esa casilla. */
  act(chess: Chess, sq: Square, me: Color, startFen: string, rng: () => number): string | null
  status?: { kind: StatusKind; turns: number }
}

const byValue = (list: Placed[]) => list.sort((a, b) => VALUE[b.type] - VALUE[a.type]).map((p) => p.square)
const mine = (types: string) => (chess: Chess, me: Color) => byValue(piecesOf(chess, me).filter((p) => types.includes(p.type)))
const theirs = (types: string) => (chess: Chess, me: Color) => byValue(piecesOf(chess, other(me)).filter((p) => types.includes(p.type)))
/** Peones de `color` ordenados del más avanzado al menos. */
const pawns = (chess: Chess, color: Color) =>
  piecesOf(chess, color).filter((p) => p.type === 'p').map((p) => p.square).sort((a, b) => rankFor(b, color) - rankFor(a, color))

const capital = (s: string) => s[0].toUpperCase() + s.slice(1)
const fem = (type: PieceSymbol) => type === 'r' || type === 'q'

const freeze = (turns: number): Power => ({
  prompt: 'Toca la pieza rival que quieres paralizar',
  none: 'No queda ninguna pieza rival que paralizar.',
  targets: theirs('qrbnp'),
  act: (_, sq) => `Pieza de ${sq} paralizada ${turns} ${turns === 1 ? 'turno' : 'turnos'}.`,
  status: { kind: 'frozen', turns },
})

const banish = (types: string, what: string): Power => ({
  prompt: `Toca ${what} rival que quieres retirar`,
  none: 'El rival no tiene piezas que se puedan retirar ahora.',
  targets: types === 'p' ? (chess, me) => pawns(chess, other(me)) : theirs(types),
  act: (chess, sq) => {
    const { type } = chess.remove(sq)!
    return `¡${capital(PIECE_NAMES[type])} rival de ${sq} fuera del tablero!`
  },
})

const convert = (types: string): Power => ({
  prompt: 'Toca la pieza rival que quieres convertir',
  none: 'No hay ninguna pieza que se pueda convertir ahora: hace falta que te falte algún peón.',
  targets: theirs(types),
  act: (chess, sq, me) => {
    const { type } = chess.get(sq)!
    chess.put({ type, color: me }, sq)
    return `¡${capital(PIECE_NAMES[type])} rival ${fem(type) ? 'convertida' : 'convertido'} en ${sq}!`
  },
})

const become = (types: string, into: (t: PieceSymbol) => PieceSymbol, prompt: string, none: string): Power => ({
  prompt,
  none,
  targets: types === 'p' ? (chess, me) => pawns(chess, me) : mine(types),
  act: (chess, sq, me) => {
    const from = chess.get(sq)!.type
    const type = into(from)
    chess.put({ type, color: me }, sq)
    return `¡${capital(PIECE_NAMES[from])} de ${sq} ${fem(from) ? 'convertida' : 'convertido'} en ${PIECE_NAMES[type]}!`
  },
})

const drop = (type: PieceSymbol, rows: number[]): Power => ({
  prompt: `Elige dónde poner tu ${PIECE_NAMES[type]}`,
  none: 'No hay sitio seguro, o aún tienes todos tus peones: hace falta que falte alguno.',
  targets: (chess, me) => emptyRows(chess, me, rows),
  act: (chess, sq, me) => {
    chess.put({ type, color: me }, sq)
    return `¡${capital(PIECE_NAMES[type])} nuevo en ${sq}!`
  },
})

const lostPiece = (chess: Chess, me: Color, startFen: string, types: string) =>
  materialDiff(chess.fen(), startFen).taken[other(me)].filter((p) => types.includes(p)).sort((a, b) => VALUE[b] - VALUE[a])[0]

const resurrect = (types: string, none: string): Power => ({
  prompt: 'Elige dónde devolver tu pieza',
  none,
  targets: (chess, me, startFen) => {
    const type = lostPiece(chess, me, startFen, types)
    return type ? emptyRows(chess, me, type === 'p' ? [2, 3] : [1, 2, 3]) : []
  },
  act: (chess, sq, me, startFen) => {
    const type = lostPiece(chess, me, startFen, types)
    if (!type) return null
    chess.put({ type, color: me }, sq)
    return `¡${capital(PIECE_NAMES[type])} de vuelta en ${sq}!`
  },
})

/** Lleva la pieza de `sq` a la primera casilla libre de su propio campo donde la posición siga siendo legal. */
function sendHome(chess: Chess, sq: Square): string | null {
  const piece = chess.get(sq)!
  const row = rankFor(sq, piece.color)
  const start = piece.type === 'p' ? [2] : [1, 2]
  const spots = emptyRows(chess, piece.color, start.filter((r) => r < row))
  for (const to of spots) {
    const probe = new Chess(chess.fen())
    probe.remove(sq)
    probe.put(piece, to)
    if (!isPlayable(probe.fen())) continue
    chess.load(probe.fen())
    return `¡${capital(PIECE_NAMES[piece.type])} de ${sq} a ${to}!`
  }
  return null
}

export function shufflePieces(chess: Chess, color: Color, rng: () => number): boolean {
  const list = piecesOf(chess, color).filter((p) => p.type !== 'p' && p.type !== 'k')
  if (new Set(list.map((p) => p.type)).size < 2) return false
  // Algunas mezclas dejan un jaque imposible o repiten la posición: se prueba con otra.
  for (let attempt = 0; attempt < 20; attempt++) {
    const types = list.map((p) => p.type)
    for (let i = types.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1))
      ;[types[i], types[j]] = [types[j], types[i]]
    }
    if (types.every((t, i) => t === list[i].type)) continue
    const probe = new Chess(chess.fen())
    list.forEach((p, i) => probe.put({ type: types[i], color }, p.square))
    if (!isPlayable(probe.fen())) continue
    chess.load(probe.fen())
    return true
  }
  return false
}

function neighbours(sq: Square): Square[] {
  const f = FILES.indexOf(sq[0])
  const r = Number(sq[1])
  return [-1, 0, 1].flatMap((df) => [-1, 0, 1].map((dr) => (df || dr ? at(f + df, r + dr) : null))).filter((x): x is Square => !!x)
}

const POWERS: Record<BoardPowerKind, Power> = {
  freeze_short: freeze(1),
  freeze: freeze(2),
  freeze_long: freeze(4),
  shield: {
    prompt: 'Toca la pieza tuya que quieres proteger',
    none: 'No te queda ninguna pieza que proteger.',
    targets: mine('qrbnp'),
    act: (_, sq) => `Pieza de ${sq} protegida 3 turnos.`,
    status: { kind: 'shielded', turns: 3 },
  },
  repel: {
    prompt: 'Toca la pieza rival que quieres devolver a su campo',
    none: 'No hay ninguna pieza rival que se pueda repeler ahora.',
    targets: theirs('qrbn'),
    act: (chess, sq) => sendHome(chess, sq),
  },
  shove: {
    prompt: 'Toca el peón rival que quieres hacer retroceder',
    none: 'Ningún peón rival puede volver a su casilla de salida.',
    targets: (chess, me) => pawns(chess, other(me)),
    act: (chess, sq, me) => {
      const home = `${sq[0]}${me === 'w' ? 7 : 2}` as Square
      if (chess.get(home)) return null
      chess.remove(sq)
      chess.put({ type: 'p', color: other(me) }, home)
      return `¡Peón de ${sq} de vuelta en ${home}!`
    },
  },
  shuffle: {
    prompt: 'Toca el rey rival para mezclar sus piezas',
    none: 'No hay piezas rivales que mezclar ahora.',
    targets: theirs('k'),
    act: (chess, _, me, __, rng) => (shufflePieces(chess, other(me), rng) ? '¡Piezas rivales mezcladas!' : null),
  },
  demote: {
    prompt: 'Toca la pieza rival que quieres degradar',
    none: 'No hay ninguna pieza que se pueda degradar ahora. Prueba cuando al rival le falte algún peón.',
    targets: theirs('qrbn'),
    act: (chess, sq, me) => {
      const from = chess.get(sq)!.type
      const type = ({ q: 'r', r: 'b', b: 'p', n: 'p' } as const)[from as 'q' | 'r' | 'b' | 'n']
      // Un peón no puede estar en la primera ni en la última fila.
      if (type === 'p' && (sq[1] === '1' || sq[1] === '8')) return null
      chess.put({ type, color: other(me) }, sq)
      return `¡${capital(PIECE_NAMES[from])} de ${sq} ${fem(from) ? 'degradada' : 'degradado'} a ${PIECE_NAMES[type]}!`
    },
  },
  banish_pawn: banish('p', 'el peón'),
  banish_minor: banish('nb', 'el caballo o alfil'),
  banish_any: banish('qrbnp', 'la pieza'),
  convert_pawn: convert('p'),
  convert_minor: convert('nb'),
  convert_any: convert('qrbnp'),
  recall: {
    prompt: 'Toca la pieza tuya que quieres retirar',
    none: 'No hay ninguna pieza tuya que se pueda retirar ahora.',
    targets: mine('qrbn'),
    act: (chess, sq) => sendHome(chess, sq),
  },
  leap: {
    prompt: 'Toca el peón que quieres que salte',
    none: 'Ningún peón tuyo tiene dos casillas libres por delante.',
    targets: (chess, me) => pawns(chess, me),
    act: (chess, sq, me) => {
      const step = me === 'w' ? 1 : -1
      const [mid, to] = [1, 2].map((n) => at(FILES.indexOf(sq[0]), Number(sq[1]) + n * step))
      if (!mid || !to || chess.get(mid) || chess.get(to) || rankFor(to, me) === 8) return null
      chess.remove(sq)
      chess.put({ type: 'p', color: me }, to)
      return `¡Peón de ${sq} a ${to}!`
    },
  },
  morph: become('nb', (t) => (t === 'n' ? 'b' : 'n'), 'Toca el caballo o alfil que quieres cambiar', 'No hay ningún caballo ni alfil que se pueda cambiar ahora: hace falta que te falte algún peón.'),
  swap_king: {
    prompt: 'Toca la pieza que cambia de sitio con tu rey',
    none: 'Tu rey no puede cambiarse con ninguna pieza ahora.',
    targets: mine('qrbnp'),
    act: (chess, sq, me) => {
      const king = piecesOf(chess, me).find((p) => p.type === 'k')!
      const piece = chess.get(sq)!
      if (piece.type === 'p' && [1, 8].includes(rankFor(king.square, me))) return null
      chess.remove(king.square)
      chess.put({ type: 'k', color: me }, sq)
      chess.put(piece, king.square)
      return `¡Tu rey se cambia a ${sq}!`
    },
  },
  pawn_to_knight: become('p', () => 'n', 'Toca el peón que quieres convertir en caballo', 'No hay ningún peón que se pueda convertir ahora.'),
  promote_pawn: become('p', () => 'r', 'Toca el peón que quieres ascender a torre', 'No hay ningún peón que pueda ascender ahora.'),
  upgrade_minor: become('nb', () => 'r', 'Toca el caballo o alfil que quieres convertir en torre', 'No se puede convertir ninguno ahora: hace falta que te falte algún peón.'),
  drop_pawn: drop('p', [3, 2, 4]),
  drop_knight: drop('n', [1, 2, 3]),
  clone: {
    prompt: 'Toca la pieza que quieres duplicar',
    none: 'No se puede duplicar nada: hace falta sitio al lado y que te falte algún peón.',
    targets: mine('nbp'),
    act: (chess, sq, me) => {
      const { type } = chess.get(sq)!
      const spots = neighbours(sq).filter((n) => !chess.get(n) && !(type === 'p' && [1, 8].includes(rankFor(n, me))))
      for (const to of spots) {
        const probe = new Chess(chess.fen())
        probe.put({ type, color: me }, to)
        if (!isPlayable(probe.fen())) continue
        chess.load(probe.fen())
        return `¡${capital(PIECE_NAMES[type])} duplicado en ${to}!`
      }
      return null
    },
  },
  bomb: {
    prompt: 'Toca el peón que quieres hacer explotar',
    none: 'Ningún peón tuyo toca piezas rivales que puedan explotar ahora.',
    targets: (chess, me) => pawns(chess, me).filter((sq) =>
      neighbours(sq).some((n) => chess.get(n)?.color === other(me) && chess.get(n)?.type !== 'k')),
    act: (chess, sq) => {
      const hit = neighbours(sq).filter((n) => chess.get(n) && chess.get(n)!.type !== 'k')
      for (const n of [sq, ...hit]) chess.remove(n)
      return `¡Bum! ${hit.length} ${hit.length === 1 ? 'pieza vuela' : 'piezas vuelan'} por los aires.`
    },
  },
  resurrect_minor: resurrect('nb', 'Aún no te han capturado ningún caballo ni alfil, o no hay sitio para devolverlo.'),
  resurrect_rook: resurrect('r', 'Aún no te han capturado ninguna torre, o no hay sitio para devolverla.'),
  resurrect_any: resurrect('qrbnp', 'Aún no te han capturado ninguna pieza, o no hay sitio para devolverla.'),
}

export interface PowerResult {
  fen: string
  message: string
  status?: PieceStatus
}

function attempt(fen: string, me: Color, kind: BoardPowerKind, sq: Square, startFen: string, rng: () => number): PowerResult | null {
  const power = POWERS[kind]
  const chess = new Chess(fen)
  const message = power.act(chess, sq, me, startFen, rng)
  if (!message) return null
  if (power.status) return { fen, message, status: { square: sq, ...power.status } }
  const next = chess.fen()
  return isPlayable(next) ? { fen: next, message } : null
}

/** Casillas donde el poder se puede usar ahora mismo, o el motivo por el que no hay ninguna. */
export function boardPowerTargets(
  fen: string,
  playerColor: Color,
  kind: BoardPowerKind,
  startFen = START_FEN,
): { squares: Square[]; prompt: string } | { error: string } {
  const power = POWERS[kind]
  const squares = power.targets(new Chess(fen), playerColor, startFen)
    .filter((sq) => attempt(fen, playerColor, kind, sq, startFen, Math.random))
  return squares.length ? { squares, prompt: power.prompt } : { error: power.none }
}

/** Aplica el poder en `targetSquare` o, si falta, en el mejor objetivo posible. */
export function applyBoardPower(
  fen: string,
  playerColor: Color,
  kind: BoardPowerKind,
  targetSquare?: Square,
  startFen = START_FEN,
  rng: () => number = Math.random,
): PowerResult | { error: string } {
  const power = POWERS[kind]
  for (const sq of power.targets(new Chess(fen), playerColor, startFen)) {
    if (targetSquare && sq !== targetSquare) continue
    const res = attempt(fen, playerColor, kind, sq, startFen, rng)
    if (res) return res
  }
  return { error: power.none }
}
