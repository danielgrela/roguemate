import type { IconName } from '../components/Icon.tsx'
import { MAX_ELO, MIN_ELO, PERSONALITY_LIST, type PersonalityId } from './bot.ts'
import { randomRivalName } from './rivals.ts'

export type ChargeId = 'rewind' | 'warn' | 'hint' | 'intent' | 'oracle' | 'hourglass' | 'blunder' | 'brilliant'
export type Charges = Record<ChargeId, number>

export const ZERO_CHARGES: Charges = {
  rewind: 0,
  warn: 0,
  hint: 0,
  intent: 0,
  oracle: 0,
  hourglass: 0,
  blunder: 0,
  brilliant: 0,
}

export const TIME_CONTROLS = [
  { id: 'blitz3', label: 'Blitz 3+2', minutes: 3, increment: 2 },
  { id: 'blitz5', label: 'Blitz 5', minutes: 5, increment: 0 },
  { id: 'rapid10', label: 'Rápida 10', minutes: 10, increment: 0 },
  { id: 'classic15', label: 'Clásica 15+10', minutes: 15, increment: 10 },
  { id: 'none', label: 'Sin reloj', minutes: 0, increment: 0 },
] as const

export type TimeControlId = (typeof TIME_CONTROLS)[number]['id']
export const TIME_CONTROL_IDS: readonly TimeControlId[] = TIME_CONTROLS.map((tc) => tc.id)
export const DEFAULT_TIME_CONTROL: TimeControlId = 'rapid10'

export function timeControlById(id: TimeControlId) {
  return TIME_CONTROLS.find((tc) => tc.id === id) ?? TIME_CONTROLS[2]
}

/** «en Rápida 10» o «sin reloj», para encajar el ritmo en una frase. */
export const atPace = (id: TimeControlId) => (id === 'none' ? 'sin reloj' : `en ${timeControlById(id).label}`)

export function timeControlForClock(minutes: number, increment: number): TimeControlId {
  const match = TIME_CONTROLS.find((tc) => tc.minutes === minutes && tc.increment === increment)
  if (match) return match.id
  if (minutes <= 0) return 'none'
  if (minutes <= 3) return 'blitz3'
  if (minutes <= 5) return 'blitz5'
  if (minutes <= 10) return 'rapid10'
  return 'classic15'
}

// ---------- Mejoras permanentes ----------

export type UpgradeCategory = 'loadout' | 'meta'
export const MAX_EQUIPPED = 3

export type UpgradeId = ChargeId | 'xray' | 'evalbar' | 'verdict' | 'heart' | 'greed' | 'choice'
export interface Upgrade {
  id: UpgradeId
  category: UpgradeCategory
  name: string
  text: string
  icon: IconName
  base: number
  max: number
  /** Indica si cada nivel suma +1 uso en partida. */
  isCharge?: boolean
}

