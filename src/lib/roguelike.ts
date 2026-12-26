import { Chess, type Color, type Move, type PieceSymbol } from 'chess.js'
import { MAX_ELO, MIN_ELO, PERSONALITY_LIST } from './bot.ts'
import { randomRivalName } from './rivals.ts'
import { BOSS_RULE_LIST, START_FEN, ZERO_CHARGES, type ChargeId, type Charges, type Rival, type Upgrades } from './rogue.ts'
import {
  ROGUE_ITEMS,
  type MissionCheck,
  type RogueEffect,
  type RogueItem,
  type RogueItemId,
  type RogueMission,
  type RogueQuality,
  type RogueScope,
  type RogueTag,
} from './rogueCatalog.ts'
import type { BoardPowerKind, PieceStatus } from './boardPowers.ts'
import { applyMods, freezePieces, type BoardMod } from './rogueEffects.ts'

export { ROGUE_ITEMS }
export type { MissionCheck, RogueEffect, RogueItem, RogueItemId, RogueMission, RogueQuality, RogueScope, RogueTag }

export const QUALITY_INFO: Record<RogueQuality, { tag: string; weight: number; color: string }> = {
  0: { tag: 'Q0', weight: 45, color: '#6b7796' },
  1: { tag: 'Q1', weight: 30, color: '#37706f' },
  2: { tag: 'Q2', weight: 16, color: '#3b78b8' },
  3: { tag: 'Q3', weight: 7, color: '#8a52b5' },
  4: { tag: 'Q4', weight: 2, color: '#d94a35' },
}

export const QUALITY_WEIGHTS: Record<RogueQuality, number> = {
  0: QUALITY_INFO[0].weight,
  1: QUALITY_INFO[1].weight,
  2: QUALITY_INFO[2].weight,
  3: QUALITY_INFO[3].weight,
  4: QUALITY_INFO[4].weight,
}

export const QUALITIES: RogueQuality[] = [0, 1, 2, 3, 4]

const ITEM_MAP = new Map<RogueItemId, RogueItem>(ROGUE_ITEMS.map((item) => [item.id, item]))

export const DEFAULT_UNLOCKED_ROGUE_ITEMS: RogueItemId[] = ROGUE_ITEMS.filter((i) => i.unlockedByDefault).map((i) => i.id)
export const rogueItemById = (id: RogueItemId): RogueItem => ITEM_MAP.get(id) ?? ROGUE_ITEMS[0]

export function sanitizeUnlockedRogueItems(ids: readonly RogueItemId[] | undefined): RogueItemId[] {
  const out = new Set<RogueItemId>(DEFAULT_UNLOCKED_ROGUE_ITEMS)
  if (Array.isArray(ids)) {
    for (const id of ids) {
      if (ITEM_MAP.has(id)) out.add(id)
    }
  }
  return Array.from(out)
}

/** Comprueba qué cartas de apertura se desbloquean al alcanzar un nombre de apertura en partida. */
export function matchOpeningMissions(opening: string | null, alreadyUnlocked: readonly RogueItemId[]): RogueItemId[] {
  if (!opening) return []
  const lower = opening.toLowerCase()
  const out: RogueItemId[] = []
  for (const item of ROGUE_ITEMS) {
    if (alreadyUnlocked.includes(item.id)) continue
    if (item.mission?.check.type === 'opening' && lower.includes(item.mission.check.match.toLowerCase())) {
      out.push(item.id)
    }
  }
  return out
}

/** Devuelve el ítem cuya misión corresponde a una apertura dada (para destacarlo en Jugadas). */
export function missionForOpening(openingName: string, alreadyUnlocked: readonly RogueItemId[]): RogueItem | undefined {
  const lower = openingName.toLowerCase()
  // Priorizamos coincidencia exacta con el parámetro, y luego por prefijo/subcadena.
  return (
    ROGUE_ITEMS.find(
      (item) =>
        !alreadyUnlocked.includes(item.id) &&
        item.mission?.check.type === 'opening' &&
        item.mission.param?.toLowerCase() === lower,
    ) ??
    ROGUE_ITEMS.find(
      (item) =>
        !alreadyUnlocked.includes(item.id) &&
        item.mission?.check.type === 'opening' &&
        lower.includes(item.mission.check.match.toLowerCase()),
    )
  )
}

// ---------- Evaluadores unificados de misiones ----------

const CENTER_SQUARES = new Set(['d4', 'e4', 'd5', 'e5'])
const FIANCHETTO_SQUARES: Record<Color, Set<string>> = {
  w: new Set(['b2', 'g2']),
  b: new Set(['b7', 'g7']),
}

