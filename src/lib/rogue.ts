import { MAX_ELO, MIN_ELO } from './bot.ts'

export type ChargeId = 'rewind' | 'warn' | 'hint' | 'intent'
export type Charges = Record<ChargeId, number>

// ---------- Mejoras permanentes ----------

export type UpgradeId = ChargeId | 'xray' | 'evalbar' | 'heart' | 'greed' | 'choice'
export interface Upgrade {
  id: UpgradeId
  name: string
  text: string
  icon: string
  base: number
  max: number
}

export const UPGRADES: Upgrade[] = [
  { id: 'rewind', name: 'Rebobinar', icon: '↺', base: 60, max: 5, text: 'Deshaz tu última jugada y la respuesta. También sirve si te acaban de dar mate. Un uso por nivel y partida.' },
  { id: 'warn', name: 'Sexto sentido', icon: '!', base: 80, max: 5, text: 'Te frena antes de cometer un error y te deja rectificar. Solo gasta uso cuando salta. Uno por nivel y partida.' },
  { id: 'hint', name: 'Pista', icon: '?', base: 100, max: 4, text: 'Señala la pieza que hay que mover; púlsala otra vez para ver adónde. La jugada soplada no da puntos.' },
  { id: 'intent', name: 'Telepatía', icon: '◉', base: 120, max: 3, text: 'Enseña lo que haría el rival si le tocara mover ahora.' },
  { id: 'xray', name: 'Rayos X', icon: '◎', base: 250, max: 1, text: 'Marca siempre las piezas que se pueden ganar, tuyas y del rival.' },
  { id: 'heart', name: 'Corazón extra', icon: '♥', base: 300, max: 2, text: 'Empiezas cada escalada con una vida más.' },
  { id: 'evalbar', name: 'Barra de evaluación', icon: '◧', base: 400, max: 1, text: 'Ves quién va ganando durante la partida.' },
  { id: 'greed', name: 'Codicia', icon: '+', base: 200, max: 5, text: 'Un 10 % más de puntos por nivel en todas las partidas.' },
  { id: 'choice', name: 'Buen ojo', icon: '4', base: 500, max: 1, text: 'Eliges entre cuatro reliquias en vez de tres.' },
]
export type Upgrades = Record<UpgradeId, number>
export const NO_UPGRADES = Object.fromEntries(UPGRADES.map((u) => [u.id, 0])) as Upgrades

/** Sube con el nivel de la mejora y con todo lo ya comprado, para que cada desbloqueo cueste más. */
export function upgradeCost(up: Upgrade, owned: Upgrades): number {
  const total = Object.values(owned).reduce((s, n) => s + n, 0)
  return Math.round((up.base * Math.pow(2, owned[up.id]) * (1 + 0.12 * total)) / 5) * 5
}

// ---------- Condiciones de partida ----------

export type ModId = 'elite' | 'blitz' | 'silence' | 'handicap' | 'maimed' | 'black' | 'boss'
export const MODS: Record<ModId, { name: string; text: string; points: number; elo: number }> = {
  boss: { name: 'Jefe', text: 'Juega 100 puntos por encima de su fila.', points: 2, elo: 100 },
  elite: { name: 'Élite', text: 'Juega 150 puntos por encima de su fila.', points: 1.5, elo: 150 },
  blitz: { name: 'Contrarreloj', text: 'Tienes cinco minutos para toda la partida.', points: 1.4, elo: 0 },
  silence: { name: 'Silencio', text: 'Tus ayudas no funcionan.', points: 1.6, elo: 0 },
  handicap: { name: 'Desventaja', text: 'Empiezas sin el caballo de dama.', points: 1.8, elo: 0 },
  maimed: { name: 'Mermado', text: 'El rival empieza sin el caballo de dama.', points: 0.6, elo: 0 },
  black: { name: 'De negras', text: 'El rival sale siempre.', points: 1.1, elo: 0 },
}

// ---------- Reliquias ----------