export const UPGRADES: Upgrade[] = [
  { id: 'rewind', category: 'loadout', name: 'Rebobinar', icon: 'rewind', base: 60, max: 5, isCharge: true, text: 'Deshace tu última jugada.' },
  { id: 'warn', category: 'loadout', name: 'Sexto sentido', icon: 'alert', base: 80, max: 5, isCharge: true, text: 'Avisa antes de un error.' },
  { id: 'hint', category: 'loadout', name: 'Pista', icon: 'bulb', base: 100, max: 4, isCharge: true, text: 'Señala pieza y destino.' },
  { id: 'intent', category: 'loadout', name: 'Telepatía', icon: 'eye', base: 120, max: 3, isCharge: true, text: 'Muestra la amenaza rival.' },
  { id: 'oracle', category: 'loadout', name: 'Oráculo', icon: 'star', base: 220, max: 3, isCharge: true, text: 'Señala la mejor jugada.' },
  { id: 'hourglass', category: 'loadout', name: 'Reloj de arena', icon: 'clock', base: 140, max: 4, isCharge: true, text: '+60 s en tu reloj.' },
  { id: 'blunder', category: 'loadout', name: 'Despiste', icon: 'down', base: 180, max: 3, isCharge: true, text: 'El rival falla su siguiente jugada.' },
  { id: 'brilliant', category: 'loadout', name: 'Destello', icon: 'gem', base: 900, max: 1, isCharge: true, text: 'Avisa y señala jugadas brillantes.' },
  { id: 'xray', category: 'loadout', name: 'Rayos X', icon: 'target', base: 250, max: 1, text: 'Marca piezas colgadas.' },
  { id: 'evalbar', category: 'meta', name: 'Balanza', icon: 'scale', base: 400, max: 1, text: 'Barra de evaluación en vivo.' },
  { id: 'verdict', category: 'meta', name: 'Veredicto', icon: 'check', base: 300, max: 1, text: 'Valora tus jugadas durante la partida.' },
  { id: 'heart', category: 'meta', name: 'Corazón', icon: 'heart', base: 300, max: 2, text: '+1 vida en Escalada y Roguelike.' },
  { id: 'greed', category: 'meta', name: 'Codicia', icon: 'plus', base: 200, max: 5, text: '+10 % fichas siempre.' },
  { id: 'choice', category: 'meta', name: 'Buen ojo', icon: 'gem', base: 500, max: 1, text: '4 opciones en lugar de 3.' },
]
export const LOADOUT_UPGRADE_IDS: UpgradeId[] = UPGRADES.filter((u) => u.category === 'loadout').map((u) => u.id)
export const isLoadoutUpgrade = (id: UpgradeId): boolean => LOADOUT_UPGRADE_IDS.includes(id)
export type Upgrades = Record<UpgradeId, number>
export const NO_UPGRADES = Object.fromEntries(UPGRADES.map((u) => [u.id, 0])) as Upgrades
export function defaultEquipped(upgrades: Upgrades): UpgradeId[] {
  return LOADOUT_UPGRADE_IDS.filter((id) => upgrades[id] > 0).slice(0, MAX_EQUIPPED)
}
export function sanitizeEquipped(equipped: readonly UpgradeId[] | undefined, upgrades: Upgrades): UpgradeId[] {
  if (!Array.isArray(equipped)) return defaultEquipped(upgrades)
  const seen = new Set<UpgradeId>()
  const out: UpgradeId[] = []
  for (const id of equipped as readonly UpgradeId[]) {
    if (out.length >= MAX_EQUIPPED) break
    if (isLoadoutUpgrade(id) && upgrades[id] > 0 && !seen.has(id)) {
      seen.add(id)
      out.push(id)
    }
  }
  return out
}

/** Sube con el nivel de la mejora y con todo lo ya comprado, para que cada desbloqueo cueste más. */
export function upgradeCost(up: Upgrade, owned: Upgrades): number {
  const total = Object.values(owned).reduce((s, n) => s + n, 0)
  return Math.round((up.base * Math.pow(2, owned[up.id]) * (1 + 0.12 * total)) / 5) * 5
}

// ---------- Condiciones de partida ----------

export type ModId = 'elite' | 'blitz' | 'silence' | 'handicap' | 'maimed' | 'black' | 'boss'
export const MODS: Record<ModId, { name: string; text: string; points: number; elo: number }> = {
  boss: { name: 'Jefe', text: 'Más fuerte que el resto.', points: 2, elo: 100 },
  elite: { name: 'Élite', text: 'Bastante más fuerte de lo normal.', points: 1.5, elo: 150 },
  blitz: { name: 'Contrarreloj', text: 'Tienes cinco minutos en total.', points: 1.4, elo: 0 },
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
  icon: IconName
  text: string
  unique?: boolean
}
export const RELICS: Relic[] = [
  { id: 'spool', name: 'Bobina gastada', icon: 'rewind', text: '+1 Rebobinar por partida.' },
  { id: 'bell', name: 'Campanilla', icon: 'alert', text: '+1 Aviso por partida.' },
  { id: 'lens', name: 'Lente rota', icon: 'bulb', text: '+1 Pista por partida.' },
  { id: 'mirror', name: 'Espejo turbio', icon: 'eye', text: '+1 Telepatía por partida.' },
  { id: 'bandage', name: 'Vendaje', icon: 'heart', text: '+1 vida.' },
  { id: 'purse', name: 'Bolsa sin fondo', icon: 'plus', text: '+25 % fichas en la escalada.' },
  { id: 'poison', name: 'Té sospechoso', icon: 'down', text: '-60 ELO a todos los rivales.' },
  { id: 'fang', name: 'Colmillo', icon: 'crown', text: 'Capturar dama da +1 Rebobinar.', unique: true },
  { id: 'spark', name: 'Chispa', icon: 'star', text: 'Genial o brillante da +1 Pista.', unique: true },
  { id: 'ambush', name: 'Emboscada', icon: 'bolt', text: 'Siguiente rival sin caballo de dama.' },
  { id: 'crystal', name: 'Bola de cristal', icon: 'scale', text: 'Balanza toda la escalada.', unique: true },
]
export const relicById = (id: RelicId) => RELICS.find((r) => r.id === id)!