export interface MoveMissionContext {
  mine: boolean
  playerColor: Color
  move: Move
  opening: string | null
  playerMoveCount: number
  playerCaptures: number
  playerChecks: number
  bookMoves: number
  isCheckmate: boolean
}

export function evaluateMoveMissions(ctx: MoveMissionContext, alreadyUnlocked: readonly RogueItemId[]): RogueItemId[] {
  const unlocked = new Set(alreadyUnlocked)
  const out: RogueItemId[] = []
  const seventhRank = ctx.playerColor === 'w' ? '7' : '2'
  const sixthRank = ctx.playerColor === 'w' ? '6' : '3'
  const destRank = ctx.move.to[1]
  const gaveCheck = ctx.move.san.includes('+') || ctx.move.san.includes('#')

  for (const item of ROGUE_ITEMS) {
    if (unlocked.has(item.id) || !item.mission) continue
    const c = item.mission.check
    let hit = false

    if (c.type === 'opening') {
      hit = !!ctx.opening && ctx.opening.toLowerCase().includes(c.match.toLowerCase())
    } else if (ctx.mine) {
      switch (c.type) {
        case 'castle_short':
          hit = ctx.move.isKingsideCastle()
          break
        case 'castle_long':
          hit = ctx.move.isQueensideCastle()
          break
        case 'castle_early':
          hit = (ctx.move.isKingsideCastle() || ctx.move.isQueensideCastle()) && ctx.playerMoveCount <= c.maxMove
          break
        case 'en_passant':
          hit = ctx.move.isEnPassant()
          break
        case 'promotion':
          hit = !!ctx.move.promotion && (!c.piece || ctx.move.promotion === c.piece)
          break
        case 'capture':
          hit = ctx.move.captured === c.piece
          break
        case 'capture_with':
          hit = !!ctx.move.captured && ctx.move.piece === c.piece
          break
        case 'capture_center':
          hit = !!ctx.move.captured && CENTER_SQUARES.has(ctx.move.to)
          break
        case 'captures_in_game':
          hit = ctx.playerCaptures >= c.count
          break
        case 'checks_in_game':
          hit = ctx.playerChecks >= c.count
          break
        case 'check_with':
          hit = gaveCheck && ctx.move.piece === c.piece
          break
        case 'rook_on_7th':
          hit = ctx.move.piece === 'r' && destRank === seventhRank
          break
        case 'knight_on_6th':
          hit = ctx.move.piece === 'n' && destRank === sixthRank
          break
        case 'knight_center':
          hit = ctx.move.piece === 'n' && CENTER_SQUARES.has(ctx.move.to)
          break
        case 'fianchetto':
          hit = ctx.move.piece === 'b' && FIANCHETTO_SQUARES[ctx.playerColor].has(ctx.move.to)
          break
        case 'pawn_on_7th':
          hit = ctx.move.piece === 'p' && destRank === seventhRank
          break
        case 'pawn_on_6th':
          hit = ctx.move.piece === 'p' && destRank === sixthRank
          break
        case 'moves_in_game':
          hit = ctx.playerMoveCount >= c.count
          break
        case 'book_moves':
          hit = ctx.bookMoves >= c.count
          break
        case 'mate_win':
          hit = ctx.isCheckmate && (!c.withPiece || ctx.move.piece === c.withPiece)
          break
      }
    }

    if (hit) out.push(item.id)
  }
  return out
}

export interface MatchEndMissionContext {
  outcome: 'win' | 'loss' | 'draw'
  playerColor: Color
  rivalElo: number
  playerMoves: number
  usedAid: boolean
  strongMoves: number
}

export function evaluateMatchEndMissions(ctx: MatchEndMissionContext, alreadyUnlocked: readonly RogueItemId[]): RogueItemId[] {
  if (ctx.outcome !== 'win') return []
  const unlocked = new Set(alreadyUnlocked)
  const out: RogueItemId[] = []
  for (const item of ROGUE_ITEMS) {
    if (unlocked.has(item.id) || !item.mission) continue
    const c = item.mission.check
    let hit = false
    switch (c.type) {
      case 'miniature_win':
        hit = ctx.playerMoves <= c.maxMoves
        break
      case 'win_color':
        hit = ctx.playerColor === c.color
        break
      case 'win_no_aid':
        hit = !ctx.usedAid && (!c.minStrongMoves || ctx.strongMoves >= c.minStrongMoves)
        break
      case 'win_vs_elo':
        hit = ctx.rivalElo >= c.elo
        break
    }
    if (hit) out.push(item.id)
  }
  return out
}