export type RelicId = 'spool' | 'lens' | 'bell' | 'mirror' | 'bandage' | 'purse' | 'poison' | 'fang' | 'spark' | 'ambush' | 'crystal'
export interface Relic {
  id: RelicId
  name: string
  icon: string
  text: string
  unique?: boolean
}
export const RELICS: Relic[] = [
  { id: 'spool', name: 'Bobina gastada', icon: '↺', text: 'Un rebobinado más en cada partida.' },
  { id: 'bell', name: 'Campanilla', icon: '!', text: 'Un aviso de error más en cada partida.' },
  { id: 'lens', name: 'Lente rota', icon: '?', text: 'Una pista más en cada partida.' },
  { id: 'mirror', name: 'Espejo turbio', icon: '◉', text: 'Una telepatía más en cada partida.' },
  { id: 'bandage', name: 'Vendaje', icon: '♥', text: 'Recuperas una vida ahora mismo.' },
  { id: 'purse', name: 'Bolsa sin fondo', icon: '+', text: 'Un 25 % más de puntos en lo que queda de escalada.' },
  { id: 'poison', name: 'Té sospechoso', icon: '▼', text: 'Todos los rivales pierden 60 puntos de ELO.' },
  { id: 'fang', name: 'Colmillo', icon: '♛', text: 'Capturar la dama te da un rebobinado.', unique: true },
  { id: 'spark', name: 'Chispa', icon: '!!', text: 'Cada jugada genial o brillante te da una pista.', unique: true },
  { id: 'ambush', name: 'Emboscada', icon: '♞', text: 'Tu próximo rival empieza sin el caballo de dama.' },
  { id: 'crystal', name: 'Bola de cristal', icon: '◧', text: 'Ves la barra de evaluación durante la escalada.', unique: true },
]
export const relicById = (id: RelicId) => RELICS.find((r) => r.id === id)!

// ---------- Escalada ----------

export const LAST_RANK = 8
export const BASE_LIVES = 3
export const RUN_COMPLETE_POINTS = 300

export interface Rival {
  name: string
  piece: 'p' | 'n' | 'b' | 'r' | 'q' | 'k'
  elo: number
  mods: ModId[]
}
export interface Run {
  rank: number
  lives: number
  baseElo: number
  relics: RelicId[]
  stage: 'choose' | 'playing' | 'relic' | 'won' | 'lost'
  options: Rival[]
  offers: RelicId[]
  earned: number
  /** Rivales vencidos, para pintar el camino recorrido. */
  path: { name: string; column: number }[]
  column: number
}

const NAMES: Record<Exclude<Rival['piece'], 'q' | 'k'>, string[]> = {
  p: ['Peón Paco', 'Peona Remedios', 'El Aislado', 'El Doblado', 'Peón de Torre', 'La Pasada'],
  n: ['Caballo Loco', 'La Saltacharcos', 'Jinete sin Prisa', 'Horquilla Herrera', 'El Caballo de Borde'],
  b: ['Alfil Malo', 'La Diagonal', 'Monseñor Fianchetto', 'El de Casillas Negras', 'Clavada Clara'],
  r: ['Torre Coja', 'La Séptima', 'Don Enroque', 'Columna Abierta', 'El Torreón'],
}
const BOSSES: Record<number, Rival[]> = {
  4: [
    { name: 'La Dama de Hierro', piece: 'q', elo: 0, mods: ['boss'] },
    { name: 'La Dama Envenenada', piece: 'q', elo: 0, mods: ['boss'] },
  ],
  8: [
    { name: 'El Rey Ahogado', piece: 'k', elo: 0, mods: ['boss'] },
    { name: 'El Rey en Jaque', piece: 'k', elo: 0, mods: ['boss'] },
  ],
}

type Rng = () => number
const pick = <T>(items: readonly T[], rng: Rng) => items[Math.floor(rng() * items.length)]

export const rankElo = (baseElo: number, rank: number) => baseElo + (rank - 1) * 60

export function rivalOptions(baseElo: number, rank: number, relics: RelicId[], rng: Rng = Math.random): Rival[] {
  const poison = relics.filter((r) => r === 'poison').length * 60
  const withElo = (r: Rival): Rival => {
    const elo = rankElo(baseElo, rank) - poison + r.mods.reduce((s, m) => s + MODS[m].elo, 0)
    return { ...r, elo: Math.min(MAX_ELO, Math.max(MIN_ELO, Math.round(elo / 10) * 10)) }
  }
  if (BOSSES[rank]) return [withElo(pick(BOSSES[rank], rng))]

  const pieces = rank < 3 ? (['p', 'n'] as const) : rank < 6 ? (['n', 'b'] as const) : (['b', 'r'] as const)
  // Siempre hay un camino tranquilo y otro con riesgo y más recompensa.
  const calm = pick<ModId[]>([[], [], ['black'], ['maimed']], rng)
  const risky = pick<ModId[]>([['elite'], ['blitz'], ['silence'], ['handicap']], rng)
  const first = pick(NAMES[pieces[0]], rng)
  const options = [
    withElo({ name: first, piece: pieces[0], elo: 0, mods: calm }),
    withElo({ name: pick(NAMES[pieces[1]], rng), piece: pieces[1], elo: 0, mods: risky }),
  ]
  return rng() < 0.5 ? options : options.reverse()
}

