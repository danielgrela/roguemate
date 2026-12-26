import type { ProblemEntry } from './problems.ts'

// Formato binario del banco: un codificador aritmético adaptativo que ronda los 16 bytes por problema, la cuarta
// parte que el CSV comprimido con gzip. Codificar y decodificar recorren el mismo código (`problem`, `order`):
// al escribir se pasa el valor y al leer se omite, así que los dos sentidos no pueden desajustarse.

/** Un problema del banco compilado. */
export interface BankEntry extends ProblemEntry {
  /** Puesto en el orden original del banco: deshace los empates y ordena el puzle diario. */
  order: number
}

/** Memoria de cada decisión: cuántas veces se ha visto (hasta un tope) y con qué frecuencia salió 1. */
const CONTEXTS = 8192
const SETTLED = 250

class Coder {
  private low = 0
  private high = 0xffffffff
  private code = 0
  private at = 0
  private readonly input?: Uint8Array
  private readonly output: number[] = []
  private readonly odds = new Uint16Array(CONTEXTS).fill(0x8000)
  private readonly count = new Uint8Array(CONTEXTS)

  constructor(input?: Uint8Array) {
    this.input = input
    if (input) for (let i = 0; i < 4; i++) this.code = ((this.code << 8) | this.next()) >>> 0
  }

  private next() {
    return this.input![this.at++] ?? 0
  }

  /** Un bit que vale 1 con probabilidad `odds`/65536. */
  private split(odds: number, bit?: number): number {
    const range = this.high - this.low
    const middle = this.low + Math.floor(range / 0x10000) * odds + (((range & 0xffff) * odds) >>> 16)
    const value = this.input ? +(this.code <= middle) : bit!
    if (value) this.high = middle
    else this.low = middle + 1
    while (((this.low ^ this.high) & 0xff000000) === 0) {
      if (this.input) this.code = ((this.code << 8) | this.next()) >>> 0
      else this.output.push(this.high >>> 24)
      this.low = (this.low << 8) >>> 0
      this.high = ((this.high << 8) | 0xff) >>> 0
    }
    return value
  }

  bit(context: number, bit?: number): number {
    const value = this.split(this.odds[context], bit)
    const target = value ? 0xffc0 : 0x40
    this.odds[context] += Math.trunc((target - this.odds[context]) / (this.count[context] + 1.6))
    if (this.count[context] < SETTLED) this.count[context]++
    return value
  }

  /** Un valor de `size` bits; ocupa 2^size contextos desde `context`. */
  tree(context: number, size: number, value?: number): number {
    let node = 1
    for (let i = size - 1; i >= 0; i--) node = node * 2 + this.bit(context + node, value === undefined ? undefined : (value >> i) & 1)
    return node - (1 << size)
  }

  /** Un valor de 0 a `size` − 1, todos igual de probables. */
  uniform(size: number, value?: number): number {
    let from = 0
    let to = size
    while (to - from > 1) {
      const middle = (from + to) >> 1
      if (this.split(Math.floor(((to - middle) * 0x10000) / (to - from)), value === undefined ? undefined : +(value >= middle))) from = middle
      else to = middle
    }
    return from
  }

  /** Un entero sin tope conocido, pensado para que los pequeños salgan baratos. Ocupa 32 contextos. */
  integer(context: number, value?: number): number {
    const bits = value === undefined ? undefined : 32 - Math.clz32(value)
    let size = 0
    while (this.bit(context + size, bits === undefined ? undefined : +(bits > size))) size++
    if (size < 2) return size
    const top = 1 << (size - 1)
    return top + this.uniform(top, value === undefined ? undefined : value - top)
  }

  finish(): Uint8Array {
    for (let i = 24; i >= 0; i -= 8) this.output.push((this.high >>> i) & 0xff)
    return Uint8Array.from(this.output)
  }
}

let free = 0
const reserve = (size: number) => (free += size) - size
const TURN = reserve(1)
const RIVAL_FIRST = reserve(1)
const OCCUPIED = reserve(8 * 4 * 4)
const OWN = reserve(8)
const PIECE = reserve(2 * 64 * 8)
const CASTLING = reserve(2 * 4)
const PASSING = reserve(1)
const RATING = reserve(32)
const DEVIATION = reserve(1024)
const THEME = reserve(256)
const LENGTH = reserve(64)
const TO_LAST = reserve(2)
const CAPTURE = reserve(2)
const MOVER = reserve(2 * 7)
const PROMOTION = reserve(4)
const FOLLOWS = reserve(2)
const SAME_OFFSET = reserve(1)