export interface ProfileMissionContext {
  puzzlesSolved: number
  rogueRound: number
  climbRank: number
  totalWins: number
  totalGames: number
  totalBrilliants: number
}

export function evaluateProfileMissions(ctx: ProfileMissionContext, alreadyUnlocked: readonly RogueItemId[]): RogueItemId[] {
  const unlocked = new Set(alreadyUnlocked)
  const out: RogueItemId[] = []
  for (const item of ROGUE_ITEMS) {
    if (unlocked.has(item.id) || !item.mission) continue
    const c = item.mission.check
    let hit = false
    switch (c.type) {
      case 'puzzles_solved':
        hit = ctx.puzzlesSolved >= c.count
        break
      case 'rogue_round':
        hit = ctx.rogueRound >= c.round
        break
      case 'climb_rank':
        hit = ctx.climbRank >= c.rank
        break
      case 'total_wins':
        hit = ctx.totalWins >= c.count
        break
      case 'total_games':
        hit = ctx.totalGames >= c.count
        break
      case 'total_brilliants':
        hit = ctx.totalBrilliants >= c.count
        break
      case 'climb_or_rogue':
        hit = ctx.climbRank >= c.climbRank || ctx.rogueRound >= c.rogueRound
        break
    }
    if (hit) out.push(item.id)
  }
  return out
}

// ---------- Generación de ofertas Q0–Q4 ----------

type Rng = () => number

export function rollRogueOffers(
  pool: readonly RogueItemId[],
  count: number,
  minQuality: RogueQuality = 0,
  rng: Rng = Math.random,
): RogueItemId[] {
  const available = pool.map(rogueItemById).filter((item) => item.quality >= minQuality)
  const fallback = pool.map(rogueItemById)
  const working = (available.length ? available : fallback).slice()
  const out: RogueItemId[] = []

  while (out.length < count && working.length > 0) {
    const qualitiesPresent = QUALITIES.filter((q) => working.some((item) => item.quality === q))
    const totalWeight = qualitiesPresent.reduce<number>((sum, q) => sum + QUALITY_WEIGHTS[q], 0)
    let roll = rng() * totalWeight
    let chosenQ = qualitiesPresent[qualitiesPresent.length - 1]
    for (const q of qualitiesPresent) {
      roll -= QUALITY_WEIGHTS[q]
      if (roll <= 0) {
        chosenQ = q
        break
      }
    }
    const candidates = working.filter((item) => item.quality === chosenQ)
    const picked = candidates[Math.floor(rng() * candidates.length)]
    out.push(picked.id)
    const idx = working.findIndex((item) => item.id === picked.id)
    if (idx >= 0) working.splice(idx, 1)
  }
  return out
}

// ---------- PRNG determinista (Reto diario) ----------