export function relicOffers(run: Pick<Run, 'relics'>, count: number, rng: Rng = Math.random): RelicId[] {
  const pool = RELICS.filter((r) => !(r.unique && run.relics.includes(r.id))).map((r) => r.id)
  const out: RelicId[] = []
  while (out.length < count && pool.length) out.push(...pool.splice(Math.floor(rng() * pool.length), 1))
  return out
}

export function newRun(baseElo: number, upgrades: Upgrades, rng: Rng = Math.random): Run {
  return {
    rank: 1,
    lives: BASE_LIVES + upgrades.heart,
    baseElo,
    relics: [],
    stage: 'choose',
    options: rivalOptions(baseElo, 1, [], rng),
    offers: [],
    earned: 0,
    path: [],
    column: 0,
  }
}

export function advanceRun(run: Run, outcome: 'win' | 'loss' | 'draw', earned: number, offers: number, rng: Rng = Math.random): Run {
  const next = { ...run, earned: run.earned + earned }
  if (outcome === 'draw') return { ...next, stage: 'choose', options: rivalOptions(run.baseElo, run.rank, run.relics, rng) }
  if (outcome === 'loss') {
    const lives = run.lives - 1
    if (lives <= 0) return { ...next, lives, stage: 'lost' }
    return { ...next, lives, stage: 'choose', options: rivalOptions(run.baseElo, run.rank, run.relics, rng) }
  }
  const path = [...run.path, { name: run.options[run.column].name, column: run.column }]
  if (run.rank === LAST_RANK) return { ...next, path, stage: 'won' }
  return { ...next, path, stage: 'relic', offers: relicOffers(run, offers, rng) }
}

export function takeRelic(run: Run, relic: RelicId, rng: Rng = Math.random): Run {
  const relics = relic === 'bandage' ? run.relics : [...run.relics, relic]
  const rank = run.rank + 1
  return {
    ...run,
    relics,
    rank,
    lives: run.lives + (relic === 'bandage' ? 1 : 0),
    stage: 'choose',
    offers: [],
    options: rivalOptions(run.baseElo, rank, relics, rng),
  }
}

export function gameCharges(upgrades: Upgrades, relics: RelicId[], mods: ModId[]): Charges {
  if (mods.includes('silence')) return { rewind: 0, warn: 0, hint: 0, intent: 0 }
  const count = (id: RelicId) => relics.filter((r) => r === id).length
  return {
    rewind: upgrades.rewind + count('spool'),
    warn: upgrades.warn + count('bell'),
    hint: upgrades.hint + count('lens'),
    intent: upgrades.intent + count('mirror'),
  }
}

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

export function startFen(mods: ModId[], player: 'w' | 'b'): string {
  let [black, ...rest] = START_FEN.split('/')
  let white = rest.pop()!
  const remove = (color: 'w' | 'b') => {
    if (color === 'w') white = white.replace('RN', 'R1')
    else black = black.replace('rn', 'r1')
  }
  if (mods.includes('handicap')) remove(player)
  if (mods.includes('maimed')) remove(player === 'w' ? 'b' : 'w')
  return [black, ...rest, white].join('/')
}

// ---------- Tableros ----------

export interface Theme {
  id: string
  name: string
  light: string
  dark: string
  cost: number
}
export const THEMES: Theme[] = [
  { id: 'club', name: 'Club', light: '#ebecd0', dark: '#739552', cost: 0 },
  { id: 'nogal', name: 'Nogal', light: '#edd6b0', dark: '#b88762', cost: 120 },
  { id: 'glaciar', name: 'Glaciar', light: '#eceff3', dark: '#6f8fb0', cost: 250 },
  { id: 'ciruela', name: 'Ciruela', light: '#efe6f2', dark: '#8a6fa6', cost: 400 },
  { id: 'coral', name: 'Coral', light: '#f6e3d3', dark: '#cf7a6b', cost: 600 },
]
