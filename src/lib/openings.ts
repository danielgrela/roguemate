import { Chess } from 'chess.js'

// Repertorio mínimo para reconocer la apertura y marcar jugadas «de libro».
// Cada posición intermedia de cada línea cuenta como teoría.
export const OPENINGS: [name: string, moves: string][] = [
  ['Apertura del peón de rey', 'e4'],
  ['Apertura del peón de dama', 'd4'],
  ['Apertura Inglesa', 'c4'],
  ['Apertura Réti', 'Nf3'],
  ['Apertura Bird', 'f4'],
  ['Apertura Larsen', 'b3'],
  ['Fianchetto de rey', 'g3'],
  ['Partida abierta', 'e4 e5'],
  ['Apertura Italiana', 'e4 e5 Nf3 Nc6 Bc4'],
  ['Italiana: Giuoco Piano', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O'],
  ['Italiana: ataque central', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4 exd4 cxd4 Bb4+'],
  ['Gambito Evans', 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5'],
  ['Defensa de los dos caballos', 'e4 e5 Nf3 Nc6 Bc4 Nf6'],
  ['Dos caballos: 4.Cg5', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6'],
  ['Ataque Fegatello', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3+ Ke6'],
  ['Defensa Húngara', 'e4 e5 Nf3 Nc6 Bc4 Be7'],
  ['Apertura Española', 'e4 e5 Nf3 Nc6 Bb5'],
  ['Española: defensa Morphy', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O'],
  ['Española: variante del cambio', 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6'],
  ['Española: defensa Berlinesa', 'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6'],
  ['Apertura Escocesa', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4'],
  ['Escocesa: variante clásica', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5 Be3 Qf6 c3 Nge7'],
  ['Gambito Escocés', 'e4 e5 Nf3 Nc6 d4 exd4 Bc4'],
  ['Apertura Ponziani', 'e4 e5 Nf3 Nc6 c3'],
  ['Apertura de los cuatro caballos', 'e4 e5 Nf3 Nc6 Nc3 Nf6'],
  ['Defensa Petrov', 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5'],
  ['Defensa Philidor', 'e4 e5 Nf3 d6 d4 exd4 Nxd4 Nf6'],
  ['Apertura Vienesa', 'e4 e5 Nc3 Nf6'],
  ['Gambito Vienés', 'e4 e5 Nc3 Nf6 f4 d5'],
  ['Apertura del alfil', 'e4 e5 Bc4 Nf6 d3'],
  ['Gambito de rey', 'e4 e5 f4'],
  ['Gambito de rey aceptado', 'e4 e5 f4 exf4 Nf3 g5'],
  ['Gambito de rey rehusado', 'e4 e5 f4 Bc5'],
  ['Apertura del centro', 'e4 e5 d4 exd4 Qxd4 Nc6'],
  ['Gambito Danés', 'e4 e5 d4 exd4 c3 dxc3 Bc4'],
  ['Ataque Wayward Queen', 'e4 e5 Qh5 Nc6 Bc4 g6'],
  ['Defensa Siciliana', 'e4 c5'],
  ['Siciliana: Najdorf', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6'],
  ['Siciliana: Dragón', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O'],
  ['Siciliana: clásica', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 Nc6'],
  ['Siciliana: Sveshnikov', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6'],
  ['Siciliana: Taimanov', 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6'],
  ['Siciliana: Kan', 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 a6'],
  ['Siciliana: Alapin', 'e4 c5 c3 d5 exd5 Qxd5 d4'],
  ['Siciliana: cerrada', 'e4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7'],
  ['Siciliana: gambito Morra', 'e4 c5 d4 cxd4 c3 dxc3 Nxc3'],
  ['Siciliana: ataque Rossolimo', 'e4 c5 Nf3 Nc6 Bb5'],
  ['Defensa Francesa', 'e4 e6 d4 d5'],
  ['Francesa: avance', 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6'],
  ['Francesa: cambio', 'e4 e6 d4 d5 exd5 exd5'],
  ['Francesa: Winawer', 'e4 e6 d4 d5 Nc3 Bb4'],
  ['Francesa: clásica', 'e4 e6 d4 d5 Nc3 Nf6'],
  ['Francesa: Tarrasch', 'e4 e6 d4 d5 Nd2'],
  ['Defensa Caro-Kann', 'e4 c6 d4 d5'],
  ['Caro-Kann: avance', 'e4 c6 d4 d5 e5 Bf5'],
  ['Caro-Kann: cambio', 'e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6'],
  ['Caro-Kann: clásica', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6'],
  ['Defensa Escandinava', 'e4 d5 exd5 Qxd5 Nc3 Qa5'],
  ['Escandinava moderna', 'e4 d5 exd5 Nf6'],
  ['Defensa Pirc', 'e4 d6 d4 Nf6 Nc3 g6'],
  ['Defensa Moderna', 'e4 g6 d4 Bg7'],
  ['Defensa Alekhine', 'e4 Nf6 e5 Nd5 d4 d6'],
  ['Defensa Nimzowitsch', 'e4 Nc6'],
  ['Gambito de dama', 'd4 d5 c4'],
  ['Gambito de dama rehusado', 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3'],
  ['Gambito de dama: cambio', 'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5'],
  ['Defensa Tarrasch', 'd4 d5 c4 e6 Nc3 c5'],
  ['Gambito de dama aceptado', 'd4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5'],
  ['Defensa Eslava', 'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5'],
  ['Defensa Semieslava', 'd4 d5 c4 c6 Nf3 Nf6 Nc3 e6'],
  ['Contragambito Albin', 'd4 d5 c4 e5'],
  ['Sistema Londres', 'd4 d5 Bf4 Nf6 e3 c5 c3 Nc6 Nd2'],
  ['Sistema Londres', 'd4 d5 Nf3 Nf6 Bf4 e6 e3'],
  ['Sistema Londres', 'd4 Nf6 Bf4'],
  ['Sistema Colle', 'd4 d5 Nf3 Nf6 e3 e6 Bd3'],
  ['Gambito Blackmar-Diemer', 'd4 d5 e4 dxe4 Nc3'],
  ['Defensa India', 'd4 Nf6'],
  ['Defensa India de rey', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5'],
  ['Defensa Grünfeld', 'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7'],
  ['Defensa Nimzoindia', 'd4 Nf6 c4 e6 Nc3 Bb4'],
  ['Nimzoindia: Rubinstein', 'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5'],
  ['Defensa India de dama', 'd4 Nf6 c4 e6 Nf3 b6 g3 Bb7 Bg2'],
  ['Apertura Catalana', 'd4 Nf6 c4 e6 g3 d5 Bg2 Be7 Nf3 O-O'],
  ['Defensa Benoni', 'd4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6'],
  ['Gambito Benko', 'd4 Nf6 c4 c5 d5 b5'],
  ['Gambito Budapest', 'd4 Nf6 c4 e5 dxe5 Ng4'],
  ['Ataque Trompowsky', 'd4 Nf6 Bg5'],
  ['Defensa Holandesa', 'd4 f5 g3 Nf6 Bg2'],
  ['Inglesa: siciliana invertida', 'c4 e5 Nc3 Nf6 Nf3 Nc6'],
  ['Inglesa simétrica', 'c4 c5 Nc3 Nc6 g3 g6'],
  ['Réti: gambito', 'Nf3 d5 c4'],
  ['Ataque indio de rey', 'Nf3 d5 g3 Nf6 Bg2 e6 O-O'],
]

// Sin contadores de jugadas para que las transposiciones coincidan.
const key = (fen: string) => fen.split(' ').slice(0, 4).join(' ')

let positions: Map<string, string> | undefined

function book() {
  if (positions) return positions
  positions = new Map()
  const named = new Map<string, string>()
  const chess = new Chess()
  for (const [name, line] of OPENINGS) {
    chess.reset()
    let last = 'Partida'
    for (const san of line.split(' ')) {
      chess.move(san)
      const k = key(chess.fen())
      last = named.get(k) ?? last
      if (!positions.has(k)) positions.set(k, last)
    }
    const finalKey = key(chess.fen())
    named.set(finalKey, name)
    positions.set(finalKey, name)
  }
  return positions
}

export const isBookPosition = (fen: string) => book().has(key(fen))

/** Nombre de la última posición conocida de la partida. */
export function openingName(fens: string[]): string | null {
  for (let i = fens.length - 1; i >= 0; i--) {
    const name = book().get(key(fens[i]))
    if (name && name !== 'Partida') return name
  }
  return null
}

export interface OpeningGroup {
  name: string
  idea: string
  lines: { name: string; moves: string[] }[]
}

const GROUPS: { name: string; idea: string; test: (first: string, reply?: string) => boolean }[] = [
  { name: 'Abiertas', idea: 'Los dos peones de rey chocan y las piezas salen rápido.', test: (a, b) => a === 'e4' && b === 'e5' },
  { name: 'Siciliana', idea: 'Las negras desequilibran desde la primera jugada.', test: (a, b) => a === 'e4' && b === 'c5' },
  { name: 'Contra el peón de rey', idea: 'Respuestas sólidas o provocadoras a 1. e4.', test: (a) => a === 'e4' },
  { name: 'Peón de dama', idea: 'Lucha lenta por el centro, con el peón c como palanca.', test: (a, b) => a === 'd4' && (b === 'd5' || !b) },
  { name: 'Indias', idea: 'Las negras ceden el centro para atacarlo después.', test: (a) => a === 'd4' },
  { name: 'De flanco', idea: 'El centro se controla desde lejos.', test: () => true },
]

/** El repertorio ordenado para la sección Jugadas. */
export function openingGroups(): OpeningGroup[] {
  const groups = GROUPS.map(({ name, idea }) => ({ name, idea, lines: [] as OpeningGroup['lines'] }))
  const seen = new Set<string>()
  for (const [name, line] of OPENINGS) {
    // Un mismo sistema puede tener varios órdenes de jugadas; se enseña el primero.
    if (seen.has(name)) continue
    seen.add(name)
    const moves = line.split(' ')
    groups[GROUPS.findIndex((g) => g.test(moves[0], moves[1]))].lines.push({ name, moves })
  }
  return groups
}