export function dailyDateKey(d = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function seededRng(seed: string): () => number {
  let h = 2166136261 >>> 0
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return () => {
    h = (h + 0x6d2b79f5) >>> 0
    let t = Math.imul(h ^ (h >>> 15), 1 | h)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ---------- Sinergias ----------

export type SynergyId = 'vision' | 'tiempo' | 'control' | 'fortuna' | 'caos' | 'hielo' | 'ejercito'

export const SYNERGIES: Record<SynergyId, { name: string; text: string; min: number }> = {
  vision: { name: 'Ojo de Halcón', text: 'Rayos X activo.', min: 2 },
  tiempo: { name: 'Señor del Tiempo', text: '+1 Doble turno al empezar.', min: 2 },
  control: { name: 'Mente Maestra', text: '+1 Rebobinar al empezar.', min: 2 },
  fortuna: { name: 'Racha de Oro', text: '+50 % de oro.', min: 2 },
  caos: { name: 'Caos Total', text: 'Rival falla su 1.ª jugada.', min: 2 },
  hielo: { name: 'Invierno Eterno', text: 'Tus parálisis duran 1 turno más.', min: 2 },
  ejercito: { name: 'Leva Forzosa', text: 'Puedes poner un peón nuevo cada ronda.', min: 2 },
}

export function activeSynergies(items: readonly RogueItemId[]): SynergyId[] {
  const counts: Record<SynergyId, number> = { vision: 0, tiempo: 0, control: 0, fortuna: 0, caos: 0, hielo: 0, ejercito: 0 }
  for (const id of items) {
    const tags = rogueItemById(id).tags
    for (const t of tags) {
      if (t in counts) counts[t as SynergyId]++
    }
  }
  return (Object.keys(SYNERGIES) as SynergyId[]).filter((k) => counts[k] >= SYNERGIES[k].min)
}

// ---------- Maldiciones (handicaps de ronda) ----------

export type CurseId = 'fog' | 'shuffled' | 'no_castle' | 'blitz3' | 'blind_eval' | 'headless'

export const CURSES: Record<CurseId, { name: string; text: string }> = {
  fog: { name: 'Niebla', text: 'Solo ves casillas que alcanzas.' },
  shuffled: { name: 'Caos 960', text: 'Piezas mezcladas al inicio.' },
  no_castle: { name: 'Sin enroque', text: 'Nadie puede enrocar.' },
  blitz3: { name: 'Prisa', text: 'Contrarreloj de 3 min.' },
  blind_eval: { name: 'A ciegas', text: 'Sin Rayos X, Balanza ni Veredicto.' },
  headless: { name: 'Sin caballo', text: 'Empiezas sin un caballo, con +50 % de oro.' },
}

const CURSE_IDS = Object.keys(CURSES) as CurseId[]
export const CURSE_CHANCE = 0.35

export function rollCurse(rng: Rng = Math.random, forced = false): CurseId | null {
  if (!forced && rng() >= CURSE_CHANCE) return null
  return CURSE_IDS[Math.floor(rng() * CURSE_IDS.length)]
}

/** Genera una fila trasera mezclada estilo Chess960 (alfiles en colores opuestos). */
function shuffledBackRank(rng: Rng): string {
  const slots: (string | null)[] = Array(8).fill(null)
  const light = [1, 3, 5, 7]
  const dark = [0, 2, 4, 6]
  slots[light[Math.floor(rng() * light.length)]] = 'b'
  slots[dark[Math.floor(rng() * dark.length)]] = 'b'
  const empty = () => slots.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0)
  for (const p of ['q', 'n', 'n', 'r', 'k', 'r']) {
    const e = empty()
    slots[e[Math.floor(rng() * e.length)]] = p
  }
  return slots.join('')
}

/** Construye una FEN inicial 100 % legal aplicando la maldición y los cambios de tablero de los objetos. */
export function roguelikeStartFen(
  curse: CurseId | null,
  player: Color,
  mods: readonly BoardMod[],
  rng: Rng = Math.random,
): string {
  let fen = START_FEN
  if (curse === 'shuffled') {
    const rank = shuffledBackRank(rng)
    fen = `${rank}/pppppppp/8/8/8/8/PPPPPPPP/${rank.toUpperCase()} w - - 0 1`
  } else if (curse === 'no_castle') {
    fen = START_FEN.replace('KQkq', '-')
  }
  const chess = new Chess(fen)
  if (curse === 'headless') {
    // Quita el primer caballo del jugador en su fila inicial.
    const row = player === 'w' ? '1' : '8'
    for (const f of ['b', 'g', 'a', 'c', 'd', 'e', 'f', 'h']) {
      const sq = `${f}${row}` as Parameters<Chess['get']>[0]
      const pc = chess.get(sq)
      if (pc && pc.color === player && pc.type === 'n') {
        chess.remove(sq)
        break
      }
    }
  }
  return applyMods(chess.fen(), player, mods, rng)
}

/** Los objetos permanentes repiten su efecto cada ronda; los comprados en la hoguera, solo en la siguiente. */
export interface RoundStart {
  charges: Charges
  skipTurns: number
  blunders: number
  xray: boolean
  evalbar: boolean
  powers: BoardPowerKind[]
  mods: BoardMod[]
}

export function roundStart(runItems: readonly RogueItemId[], nextItems: readonly RogueItemId[], classId: RogueClassId): RoundStart {
  const syns = activeSynergies(runItems)
  const out: RoundStart = {
    charges: { ...ZERO_CHARGES },
    skipTurns: 0,
    blunders: 0,
    xray: syns.includes('vision') || classId === 'scholar',
    evalbar: false,
    powers: syns.includes('ejercito') ? ['drop_pawn'] : [],
    mods: classId === 'gambit' ? [{ op: 'remove', side: 'own', piece: 'p' }] : [],
  }
  if (classId === 'scholar') out.charges.intent++
  if (classId === 'clockmaker') out.skipTurns++
  if (syns.includes('tiempo')) out.skipTurns++
  if (syns.includes('control')) out.charges.rewind++
  if (syns.includes('caos')) out.blunders++
  const effects = [...runItems, ...nextItems].map((id) => rogueItemById(id).effect)
  for (const fx of effects) {
    out.charges = addCharges(out.charges, fx.charges)
    out.skipTurns += fx.skipTurn ?? 0
    out.blunders += fx.blunder ?? 0
    out.xray ||= !!fx.xray
    out.evalbar ||= !!fx.evalbar
    out.powers.push(...(fx.powers ?? []))
    out.mods.push(...(fx.mods ?? []))
  }
  if (effects.some((fx) => fx.noWarn)) out.charges.warn = 0
  return out
}

/** Parálisis con las que empieza el rival. Va aparte porque necesita la posición inicial ya montada. */
export function startStatuses(fen: string, player: Color, runItems: readonly RogueItemId[], nextItems: readonly RogueItemId[]): PieceStatus[] {
  const specs = [...runItems, ...nextItems].flatMap((id) => rogueItemById(id).effect.freeze ?? [])
  return freezePieces(fen, player, [], specs, freezeBonus(runItems))
}

export const freezeBonus = (runItems: readonly RogueItemId[]) => (activeSynergies(runItems).includes('hielo') ? 1 : 0)

export function addCharges(base: Charges, extra: Partial<Charges> = {}): Charges {
  const out = { ...base }
  for (const [id, n] of Object.entries(extra)) out[id as ChargeId] += n
  return out
}

/** Un cambio de tablero o una parálisis sin objetivo en esta posición sería un objeto perdido. */
export function hasEffectNow(id: RogueItemId, fen: string, player: Color): boolean {
  const { scope, effect } = rogueItemById(id)
  if (scope === 'run') return true
  if (effect.mods && applyMods(fen, player, effect.mods) === new Chess(fen).fen()) return false
  if (effect.freeze && !freezePieces(fen, player, [], effect.freeze).length) return false
  if (effect.on?.every((t) => t.when === 'castle')) {
    const rights = new Chess(fen).getCastlingRights(player)
    return rights.k || rights.q
  }
  return true
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']

/** Casillas visibles para el jugador bajo la maldición de Niebla. */
export function visibleSquares(fen: string, player: Color): Set<string> {
  const vis = new Set<string>()
  const chess = new Chess(fen)
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell && cell.color === player) {
        vis.add(cell.square)
        if (cell.type === 'k') {
          const fi = FILES.indexOf(cell.square[0])
          const ri = Number(cell.square[1])
          for (let df = -1; df <= 1; df++) {
            for (let dr = -1; dr <= 1; dr++) {
              const nf = FILES[fi + df]
              const nr = ri + dr
              if (nf && nr >= 1 && nr <= 8) vis.add(`${nf}${nr}`)
            }
          }
        }
      }
    }
  }
  // Todas las casillas alcanzables por las piezas del jugador (aunque no sea su turno).
  const parts = fen.split(' ')
  if (parts[1] !== player) {
    parts[1] = player
    parts[3] = '-'
  }
  try {
    const probe = new Chess(parts.join(' '))
    for (const m of probe.moves({ verbose: true })) vis.add(m.to)
  } catch {
    // Si el rey rival estuviera en jaque al invertir turno, basta con las casillas propias + rey.
  }
  return vis
}