const PIECES = 'pnbrqk'
const PROMOTIONS = 'qrbn'
const RIGHTS = 'KQkq'
const PAWN = 1
const KING = 6

// Tablero de 64 casillas desde a8, con quien mueve primero siempre abajo y en positivo: así las negras
// aprovechan lo aprendido con las blancas.
type Board = Int8Array

const square = (name: string, flip: boolean) => ((8 - Number(name[1])) * 8 + name.charCodeAt(0) - 97) ^ (flip ? 56 : 0)
const squareName = (s: number, flip: boolean) => {
  const real = s ^ (flip ? 56 : 0)
  return String.fromCharCode(97 + (real & 7)) + (8 - (real >> 3))
}

const DIAGONAL = [9, 7, -7, -9]
const STRAIGHT = [8, -8, 1, -1]
const JUMPS = [10, 17, -6, -15, 6, 15, -10, -17]
const STEPS = [[], [], JUMPS, DIAGONAL, STRAIGHT, [...DIAGONAL, ...STRAIGHT], [...DIAGONAL, ...STRAIGHT]]
/** La mayor diferencia de columna de un paso: si es más, se ha salido por un lado y ha entrado por el otro. */
const MAX_FILES = 2

// Decodificar un trozo pasa por aquí miles de veces: una lista fija evita crear y tirar otras tantas.
const pool = new Int16Array(1024)

/** Llena `pool` con las jugadas posibles (origen · 64 + destino) sin mirar los jaques: basta para que cada una cueste unos pocos bits. */
function candidates(board: Board, side: number): number {
  let size = 0
  for (let from = 0; from < 64; from++) {
    const piece = board[from] * side
    if (piece <= 0) continue
    if (piece === PAWN) {
      const ahead = from - 8 * side
      if (ahead < 0 || ahead > 63) continue
      const rank = from >> 3
      if (!board[ahead]) {
        pool[size++] = from * 64 + ahead
        if (rank === (side > 0 ? 6 : 1) && !board[ahead - 8 * side]) pool[size++] = from * 64 + ahead - 8 * side
      }
      const passing = rank === (side > 0 ? 3 : 4)
      for (let df = -1; df <= 1; df += 2) {
        const to = ahead + df
        if (to >> 3 !== ahead >> 3) continue
        if (board[to] * side < 0 || (passing && !board[to])) pool[size++] = from * 64 + to
      }
      continue
    }
    const slides = piece > 2 && piece < KING
    const steps = STEPS[piece]
    for (let i = 0; i < steps.length; i++) {
      let last = from
      let to = from + steps[i]
      while (to >= 0 && to < 64 && Math.abs((to & 7) - (last & 7)) <= MAX_FILES && board[to] * side <= 0) {
        pool[size++] = from * 64 + to
        if (board[to] || !slides) break
        last = to
        to += steps[i]
      }
    }
    if (piece === KING && from === (side > 0 ? 60 : 4)) {
      pool[size++] = from * 64 + from + 2
      pool[size++] = from * 64 + from - 2
    }
  }
  return size
}

function play(board: Board, from: number, to: number, promotion: number) {
  const piece = board[from]
  const kind = Math.abs(piece)
  if (kind === KING && Math.abs(to - from) === 2) {
    const rook = to > from ? from + 3 : from - 4
    board[(from + to) / 2] = board[rook]
    board[rook] = 0
  }
  // Un peón que cambia de columna sin capturar nada come al paso.
  if (kind === PAWN && (to - from) % 8 && !board[to]) board[to + 8 * Math.sign(piece)] = 0
  board[to] = promotion ? Math.sign(piece) * promotion : piece
  board[from] = 0
}

// Tipos de jugada por los que se pregunta: del 2 al 6 es la pieza que mueve.
const RETAKES = 0
const CAPTURES = 1

function isKind(board: Board, m: number, kind: number, last: number): boolean {
  if (kind === RETAKES) return (m & 63) === last
  if (kind === CAPTURES) return board[m & 63] !== 0
  return Math.abs(board[m >> 6]) === kind
}

