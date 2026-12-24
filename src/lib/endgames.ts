export interface EndgameDrill {
  id: string
  name: string
  level: 'Básico' | 'Intermedio' | 'Avanzado'
  goal: string
  fen: string
  color: 'w' | 'b'
  elo: number
}

export const ENDGAMES: readonly EndgameDrill[] = [
  {
    id: 'mate_two_rooks',
    name: 'Escalera con dos torres',
    level: 'Básico',
    goal: 'Empuja al rey enemigo hasta el borde alternando tus torres.',
    fen: '4k3/8/8/8/8/8/R7/1R4K1 w - - 0 1',
    color: 'w',
    elo: 900,
  },
  {
    id: 'mate_queen',
    name: 'Mate con dama y rey',
    level: 'Básico',
    goal: 'Encierra al rey rival con la dama sin ahogarlo y acerca tu rey.',
    fen: '8/8/8/4k3/8/8/8/3Q2K1 w - - 0 1',
    color: 'w',
    elo: 1000,
  },
  {
    id: 'mate_rook',
    name: 'Mate con torre y rey',
    level: 'Básico',
    goal: 'Usa la oposición para cortar filas y dar mate en el borde.',
    fen: '8/8/8/3k4/8/8/8/R3K3 w - - 0 1',
    color: 'w',
    elo: 1100,
  },
  {
    id: 'opposition_pawn',
    name: 'Oposición y coronación',
    level: 'Intermedio',
    goal: 'Gana la oposición con tu rey delante del peón para coronar.',
    fen: '4k3/8/8/4K3/4P3/8/8/8 w - - 0 1',
    color: 'w',
    elo: 1300,
  },
  {
    id: 'rule_of_square',
    name: 'Regla del cuadrado',
    level: 'Intermedio',
    goal: 'Avanza tu peón libre antes de que el rey rival entre en su cuadrado.',
    fen: '8/8/8/P7/8/7k/8/4K3 w - - 0 1',
    color: 'w',
    elo: 1200,
  },
  {
    id: 'lucena',
    name: 'Posición de Lucena',
    level: 'Avanzado',
    goal: 'Construye el puente con la torre para liberar a tu rey y coronar.',
    fen: '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1',
    color: 'w',
    elo: 1600,
  },
  {
    id: 'philidor_defense',
    name: 'Defensa Philidor (tablas)',
    level: 'Avanzado',
    goal: 'Mantén la torre en la 3.ª fila y pasa a jaques por detrás al avanzar el peón.',
    fen: '3k4/R7/8/4PK2/8/8/8/4r3 b - - 0 1',
    color: 'b',
    elo: 1600,
  },
  {
    id: 'mate_two_bishops',
    name: 'Mate con dos alfiles',
    level: 'Avanzado',
    goal: 'Coordina ambos alfiles en diagonales vecinas para llevar al rey a una esquina.',
    fen: '8/8/8/4k3/8/8/8/2B1KB2 w - - 0 1',
    color: 'w',
    elo: 1500,
  },
]
