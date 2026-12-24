export interface TacticPuzzle {
  id: string
  theme: string
  fen: string
  best: string
}

/** Banco táctico offline para el modo Racha 3 min (complementa los errores propios del jugador). */
export const BUILTIN_TACTICS: readonly TacticPuzzle[] = [
  { id: 'tac-1', theme: 'Mate del pasillo', fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', best: 'd1d8' },
  { id: 'tac-2', theme: 'Mate en 1 con dama', fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', best: 'h5f7' },
  { id: 'tac-3', theme: 'Horquilla de caballo', fen: 'r3k3/8/8/3N4/8/8/8/4K3 w q - 0 1', best: 'd5c7' },
  { id: 'tac-4', theme: 'Clavada a la dama', fen: '4k3/8/3q4/8/8/8/8/3RK3 w - - 0 1', best: 'd1d6' },
  { id: 'tac-5', theme: 'Mate de la coz', fen: '6rk/5Npp/8/8/8/8/8/6K1 w - - 0 1', best: 'f7h6' },
  { id: 'tac-6', theme: 'Ataque doble de dama', fen: 'r3k2r/ppp2ppp/8/8/8/8/PPP2PPP/3QK2R w Kkq - 0 1', best: 'd1e2' },
  { id: 'tac-7', theme: 'Coronación con jaque', fen: '3k4/4P3/4K3/8/8/8/8/8 w - - 0 1', best: 'e7e8q' },
  { id: 'tac-8', theme: 'Mate con torre y alfil', fen: '7k/5B1p/6p1/8/8/8/8/4R1K1 w - - 0 1', best: 'e1e8' },
  { id: 'tac-9', theme: 'Pieza colgada en e5', fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', best: 'f3e5' },
  { id: 'tac-10', theme: 'Mate con negras en f2', fen: 'rnb1k1nr/pppp1ppp/8/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 0 4', best: 'c5f2' },
  { id: 'tac-11', theme: 'Rayos X con torre', fen: '4k3/4r3/8/8/8/8/4R3/4K3 w - - 0 1', best: 'e2e7' },
  { id: 'tac-12', theme: 'Mate del beso de la muerte', fen: '5k2/8/5K2/8/8/8/4Q3/8 w - - 0 1', best: 'e2e7' },
  { id: 'tac-13', theme: 'Doble de caballo real', fen: '4k3/8/5q2/8/4N3/8/8/4K3 w - - 0 1', best: 'e4f6' },
  { id: 'tac-14', theme: 'Mate en h7', fen: 'r1bq1rk1/ppp2ppp/2n5/3p4/3P4/2NB1N2/PPP2PPP/R2Q1RK1 w - - 0 1', best: 'd3h7' },
  { id: 'tac-15', theme: 'Captura de torre gratis', fen: 'r3k3/8/8/8/8/5B2/8/4K3 w q - 0 1', best: 'f3a8' },
  { id: 'tac-16', theme: 'Mate en 1 con torre', fen: '5rk1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', best: 'a1a8' },
]