/** Escribe `uci` o, sin él, lee la jugada siguiente. En los dos casos la deja hecha en el tablero. */
function move(coder: Coder, board: Board, side: number, last: number, flip: boolean, uci?: string): string {
  const target = uci === undefined ? undefined : square(uci, flip) * 64 + square(uci.slice(2), flip)
  let size = candidates(board, side)
  if (target !== undefined && !pool.subarray(0, size).includes(target)) throw new Error(`jugada imposible: ${uci}`)
  /** Pregunta si la jugada es de un tipo, salvo que lo sean todas o ninguna, y descarta las demás de `pool`. */
  const narrow = (context: number, kind: number) => {
    let yes = 0
    for (let i = 0; i < size; i++) if (isKind(board, pool[i], kind, last)) yes++
    if (!yes || yes === size) return 0
    const chosen = coder.bit(context, target === undefined ? undefined : +isKind(board, target, kind, last))
    let kept = 0
    for (let i = 0; i < size; i++) if (+isKind(board, pool[i], kind, last) === chosen) pool[kept++] = pool[i]
    size = kept
    return chosen
  }
  const own = +(side > 0)
  if (!narrow(TO_LAST + own, RETAKES)) narrow(CAPTURE + own, CAPTURES)
  for (let kind = KING; kind > PAWN; kind--) if (narrow(MOVER + own * 7 + kind, kind)) break
  const chosen = pool[coder.uniform(size, target === undefined ? undefined : pool.indexOf(target))]
  const from = chosen >> 6
  const to = chosen & 63
  let suffix = ''
  if (board[from] === PAWN * side && (to < 8 || to > 55)) {
    const promotion = uci === undefined ? undefined : PROMOTIONS.indexOf(uci[4])
    if (promotion === -1) throw new Error(`falta la pieza de la coronación: ${uci}`)
    suffix = PROMOTIONS[coder.tree(PROMOTION, 2, promotion)]
  }
  play(board, from, to, suffix ? PIECES.indexOf(suffix) + 1 : 0)
  return squareName(from, flip) + squareName(to, flip) + suffix
}

function readBoard(placement: string, flip: boolean): Board {
  const board = new Int8Array(64)
  let at = 0
  for (const char of placement.replaceAll('/', '')) {
    if (char >= '1' && char <= '8') at += Number(char)
    else {
      const white = char < 'a'
      board[at++ ^ (flip ? 56 : 0)] = (PIECES.indexOf(char.toLowerCase()) + 1) * (white === flip ? -1 : 1)
    }
  }
  return board
}

function writeBoard(board: Board, flip: boolean): string {
  let text = ''
  let empty = 0
  for (let at = 0; at < 64; at++) {
    if (at && !(at & 7)) {
      if (empty) text += empty
      empty = 0
      text += '/'
    }
    const piece = board[at ^ (flip ? 56 : 0)]
    if (!piece) {
      empty++
      continue
    }
    if (empty) text += empty
    empty = 0
    const char = PIECES[Math.abs(piece) - 1]
    text += piece > 0 === flip ? char : char.toUpperCase()
  }
  return empty ? text + empty : text
}

/** Qué hay en una casilla vecina: nada, pieza propia, rival o el borde. */
const around = (piece: number | undefined) => (piece === undefined ? 3 : piece ? (piece > 0 ? 1 : 2) : 0)

function position(coder: Coder, fen?: string): { board: Board; flip: boolean; fen: string } {
  const [placement, turn, rights, passing] = fen?.split(' ') ?? []
  const flip = !!coder.bit(TURN, fen === undefined ? undefined : +(turn === 'b'))
  const source = fen === undefined ? undefined : readBoard(placement, flip)
  const board = new Int8Array(64)
  for (let at = 0; at < 64; at++) {
    const piece = source?.[at]
    const rank = at >> 3
    const near = around(at & 7 ? board[at - 1] : undefined) * 4 + around(rank ? board[at - 8] : undefined)
    if (!coder.bit(OCCUPIED + rank * 16 + near, piece === undefined ? undefined : +!!piece)) continue
    const own = coder.bit(OWN + rank, piece === undefined ? undefined : +(piece > 0))
    const kind = coder.tree(PIECE + (own * 64 + at) * 8, 3, piece === undefined ? undefined : Math.abs(piece) - 1) + 1
    board[at] = own ? kind : -kind
  }
  // Primero los de quien mueve, para que valga lo mismo con blancas que con negras.
  let castling = ''
  for (let i = 0; i < 4; i++) {
    const right = RIGHTS[flip ? (i + 2) % 4 : i]
    const home = +(i < 2 ? board[60] === KING : board[4] === -KING)
    if (coder.bit(CASTLING + home * 4 + i, rights === undefined ? undefined : +rights.includes(right))) castling += right
  }
  if (flip) castling = [...RIGHTS].filter((r) => castling.includes(r)).join('')
  let target = '-'
  if (coder.bit(PASSING, passing === undefined ? undefined : +(passing !== '-'))) {
    target = String.fromCharCode(97 + coder.uniform(8, passing === undefined ? undefined : passing.charCodeAt(0) - 97)) + (flip ? 3 : 6)
  }
  // Los contadores de jugadas no se guardan: ni se ven ni cambian la solución.
  return { board, flip, fen: `${writeBoard(board, flip)} ${flip ? 'b' : 'w'} ${castling || '-'} ${target} 0 1` }
}

