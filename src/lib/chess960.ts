/**
 * Generador estándar de Chess960 (Fischer Random, numeración Scharnagl 0–959)
 * y banco de escenarios tácticos "Salva la posición".
 */

export function chess960BackRank(index?: number): string {
  const n = index === undefined
    ? Math.floor(Math.random() * 960)
    : ((Math.floor(index) % 960) + 960) % 960

  const rank: (string | null)[] = Array(8).fill(null)

  // 1. Alfil en casilla oscura (índices impares 1, 3, 5, 7)
  const b1 = n % 4
  let q = Math.floor(n / 4)
  rank[b1 * 2 + 1] = 'b'

  // 2. Alfil en casilla clara (índices pares 0, 2, 4, 6)
  const b2 = q % 4
  q = Math.floor(q / 4)
  rank[b2 * 2] = 'b'

  // 3. Dama en una de las 6 casillas vacías
  const queenPos = q % 6
  q = Math.floor(q / 6)
  const emptyForQueen = rank.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0)
  rank[emptyForQueen[queenPos]] = 'q'

  // 4. Dos caballos en las 5 casillas vacías (10 combinaciones)
  const KNIGHT_PAIRS: [number, number][] = [
    [0, 1], [0, 2], [0, 3], [0, 4],
    [1, 2], [1, 3], [1, 4],
    [2, 3], [2, 4],
    [3, 4],
  ]
  const [n1, n2] = KNIGHT_PAIRS[q % 10]
  const emptyForKnights = rank.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0)
  rank[emptyForKnights[n1]] = 'n'
  rank[emptyForKnights[n2]] = 'n'

  // 5. Las 3 casillas restantes son Torre - Rey - Torre
  const rest = rank.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0)
  rank[rest[0]] = 'r'
  rank[rest[1]] = 'k'
  rank[rest[2]] = 'r'

  return rank.join('')
}

/**
 * Devuelve una FEN legal de Chess960 compatible con chess.js y Stockfish estándar.
 * Si el rey y las torres coinciden con e1/a1/h1 se conserva el enroque clásico; si no, `-`.
 */
export function chess960Fen(index?: number): { fen: string; id: number } {
  const id = index === undefined
    ? Math.floor(Math.random() * 960)
    : ((Math.floor(index) % 960) + 960) % 960
  const black = chess960BackRank(id)
  const white = black.toUpperCase()
  const classicCastle = black[0] === 'r' && black[4] === 'k' && black[7] === 'r' ? 'KQkq' : '-'
  return {
    id,
    fen: `${black}/pppppppp/8/8/8/8/PPPPPPPP/${white} w ${classicCastle} - 0 1`,
  }
}

export interface SaveScenario {
  id: string
  name: string
  text: string
  color: 'w' | 'b'
  elo: number
  fen: string
}

/**
 * Posiciones de "Salva la posición". El jugador está peor o bajo ataque, pero se sostiene con buen juego:
 * a profundidad 20 o más, Stockfish las valora entre −1 y 0 para su bando. Comprobarlo al cambiar una FEN.
 */
export const SAVE_SCENARIOS: SaveScenario[] = [
  {
    id: 'save-backrank',
    name: 'Torre contra presión',
    text: 'Con dos peones de menos, frena el pasado de e3 y aguanta el final de torres.',
    color: 'w',
    elo: 1100,
    fen: '8/5pk1/6p1/7p/1r5P/4p1P1/4K3/R7 w - - 0 1',
  },
  {
    id: 'save-exchange',
    name: 'Calidad de menos',
    text: 'Tienes alfil y dos peones por una torre. Aguanta y coordina.',
    color: 'w',
    elo: 1200,
    fen: '4r1k1/5pp1/7p/3p4/3P4/2PB1P2/1P4PP/6K1 w - - 0 1',
  },
  {
    id: 'save-attack',
    name: 'Rey bajo fuego',
    text: 'Tienes un peón de más, pero la dama y los alfiles rivales apuntan a tu rey. Resiste.',
    color: 'w',
    elo: 1300,
    fen: 'r1b2rk1/5ppp/p1pb4/1p1n4/3P4/1BP3Pq/PP3P1P/RNBQR1K1 w - - 0 1',
  },
  {
    id: 'save-knight',
    name: 'Fortaleza de caballo',
    text: 'Con negras, frena dos peones pasados y unidos con tu caballo.',
    color: 'b',
    elo: 1150,
    fen: '6k1/5pp1/2P4p/1P2n3/8/8/6PP/5K2 b - - 0 1',
  },
]