/** Oculta las piezas rivales fuera de visión para mostrar el tablero con Niebla. */
export function foggedFen(fen: string, player: Color): string {
  const vis = visibleSquares(fen, player)
  const chess = new Chess(fen)
  const rival: Color = player === 'w' ? 'b' : 'w'
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell && cell.color === rival && cell.type !== 'k' && !vis.has(cell.square)) {
        chess.remove(cell.square)
      }
    }
  }
  return chess.fen()
}

// ---------- Clases iniciales y Semillas ----------

export type RogueClassId = 'classic' | 'gambit' | 'clockmaker' | 'scholar'

export interface RogueClassInfo {
  id: RogueClassId
  name: string
  short: string
  text: string
  piece: Rival['piece']
}

export const ROGUE_CLASSES: Record<RogueClassId, RogueClassInfo> = {
  classic: {
    id: 'classic',
    name: 'Clásico',
    short: 'Equilibrado',
    text: 'Sin modificadores iniciales. El recorrido estándar.',
    piece: 'p',
  },
  gambit: {
    id: 'gambit',
    name: 'Gambito',
    short: '+40 % oro · −1 peón',
    text: 'Empiezas cada ronda sin un peón, pero ganas +40 % oro y arrancas con 35 oro y 1 cambio.',
    piece: 'n',
  },
  clockmaker: {
    id: 'clockmaker',
    name: 'Relojero',
    short: '5 min · +12 s/captura',
    text: 'Juegas con reloj de 5 min, pero cada captura te suma +12 s y empiezas con 1 Doble turno.',
    piece: 'r',
  },
  scholar: {
    id: 'scholar',
    name: 'Erudito',
    short: 'Rayos X + Telepatía · −1\u00a0vida',
    text: 'Empiezas cada ronda con Rayos X y 1 Telepatía, a cambio de 1 vida menos al empezar.',
    piece: 'b',
  },
}