/** Orden original y número. Casi siempre siguen al problema anterior o al último antes de un salto. */
class OrderCoder {
  private readonly coder: Coder
  private next = [0, 0]
  /** Cuánto le saca el número al orden; sin definir en los que aún no tienen número. */
  private offset?: number
  constructor(coder: Coder) {
    this.coder = coder
  }

  code(entry?: { order: number; number?: number }): { order: number; number: number | undefined } {
    const { coder, next } = this
    let order: number
    if (coder.bit(FOLLOWS, entry && +(entry.order === next[0]))) order = next[0]++
    else {
      order = coder.bit(FOLLOWS + 1, entry && +(entry.order === next[1])) ? next[1] : coder.uniform(LIMIT, entry?.order)
      this.next = [order + 1, next[0]]
    }
    const offset = entry?.number ? entry.number - entry.order : undefined
    if (!coder.bit(SAME_OFFSET, entry && +(offset === this.offset))) {
      const number = coder.uniform(LIMIT, entry && (entry.number ?? 0))
      this.offset = number ? number - order : undefined
    }
    return { order, number: this.offset === undefined ? undefined : order + this.offset }
  }
}
/** Tope de problemas y de números. */
const LIMIT = 1 << 24

function problem(coder: Coder, orders: OrderCoder, themes: readonly string[], rating: number, entry?: BankEntry): BankEntry {
  const { order, number } = orders.code(entry)
  const { board, flip, fen } = position(coder, entry?.fen)
  const known = entry && (entry.theme === undefined ? 0 : themes.indexOf(entry.theme) + 1)
  if (entry && (entry.deviation > 1023 || (entry.theme !== undefined && !known))) throw new Error('desviación o tema fuera de rango')
  const result = {
    id: fen.split(' ', 2).join(' '),
    number,
    fen,
    rating: rating + coder.integer(RATING, entry && entry.rating - rating),
    deviation: coder.tree(DEVIATION, 10, entry?.deviation),
    theme: themes[coder.tree(THEME, 8, known) - 1],
    rivalFirst: !!coder.bit(RIVAL_FIRST, entry && +entry.rivalFirst),
    order,
  }
  const written = entry?.solution.split(' ')
  if (written && written.length > 63) throw new Error('solución demasiado larga')
  const length = coder.tree(LENGTH, 6, written?.length)
  const moves: string[] = []
  for (let i = 0; i < length; i++) {
    const last = i ? square(moves[i - 1].slice(2), flip) : -1
    moves.push(move(coder, board, i % 2 ? -1 : 1, last, flip, written?.[i]))
  }
  return { ...result, solution: moves.join(' ') }
}

function shard(coder: Coder, size: number, themes: readonly string[], entries?: readonly BankEntry[]): BankEntry[] {
  const orders = new OrderCoder(coder)
  let rating = 0
  return Array.from({ length: size }, (_, i) => {
    const entry = problem(coder, orders, themes, rating, entries?.[i])
    rating = entry.rating
    return entry
  })
}

/** `entries` va de menor a mayor dificultad y con las soluciones en UCI. */
export function encodeShard(entries: readonly BankEntry[], themes: readonly string[]): Uint8Array {
  const coder = new Coder()
  shard(coder, entries.length, themes, entries)
  return coder.finish()
}

export const decodeShard = (bytes: Uint8Array, size: number, themes: readonly string[]) => shard(new Coder(bytes), size, themes)

/** Solo el orden y el número de cada problema: lo justo para saber en qué trozo está. */
export function encodeOrder(entries: readonly { order: number; number?: number }[]): Uint8Array {
  const coder = new Coder()
  const orders = new OrderCoder(coder)
  for (const entry of entries) orders.code(entry)
  return coder.finish()
}

/** Los dos listados van por puesto en el banco ordenado por dificultad. Sin número, un 0. */
export function decodeOrder(bytes: Uint8Array, size: number): { order: Int32Array; number: Int32Array } {
  const orders = new OrderCoder(new Coder(bytes))
  const order = new Int32Array(size)
  const number = new Int32Array(size)
  for (let i = 0; i < size; i++) {
    const at = orders.code()
    order[i] = at.order
    number[i] = at.number ?? 0
  }
  return { order, number }
}
