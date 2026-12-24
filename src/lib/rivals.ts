import type { PieceSymbol } from 'chess.js'
import { MAX_ELO } from './bot.ts'

export interface RivalTier {
  upTo: number
  piece: PieceSymbol
  names: readonly string[]
}

export const RIVAL_TIERS: readonly RivalTier[] = [
  {
    upTo: 599,
    piece: 'p',
    names: [
      'Joven aprendiz',
      'Jugador casual',
      'Sobrino con tableta',
      'Peón desorientado',
      'Gato sobre el tablero',
      'Turista del ajedrez',
      'Rey sin enroque',
      'El que mueve el caballo en Z',
    ],
  },
  {
    upTo: 949,
    piece: 'p',
    names: [
      'Abuela Competitiva',
      'Tío del pueblo',
      'Maestro del mate pastor',
      'Señor del banco del parque',
      'Coleccionista de peones',
      'El que solo saca la dama',
      'Vecino del 4.º B',
      'Café con leche y gambito',
    ],
  },
  {
    upTo: 1299,
    piece: 'n',
    names: [
      'Adicto al Blitz',
      'Teórico de YouTube',
      'El del Sistema Londres',
      'Caballo Loco',
      'Cazador de horquillas',
      'Rival con lag mental',
      'Enroque a última hora',
      'Rey del pre-move',
    ],
  },
  {
    upTo: 1649,
    piece: 'b',
    names: [
      'Presidente del club',
      'Don Fianchetto',
      'Alfil de las sombras',
      'Táctico de madrugada',
      'Profesor de recreo',
      'Gambito dudoso',
      'El de las tablas por repetición',
      'Maestro del reloj',
    ],
  },
  {
    upTo: 2049,
    piece: 'r',
    names: [
      'Mikhail Tal-cual',
      'Gari Casparró',
      'José Raúl Capablanco',
      'Anatoli Kárpof',
      'La Dama de Hierro',
      'Veterano invicto',
      'Calculador silencioso',
      'El Inquisidor del Final',
    ],
  },
  {
    upTo: 2599,
    piece: 'q',
    names: [
      'Carlus Magsen',
      'Bob Fisher',
      'Hikaru Nakamuro',
      'Viswanathan Ananás',
      'Fabián Caruano',
      'Ding Lirio',
      'Judit Polgár-ica',
      'El Rey del Reloj',
    ],
  },
  {
    upTo: MAX_ELO,
    piece: 'k',
    names: [
      'Carlus Magsen (Modo Siesta)',
      'Bob Fisher Prime',
      'Stockpez 9000',
      'Tostadora de 3000 ELO',
      'AlfaCero de hacendado',
      'Deep Azulillo',
      'Superordenador del sótano',
    ],
  },
]

export function rivalTierForElo(elo: number): RivalTier {
  return RIVAL_TIERS.find((t) => elo <= t.upTo) ?? RIVAL_TIERS[RIVAL_TIERS.length - 1]
}

export function randomRivalName(
  elo: number,
  rng: () => number = Math.random,
  exclude: readonly string[] = [],
): string {
  const tier = rivalTierForElo(elo)
  const pool = tier.names.filter((n) => !exclude.includes(n))
  const list = pool.length ? pool : tier.names
  return list[Math.floor(rng() * list.length)]
}

export type RivalEvent = 'start' | 'check' | 'blunder' | 'win' | 'loss'

const RIVAL_QUOTES: Record<RivalEvent, readonly string[]> = {
  start: [
    '«Suerte, la vas a necesitar.»',
    '«Prometo no mirar el libro… mucho.»',
    '«Hoy vengo inspirado.»',
    '«A ver qué apertura te sabes.»',
    '«Calentando los caballos.»',
  ],
  check: [
    '«¡Jaque! Cuida ese rey.»',
    '«Toc, toc… ¿hay alguien en casa?»',
    '«Esa diagonal estaba abierta.»',
    '«¡Ojo con la corona!»',
  ],
  blunder: [
    '«Mmm… ¿seguro que querías hacer eso?»',
    '«Gracias por el regalo.»',
    '«Eso me suena a despiste.»',
    '«Interesante sacrificio… creo.»',
  ],
  win: [
    '«Bien jugado, me has pillado.»',
    '«Revancha cuando quieras.»',
    '«¡Qué buena partida!»',
  ],
  loss: [
    '«Hoy no era tu día.»',
    '«¡Otra y empatamos!»',
    '«Ese final estaba calculado.»',
  ],
}

export function rivalQuote(event: RivalEvent, rng: () => number = Math.random): string {
  const list = RIVAL_QUOTES[event]
  return list[Math.floor(rng() * list.length)]
}
