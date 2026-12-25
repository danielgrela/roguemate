import { Chess, type Color, type Move } from 'chess.js'
import { hangingPieces, PIECE_VALUE } from './see.ts'

/** Una línea del banco, sin resolver: comprobar las jugadas de todo el banco al arrancar sería lento. */
export interface ProblemEntry {
  /** Colocación y turno: identifica el problema aunque cambien su orden, su dificultad o su tema. */
  id: string
  /** El «#123» que se enseña y se comparte. Es fijo: no se reutiliza ni cambia. Lo asigna `scripts/number.ts`. */
  number?: number
  fen: string
  solution: string
  rating: number
  /** Cuánto puede errar la dificultad: poco si sale de resultados reales, más si es estimada. */
  deviation: number
  theme?: string
  /** En los de Lichess la primera jugada es la del rival que da pie al problema. */
  rivalFirst: boolean
}

export interface Problem extends ProblemEntry {
  /** Solución en UCI, incluidas las respuestas del rival. */
  moves: string[]
  color: Color
  theme: string
  /** Jugadas hasta el mate, o 0 si el problema no acaba en mate. */
  mateIn: number
}

const LICHESS_THEMES: Record<string, string> = {
  fork: 'Ataque doble',
  pin: 'Clavada',
  skewer: 'Enfilada',
  discoveredAttack: 'Ataque a la descubierta',
  doubleCheck: 'Jaque doble',
  sacrifice: 'Sacrificio',
  promotion: 'Coronación',
  hangingPiece: 'Pieza colgada',
  trappedPiece: 'Pieza atrapada',
  deflection: 'Desviación',
  attraction: 'Atracción',
  interference: 'Interferencia',
  capturingDefender: 'Eliminar al defensor',
  intermezzo: 'Jugada intermedia',
  zugzwang: 'Zugzwang',
  quietMove: 'Jugada tranquila',
}

const LICHESS_LINE = /^\w+,([^,]+ [wb] [^,]+),([a-h1-8qrbn ]+),(\d+),(\d+),/
/** Una columna de más al final; la dirección de la partida también lleva «#», pero nunca justo tras una coma. */
const LICHESS_NUMBER = /,#(\d+)$/
/** La de una dificultad puesta a ojo o con `estimateRating`. */
const ESTIMATED = 150
const problemId = (fen: string) => fen.split(' ').slice(0, 2).join(' ')

function parseLine(line: string): ProblemEntry {
  const lichess = LICHESS_LINE.exec(line)
  if (lichess) {
    const tags = line.split(',')[7]?.split(' ') ?? []
    return {
      id: problemId(lichess[1]),
      number: Number(LICHESS_NUMBER.exec(line)?.[1]) || undefined,
      fen: lichess[1],
      solution: lichess[2],
      rating: Number(lichess[3]),
      deviation: Number(lichess[4]),
      theme: tags.map((t) => LICHESS_THEMES[t]).find(Boolean),
      rivalFirst: true,
    }
  }
  const [fen, solution, ...rest] = line.split('|').map((s) => s.trim())
  if (!solution) throw new Error('faltan la posición o la solución, separadas por «|»')
  const entry: ProblemEntry = { id: problemId(fen), fen, solution, rating: 0, deviation: ESTIMATED, rivalFirst: false }
  // Dificultad, tema y número son opcionales y se distinguen solos, así que su orden da igual.
  for (const field of rest) {
    if (/^\d+$/.test(field)) entry.rating = Number(field)
    else if (/^#\d+$/.test(field)) entry.number = Number(field.slice(1))
    else if (field) entry.theme = field
  }
  if (!entry.rating) entry.rating = estimateRating(resolveProblem(entry))
  return entry
}

/** Una línea mal escrita se salta y se cuenta en `errors`: no puede dejar sin problemas a quien juega. */
export function parseBank(text: string): { entries: ProblemEntry[]; errors: string[] } {
  const entries: ProblemEntry[] = []
  const errors: string[] = []
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim()
    if (!line || line.startsWith('#') || line.startsWith('PuzzleId,')) return
    try {
      entries.push(parseLine(line))
    } catch (e) {
      errors.push(`línea ${i + 1}: ${e instanceof Error ? e.message : e}`)
    }
  })
  return { entries, errors }
}

/** Traduce la solución a UCI. Falla si alguna jugada no es legal o si no acaba moviendo quien resuelve. */
export function resolveProblem(entry: ProblemEntry): Problem {
  const chess = new Chess(entry.fen)
  const waiting = chess.turn() === 'w' ? 'b' : 'w'
  if (chess.isAttacked(chess.findPiece({ type: 'k', color: waiting })[0], chess.turn())) throw new Error('le toca mover a un bando y el otro ya está en jaque')
  // Admite «1. Qxh7+ Kxh7 2. Rh3#», «1.Qxh7+» y «1... Qh2#»: los números de jugada sobran.
  const tokens = entry.solution.replace(/\d+\.+/g, ' ').split(/\s+/).filter(Boolean)
  const color: Color = (chess.turn() === 'w') === entry.rivalFirst ? 'b' : 'w'
  const moves = tokens.map((t) => chess.move(t).lan)
  if (!moves.length || chess.turn() === color) throw new Error('la solución tiene que acabar con una jugada de quien resuelve')
  const mateIn = chess.isCheckmate() ? ownMoves(moves, entry.rivalFirst) : 0
  return { ...entry, moves, color, mateIn, theme: entry.theme ?? guessTheme(entry.fen, moves, entry.rivalFirst) }
}