// ---------- Escalada ----------

export const LAST_RANK = 8
export const BASE_LIVES = 3
export const RUN_COMPLETE_POINTS = 300

export type BossRuleId = 'time_thief' | 'no_castle' | 'white_first' | 'london_master'

export const BOSS_RULES: Record<BossRuleId, { name: string; text: string }> = {
  time_thief: { name: 'Ladrón de tiempo', text: 'Cada jaque rival te roba 10 s del reloj.' },
  no_castle: { name: 'Sin enroque', text: 'Nadie puede enrocar en esta partida.' },
  white_first: { name: 'Iniciativa blanca', text: 'El jefe siempre sale con blancas.' },
  london_master: { name: 'Furia táctica', text: 'Juega líneas agudas desde la jugada 1.' },
}

export const BOSS_RULE_LIST: readonly BossRuleId[] = Object.keys(BOSS_RULES) as BossRuleId[]

export interface Rival {
  name: string
  piece: 'p' | 'n' | 'b' | 'r' | 'q' | 'k'
  elo: number
  mods: ModId[]
  personality?: PersonalityId
  bossRule?: BossRuleId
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

const BOSS_PIECES: Record<number, Rival['piece']> = {
  4: 'q',
  8: 'k',
}

type Rng = () => number
const pick = <T>(items: readonly T[], rng: Rng) => items[Math.floor(rng() * items.length)]

export const rankElo = (baseElo: number, rank: number) => baseElo + (rank - 1) * 60

export function rivalOptions(baseElo: number, rank: number, relics: RelicId[], rng: Rng = Math.random): Rival[] {
  const poison = relics.filter((r) => r === 'poison').length * 60
  const build = (piece: Rival['piece'], mods: ModId[], exclude: readonly string[] = []): Rival => {
    const raw = rankElo(baseElo, rank) - poison + mods.reduce((s, m) => s + MODS[m].elo, 0)
    const elo = Math.min(MAX_ELO, Math.max(MIN_ELO, Math.round(raw / 10) * 10))
    return {
      name: randomRivalName(elo, rng, exclude),
      piece,
      elo,
      mods,
      personality: pick(PERSONALITY_LIST, rng),
    }
  }
  if (BOSS_PIECES[rank]) {
    const boss = build(BOSS_PIECES[rank], ['boss'])
    const bossRule = pick(BOSS_RULE_LIST, rng)
    return [{ ...boss, bossRule, personality: bossRule === 'london_master' ? 'aggressive' : boss.personality }]
  }

  const pieces = rank < 3 ? (['p', 'n'] as const) : rank < 6 ? (['n', 'b'] as const) : (['b', 'r'] as const)
  // Siempre hay un camino tranquilo y otro con riesgo y más recompensa.
  const calm = pick<ModId[]>([[], [], ['black'], ['maimed']], rng)
  const risky = pick<ModId[]>([['elite'], ['blitz'], ['silence'], ['handicap']], rng)
  const first = build(pieces[0], calm)
  const second = build(pieces[1], risky, [first.name])
  const options = [first, second]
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

export function gameCharges(
  upgrades: Upgrades,
  relics: RelicId[],
  mods: ModId[],
  equipped: readonly UpgradeId[] = LOADOUT_UPGRADE_IDS,
): Charges {
  if (mods.includes('silence')) return { ...ZERO_CHARGES }
  const count = (id: RelicId) => relics.filter((r) => r === id).length
  const level = (id: ChargeId) => (equipped.includes(id) ? upgrades[id] : 0)
  return {
    rewind: level('rewind') + count('spool'),
    warn: level('warn') + count('bell'),
    hint: level('hint') + count('lens'),
    intent: level('intent') + count('mirror'),
    oracle: level('oracle'),
    hourglass: level('hourglass'),
    blunder: level('blunder'),
    brilliant: level('brilliant'),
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
  { id: 'club', name: 'Club', light: '#eef3ea', dark: '#6fa695', cost: 0 },
  { id: 'nogal', name: 'Nogal', light: '#f3e3cb', dark: '#c2946b', cost: 120 },
  { id: 'glaciar', name: 'Glaciar', light: '#eaf1f7', dark: '#7d9fc4', cost: 250 },
  { id: 'ciruela', name: 'Ciruela', light: '#f1eaf6', dark: '#9d86be', cost: 400 },
  { id: 'coral', name: 'Coral', light: '#fbeae0', dark: '#e08e7b', cost: 600 },
]