export const ROGUE_CLASS_LIST: RogueClassId[] = ['classic', 'gambit', 'clockmaker', 'scholar']

const SEED_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'

export function generateSeedCode(rng: Rng = Math.random): string {
  let code = 'RUN-'
  for (let i = 0; i < 4; i++) {
    code += SEED_ALPHABET[Math.floor(rng() * SEED_ALPHABET.length)]
  }
  return code
}

export function normalizeSeedCode(raw: string): string {
  const clean = raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20)
  return clean
}

// ---------- Eventos de Hoguera ----------

export type CampfireEventKind = 'blacksmith' | 'altar' | 'pact'

export interface CampfireEvent {
  kind: CampfireEventKind
  title: string
  text: string
  actionLabel: string
  costGold?: number
  costLife?: boolean
  rewardItem?: RogueItemId
  done?: boolean
}

// ---------- Run Roguelike ----------

export const ROGUELIKE_BASE_LIVES = 2
export const MAX_LIVES = 4
export const MAX_DRAFTS_PER_MATCH = 3
export const CAPTURE_COOLDOWN_MOVES = 6
export const MOVE_DRAFT_INTERVAL = 8

export const isBossRound = (round: number) => round > 0 && round % 3 === 0

export interface CampfireShop {
  items: { id: RogueItemId; cost: number; bought?: boolean }[]
  healCost: number
  healed?: boolean
  rerollCost: number
  rerollBought?: boolean
  bossOffers?: RogueItemId[]
  event?: CampfireEvent
}

export interface RoguelikeRun {
  round: number
  lives: number
  baseElo: number
  stage: 'ready' | 'playing' | 'shop' | 'lost'
  rival: Rival
  curse: CurseId | null
  isBoss: boolean
  isDaily?: boolean
  seed?: string
  classId?: RogueClassId
  nextEloBoost?: number
  gold: number
  rerolls: number
  runItems: RogueItemId[]
  /** Objetos de un solo uso o de partida comprados en la hoguera, que se estrenan en la próxima ronda. */
  nextItems?: RogueItemId[]
  pickedItems: RogueItemId[]
  shop: CampfireShop | null
  secondChanceUsed: boolean
  earned: number
  roundsWon: number
}

const ROGUE_PIECES: Rival['piece'][] = ['p', 'n', 'b', 'r', 'q', 'k']
const BOSS_PIECES: Rival['piece'][] = ['q', 'r', 'k', 'k']

export const SHOP_ITEM_PRICE: Record<RogueQuality, number> = { 0: 30, 1: 45, 2: 70, 3: 100, 4: 140 }

export function roguelikeRival(
  baseElo: number,
  round: number,
  runItems: readonly RogueItemId[],
  rng: Rng = Math.random,
  extraElo = 0,
): Rival {
  const deltas = runItems.map((id) => rogueItemById(id).effect.eloDelta ?? 0)
  const rawDelta = deltas.reduce((sum, d) => sum + Math.min(0, d), 0)
  const riskBoost = deltas.reduce((sum, d) => sum + Math.max(0, d), 0)
  const boss = isBossRound(round)
  // Tope de bajada para que cada ronda siempre suponga un avance real de ELO.
  const maxReduction = Math.min(100, 35 + (round - 1) * 20)
  const runDelta = Math.max(-maxReduction, rawDelta)
  const raw = baseElo + (round - 1) * 65 + runDelta + riskBoost + (boss ? 60 : 0) + extraElo
  const elo = Math.min(MAX_ELO, Math.max(MIN_ELO, Math.round(raw / 10) * 10))
  const personality = PERSONALITY_LIST[Math.floor(rng() * PERSONALITY_LIST.length)]
  const piece = boss
    ? BOSS_PIECES[Math.floor((round / 3 - 1) % BOSS_PIECES.length)]
    : ROGUE_PIECES[Math.min(ROGUE_PIECES.length - 1, Math.floor((round - 1) / 2))]
  const bossRule = boss ? BOSS_RULE_LIST[Math.floor(rng() * BOSS_RULE_LIST.length)] : undefined
  return {
    name: randomRivalName(elo, rng),
    piece,
    elo,
    mods: [],
    personality: bossRule === 'london_master' ? 'aggressive' : personality,
    bossRule,
  }
}