const ownMoves = (moves: string[], rivalFirst: boolean) => Math.ceil((moves.length - (rivalFirst ? 1 : 0)) / 2)

/** Entrega la propia pieza que mueve; dejar otra colgada suele ser casualidad, no la idea del problema. */
const isOffer = (m: Move) =>
  m.piece !== 'p' && hangingPieces(m.after, m.color).some((h) => h.square === m.to && h.loss - (m.captured ? PIECE_VALUE[m.captured] : 0) >= 2)

function guessTheme(fen: string, moves: string[], rivalFirst: boolean): string {
  const chess = new Chess(fen)
  if (rivalFirst) chess.move(moves[0])
  const played = moves.slice(rivalFirst ? 1 : 0).map((m) => chess.move(m))
  if (chess.isCheckmate()) return `Mate en ${ownMoves(moves, rivalFirst)}`
  if (played.some((m, i) => i % 2 === 0 && m.promotion)) return 'Coronación'
  if (isOffer(played[0])) return 'Sacrificio'
  for (let i = 0; i < played.length; i += 2) {
    const after = new Chess(played[i].after)
    const { to, color } = played[i]
    const value = PIECE_VALUE[after.get(to)!.type]
    const targets = after.board().flat().filter((p) => p && p.color !== color && PIECE_VALUE[p.type] > value && after.attackers(p.square, color).includes(to))
    if (targets.length > 1) return 'Ataque doble'
  }
  return played[0].captured ? 'Ganar material' : 'Ventaja decisiva'
}

/**
 * Dificultad aproximada para los problemas que no la traen. No sale de resultados reales: sube con el
 * número de jugadas y con lo que cuesta ver la primera (ni jaque ni captura, entrega material, muchas opciones).
 */
export function estimateRating(p: Problem): number {
  const chess = new Chess(p.fen)
  if (p.rivalFirst) chess.move(p.moves[0])
  const options = chess.moves().length
  const first = chess.move(p.moves[p.rivalFirst ? 1 : 0])
  const steps = ownMoves(p.moves, p.rivalFirst)
  let rating = 450 + 350 * (steps - 1) + Math.min(options, 50) * 7
  if (!first.captured && !chess.inCheck()) rating += 300
  if (isOffer(first)) rating += 250
  if (chess.isCheckmate()) rating -= 100
  return Math.round(rating / 10) * 10
}

/** Desvíos sobre el nivel del jugador: alterna retos y respiros sin dejar de medirlo. */
const SPREAD = [0, -120, 80, -40, 160, -80, 40]

/** Cuánto puede alejarse un problema nuevo de la dificultad buscada antes de preferir repetir uno cercano. */
const REACH = 150
/** Los últimos vistos no se repiten ni puntúan: la solución aún se recuerda. */
export const RECENT_PROBLEMS = 10

/**
 * El problema sin ver más cercano al nivel del jugador. Si los de su nivel se han acabado, repite el que lleva
 * más tiempo sin salir en vez de saltar a otra dificultad. No usa el azar a propósito: salir y volver a entrar
 * enseña el mismo, así que no se puede esquivar uno difícil. `turn` cuenta los problemas jugados, repetidos incluidos.
 */
export function pickProblem(bank: readonly ProblemEntry[], rating: number, seen: readonly string[], turn = seen.length): { entry: ProblemEntry; repeated: boolean } | undefined {
  const done = new Set(seen)
  const target = rating + SPREAD[turn % SPREAD.length]
  const gap = (e: ProblemEntry) => Math.abs(e.rating - target)
  let best: ProblemEntry | undefined
  let nearest = Infinity
  for (const e of bank) {
    nearest = Math.min(nearest, gap(e))
    if (!done.has(e.id) && (!best || gap(e) < gap(best))) best = e
  }
  // Fuera de los extremos del banco siempre hay algo cerca; en ellos, lo cercano es lo que haya.
  const limit = nearest + REACH
  if (best && gap(best) <= limit) return { entry: best, repeated: false }
  const byId = new Map(bank.map((e) => [e.id, e]))
  const again = seen.slice(0, -RECENT_PROBLEMS).find((id) => byId.has(id) && gap(byId.get(id)!) <= limit)
  if (again) return { entry: byId.get(again)!, repeated: true }
  if (best) return { entry: best, repeated: false }
  const oldest = seen.find((id) => byId.has(id))
  return oldest ? { entry: byId.get(oldest)!, repeated: true } : undefined
}

/** Hash determinista (FNV-1a 32 bits) para elegir siempre el mismo problema en una fecha dada. */
function hashDate(key: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/** Puzle del día: determinista por fecha (YYYY-MM-DD), elegido en una banda equilibrada de dificultad. */
export function pickDailyProblem(bank: readonly ProblemEntry[], date: string): ProblemEntry | undefined {
  if (!bank.length) return undefined
  const pool = bank.filter((e) => e.rating >= 900 && e.rating <= 1750)
  const list = pool.length ? pool : bank
  return list[hashDate(`DAILY-PUZZLE-${date}`) % list.length]
}