export function buildCampfireEvent(
  pool: readonly RogueItemId[],
  picked: readonly RogueItemId[],
  lives: number,
  rng: Rng = Math.random,
): CampfireEvent | undefined {
  const eligible = pool.filter((id) => !picked.includes(id))
  const roll = rng()
  if (roll < 0.36) {
    const forged = rollRogueOffers(eligible, 1, 2, rng)[0]
    if (!forged) return undefined
    return {
      kind: 'blacksmith',
      title: 'Herrero itinerante',
      text: `Forja ${rogueItemById(forged).name}. ${rogueItemById(forged).text}`,
      actionLabel: '45 oro',
      costGold: 45,
      rewardItem: forged,
    }
  }
  if (roll < 0.68 && lives > 1) {
    const mythic = rollRogueOffers(eligible, 1, 4, rng)[0] ?? rollRogueOffers(eligible, 1, 3, rng)[0]
    if (!mythic) return undefined
    return {
      kind: 'altar',
      title: 'Altar oscuro',
      text: `Sacrifica una vida por ${rogueItemById(mythic).name}. ${rogueItemById(mythic).text}`,
      actionLabel: '−1 vida',
      costLife: true,
      rewardItem: mythic,
    }
  }
  return {
    kind: 'pact',
    title: 'Pacto del maestro',
    text: '+50 oro y +1 cambio, pero el próximo rival tendrá +80 ELO.',
    actionLabel: 'Aceptar',
  }
}

export function buildCampfireShop(
  pool: readonly RogueItemId[],
  picked: readonly RogueItemId[],
  wasBoss: boolean,
  rng: Rng = Math.random,
  lives = 2,
): CampfireShop {
  const eligible = pool.filter((id) => !picked.includes(id))
  const shopIds = rollRogueOffers(eligible, 2, 1, rng)
  const bossOffers = wasBoss ? rollRogueOffers(eligible.filter((id) => !shopIds.includes(id)), 3, 3, rng) : undefined
  const event = wasBoss ? undefined : buildCampfireEvent(eligible.filter((id) => !shopIds.includes(id)), picked, lives, rng)
  return {
    items: shopIds.map((id) => ({ id, cost: SHOP_ITEM_PRICE[rogueItemById(id).quality] })),
    healCost: 60,
    rerollCost: 35,
    bossOffers: bossOffers?.length ? bossOffers : undefined,
    event,
  }
}

export function newRoguelikeRun(
  baseElo: number,
  upgrades: Upgrades,
  rng: Rng = Math.random,
  opts?: { isDaily?: boolean; seed?: string; classId?: RogueClassId },
): RoguelikeRun {
  const classId: RogueClassId = opts?.classId ?? 'classic'
  const seed = opts?.seed ? normalizeSeedCode(opts.seed) : (opts?.isDaily ? `DAILY-${dailyDateKey()}` : generateSeedCode(rng))
  const r = seededRng(`${seed}-r1`)
  const isBoss = isBossRound(1)
  const baseLives = ROGUELIKE_BASE_LIVES + upgrades.heart + (classId === 'scholar' ? -1 : 0)
  return {
    round: 1,
    lives: Math.max(1, baseLives),
    baseElo,
    stage: 'ready',
    rival: roguelikeRival(baseElo, 1, [], r),
    curse: rollCurse(r, isBoss),
    isBoss,
    isDaily: opts?.isDaily,
    seed,
    classId,
    gold: classId === 'gambit' ? 35 : 0,
    rerolls: classId === 'gambit' ? 1 : 0,
    runItems: [],
    pickedItems: [],
    shop: null,
    secondChanceUsed: false,
    earned: 0,
    roundsWon: 0,
  }
}

export function advanceRoguelikeRun(
  run: RoguelikeRun,
  outcome: 'win' | 'loss' | 'draw',
  earnedGold: number,
  rng: Rng = Math.random,
  unlockedPool: readonly RogueItemId[] = DEFAULT_UNLOCKED_ROGUE_ITEMS,
): RoguelikeRun {
  const r = run.seed ? seededRng(`${run.seed}-r${run.round}-${outcome}`) : rng
  if (outcome === 'draw') {
    return { ...run, stage: 'ready', rival: roguelikeRival(run.baseElo, run.round, run.runItems, r, run.nextEloBoost ?? 0) }
  }
  if (outcome === 'loss') {
    const lives = run.lives - 1
    if (lives <= 0) return { ...run, lives: 0, stage: 'lost', shop: null }
    return { ...run, lives, stage: 'ready', rival: roguelikeRival(run.baseElo, run.round, run.runItems, r, run.nextEloBoost ?? 0) }
  }
  const syns = activeSynergies(run.runItems)
  // El oro extra de los objetos ya viene contado en `earnedGold`.
  const goldMult = (syns.includes('fortuna') ? 1.5 : 1)
    * (run.curse === 'headless' ? 1.5 : 1)
    * (run.isBoss ? 1.5 : 1)
    * (run.classId === 'gambit' ? 1.4 : 1)
  const baseGold = earnedGold > 0 ? earnedGold : 45 + run.round * 15
  const gainedGold = Math.round(baseGold * goldMult)
  const shop = buildCampfireShop(unlockedPool, run.pickedItems, run.isBoss, r, run.lives)
  return {
    ...run,
    gold: run.gold + gainedGold,
    earned: run.earned + gainedGold,
    roundsWon: run.roundsWon + 1,
    nextEloBoost: 0,
    stage: 'shop',
    shop,
  }
}

export function nextRoguelikeRound(run: RoguelikeRun, rng: Rng = Math.random): RoguelikeRun {
  const round = run.round + 1
  const r = run.seed ? seededRng(`${run.seed}-r${round}`) : rng
  const isBoss = isBossRound(round)
  return {
    ...run,
    round,
    stage: 'ready',
    isBoss,
    curse: rollCurse(r, isBoss),
    rival: roguelikeRival(run.baseElo, round, run.runItems, r, run.nextEloBoost ?? 0),
    shop: null,
  }
}

/** Suma un objeto conseguido fuera de la partida: lo inmediato se cobra ya y el resto espera a la próxima ronda. */
export function acquireItem(run: RoguelikeRun, id: RogueItemId): RoguelikeRun {
  const { scope, effect: fx } = rogueItemById(id)
  const add = (list: readonly RogueItemId[]) => (list.includes(id) ? [...list] : [...list, id])
  const lives = Math.max(1, Math.min(MAX_LIVES, run.lives + (fx.healLife ?? 0)) - (fx.loseLife ?? 0))
  return {
    ...run,
    lives,
    gold: run.gold + (fx.gold ?? 0),
    rerolls: run.rerolls + (fx.rerolls ?? 0),
    pickedItems: add(run.pickedItems),
    runItems: scope === 'run' ? add(run.runItems) : run.runItems,
    nextItems: scope === 'run' ? run.nextItems : add(run.nextItems ?? []),
  }
}

export interface TriggerInput {
  playerMoves: number
  lastDraftMove: number
  draftsCount: number
  captured?: PieceSymbol
  promoted?: boolean
}

export interface TriggerResult {
  reason: string
  minQuality: RogueQuality
}

const RELEVANT_CAPTURES: PieceSymbol[] = ['n', 'b', 'r', 'q']

export function checkRogueTrigger(input: TriggerInput): TriggerResult | null {
  if (input.draftsCount >= MAX_DRAFTS_PER_MATCH) return null
  if (input.promoted) {
    return { reason: 'Coronación', minQuality: 2 }
  }
  const sinceLast = input.playerMoves - input.lastDraftMove
  if (input.captured && RELEVANT_CAPTURES.includes(input.captured)) {
    const allowed = input.draftsCount === 0 ? input.playerMoves >= 4 : sinceLast >= CAPTURE_COOLDOWN_MOVES
    if (allowed) {
      return {
        reason: input.captured === 'q' ? 'Captura de dama' : 'Captura clave',
        minQuality: input.captured === 'q' ? 2 : 0,
      }
    }
  }
  if (input.playerMoves >= MOVE_DRAFT_INTERVAL && input.playerMoves % MOVE_DRAFT_INTERVAL === 0 && sinceLast >= CAPTURE_COOLDOWN_MOVES) {
    return { reason: `Jugada ${input.playerMoves}`, minQuality: 0 }
  }
  return null
}

/** Multiplicador de puntos por ronda alcanzada en el modo Roguelike. */
export function roguelikeRoundMultiplier(round: number): number {
  return Number((1 + Math.max(0, round - 1) * 0.12).toFixed(2))
}
