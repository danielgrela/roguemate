import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'
import {
  BOARD_POWER_INFO, isPlayable, other, piecesOf, shufflePieces, VALUE,
  type BoardPowerKind, type PieceStatus,
} from './boardPowers.ts'
import { UPGRADES, type ChargeId, type Charges } from './rogue.ts'
import type { RogueEffect, RogueScope, RogueTag } from './rogueCatalog.ts'

type Side = 'own' | 'rival'

/** Cambio automático en el tablero, sin elegir casilla. */
export type BoardMod =
  | { op: 'remove'; side: Side; piece: PieceSymbol }
  | { op: 'turn'; side: Side; piece: PieceSymbol; into: PieceSymbol }
  | { op: 'advance'; side: Side }
  | { op: 'no_castle' }
  | { op: 'shuffle' }
  | { op: 'trade'; own: PieceSymbol; rival: PieceSymbol }

/** Parálisis automática; sin `piece` afecta a todas las piezas salvo rey y peones. */
export interface FreezeSpec {
  piece?: PieceSymbol
  turns: number
}

export type TriggerKind = 'capture' | 'capture_with' | 'lost' | 'check' | 'checked' | 'castle' | 'promote' | 'every'

export interface Reaction {
  charges?: Partial<Charges>
  skipTurn?: number
  blunder?: number
  gold?: number
  /** Turnos que queda paralizada la pieza rival más valiosa. */
  freeze?: number
  /** Turnos que queda protegida la pieza que acaba de mover. */
  shield?: number
  mods?: BoardMod[]
  powers?: BoardPowerKind[]
}

export interface ItemTrigger {
  when: TriggerKind
  piece?: PieceSymbol
  /** Solo para `every`: cada cuántas jugadas propias salta. */
  moves?: number
  /** Veces que puede saltar por partida. */
  limit?: number
  gain: Reaction
}

// ---------- Cambios de tablero ----------

/** Quitar el peón f abre el rey y se nota; el que se transforma sale de un lado, para no debilitar la posición propia. */
const LOSE_ORDER = 'fcgbhaed'
const TURN_ORDER = 'ahbcgfde'

function candidates(chess: Chess, color: Color, piece: PieceSymbol, order = LOSE_ORDER): Square[] {
  return piecesOf(chess, color)
    .filter((p) => p.type === piece)
    .map((p) => p.square)
    .sort((a, b) => (piece === 'p' ? order.indexOf(a[0]) - order.indexOf(b[0]) : a < b ? -1 : 1))
}

function applyMod(fen: string, player: Color, mod: BoardMod, rng: () => number): string | null {
  const rival = other(player)
  const colorOf = (side: Side) => (side === 'own' ? player : rival)
  const tryEach = (squares: Square[], act: (chess: Chess, sq: Square) => void) => {
    for (const sq of squares) {
      const chess = new Chess(fen)
      act(chess, sq)
      if (isPlayable(chess.fen())) return chess.fen()
    }
    return null
  }
  const chess = new Chess(fen)
  switch (mod.op) {
    case 'remove':
      return tryEach(candidates(chess, colorOf(mod.side), mod.piece), (c, sq) => c.remove(sq))
    case 'turn':
      return tryEach(candidates(chess, colorOf(mod.side), mod.piece, TURN_ORDER), (c, sq) =>
        c.put({ type: mod.into, color: colorOf(mod.side) }, sq))
    case 'advance': {
      const color = colorOf(mod.side)
      const row = (n: number) => (color === 'w' ? n : 9 - n)
      let moved = false
      for (const file of mod.side === 'own' ? 'de' : 'fg') {
        const [from, mid, to] = [2, 3, 4].map((n) => `${file}${row(n)}` as Square)
        if (chess.get(from)?.type !== 'p' || chess.get(from)?.color !== color || chess.get(mid) || chess.get(to)) continue
        chess.remove(from)
        chess.put({ type: 'p', color }, to)
        moved = true
      }
      return moved && isPlayable(chess.fen()) ? chess.fen() : null
    }
    case 'no_castle': {
      const rights = chess.getCastlingRights(rival)
      if (!rights.k && !rights.q) return null
      chess.setCastlingRights(rival, { k: false, q: false })
      return isPlayable(chess.fen()) ? chess.fen() : null
    }
    case 'shuffle':
      return shufflePieces(chess, rival, rng) ? chess.fen() : null
    case 'trade':
      for (const mine of candidates(chess, player, mod.own)) {
        const next = tryEach(candidates(chess, rival, mod.rival), (c, sq) => {
          c.remove(mine)
          c.remove(sq)
        })
        if (next) return next
      }
      return null
  }
}

/** Aplica los cambios que se puedan; los imposibles en esta posición se saltan. */
export function applyMods(fen: string, player: Color, mods: readonly BoardMod[], rng: () => number = Math.random): string {
  return mods.reduce((cur, mod) => applyMod(cur, player, mod, rng) ?? cur, fen)
}

// ---------- Parálisis y escudos ----------

/** Dos efectos iguales sobre la misma pieza se suman. */
export function addStatus(list: readonly PieceStatus[], add: PieceStatus): PieceStatus[] {
  const same = list.find((s) => s.square === add.square && s.kind === add.kind)
  return same
    ? list.map((s) => (s === same ? { ...s, turns: s.turns + add.turns } : s))
    : [...list, add]
}

const isFrozen = (list: readonly PieceStatus[], sq: Square) => list.some((s) => s.kind === 'frozen' && s.square === sq)

export function freezePieces(
  fen: string,
  player: Color,
  statuses: readonly PieceStatus[],
  specs: readonly FreezeSpec[],
  bonus = 0,
): PieceStatus[] {
  let out = [...statuses]
  const pieces = piecesOf(new Chess(fen), other(player))
  for (const { piece, turns } of specs) {
    const hit = piece
      ? [pieces.find((p) => p.type === piece && !isFrozen(out, p.square))]
      : pieces.filter((p) => p.type !== 'k' && p.type !== 'p')
    for (const p of hit) if (p) out = addStatus(out, { square: p.square, kind: 'frozen', turns: turns + bonus })
  }
  return out
}

/** Paraliza la pieza rival más valiosa que aún se mueva libre. */
export function freezeStrongest(fen: string, player: Color, statuses: readonly PieceStatus[], turns: number): PieceStatus[] {
  const target = piecesOf(new Chess(fen), other(player))
    .filter((p) => p.type !== 'k' && !isFrozen(statuses, p.square))
    .sort((a, b) => VALUE[b.type] - VALUE[a.type])[0]
  return target ? addStatus(statuses, { square: target.square, kind: 'frozen', turns }) : [...statuses]
}

/** Quita los estados de piezas que ya no están: capturadas, convertidas o cambiadas de sitio. */
export function pruneStatuses(fen: string, player: Color, statuses: readonly PieceStatus[]): PieceStatus[] {
  if (!statuses.length) return []
  const chess = new Chess(fen)
  return statuses.filter((s) => s.turns > 0 && chess.get(s.square)?.color === (s.kind === 'frozen' ? other(player) : player))
}

const ROOK_CASTLE: Record<string, [string, string]> = { g: ['h', 'f'], c: ['a', 'd'] }

/** Los escudos siguen a la pieza que mueve; tras cada jugada rival, a todo le queda un turno menos. */
export function statusesAfter(statuses: readonly PieceStatus[], move: Move, player: Color, after: string): PieceStatus[] {
  if (!statuses.length) return []
  const next = statuses.map((s) => {
    if (move.color !== player) return { ...s, turns: s.turns - 1 }
    if (s.square === move.from) return { ...s, square: move.to }
    if (move.isKingsideCastle() || move.isQueensideCastle()) {
      const [from, to] = ROOK_CASTLE[move.to[0]]
      if (s.square === `${from}${move.to[1]}`) return { ...s, square: `${to}${move.to[1]}` as Square }
    }
    return s
  })
  // Lo capturado pierde su estado aunque otra pieza ocupe ya la casilla.
  return pruneStatuses(after, player, move.captured && move.color !== player
    ? next.filter((s) => s.square !== move.to)
    : next)
}

/**
 * Jugadas que los efectos dejan al rival, o null si no hay ninguna restricción.
 * Si solo le quedasen jugadas prohibidas, el efecto se rompe: nunca puede dejarlo sin mover.
 */
export function restrictedMoves(fen: string, player: Color, statuses: readonly PieceStatus[]): string[] | null {
  if (!statuses.length || fen.split(' ')[1] === player) return null
  const shielded = new Set(statuses.filter((s) => s.kind === 'shielded').map((s) => s.square))
  const legal = new Chess(fen).moves({ verbose: true })
  const allowed = legal.filter((m) => {
    if (isFrozen(statuses, m.from)) return false
    if (m.isKingsideCastle() || m.isQueensideCastle()) {
      if (isFrozen(statuses, `${ROOK_CASTLE[m.to[0]][0]}${m.to[1]}` as Square)) return false
    }
    const taken = m.isEnPassant() ? (`${m.to[0]}${m.from[1]}` as Square) : m.to
    return !(m.captured && shielded.has(taken))
  })
  return allowed.length && allowed.length < legal.length ? allowed.map((m) => m.lan) : null
}

// ---------- Disparadores ----------

export interface TriggerEvent {
  move: Move
  mine: boolean
  inCheck: boolean
  playerMoves: number
}

export function triggerFires(t: ItemTrigger, { move, mine, inCheck, playerMoves }: TriggerEvent): boolean {
  switch (t.when) {
    case 'capture': return mine && !!move.captured && (!t.piece || move.captured === t.piece)
    case 'capture_with': return mine && !!move.captured && move.piece === t.piece
    // Perder un peón es rutina: sin pieza concreta, solo cuentan las demás.
    case 'lost': return !mine && !!move.captured && (t.piece ? move.captured === t.piece : move.captured !== 'p')
    case 'check': return mine && inCheck
    case 'checked': return !mine && inCheck
    case 'castle': return mine && (move.isKingsideCastle() || move.isQueensideCastle())
    case 'promote': return mine && !!move.promotion
    case 'every': return mine && playerMoves > 0 && playerMoves % (t.moves ?? 1) === 0
  }
}

// ---------- Textos y etiquetas ----------

const NAMES: Record<PieceSymbol, string> = { p: 'peón', n: 'caballo', b: 'alfil', r: 'torre', q: 'dama', k: 'rey' }
const fem = (p: PieceSymbol) => p === 'r' || p === 'q'
/** La dama es única, así que lleva artículo determinado. */
const some = (p: PieceSymbol) => (p === 'q' ? 'la dama' : `${fem(p) ? 'una' : 'un'} ${NAMES[p]}`)
const your = (p: PieceSymbol) => (p === 'q' ? 'tu dama' : `${some(p)} ${fem(p) ? 'tuya' : 'tuyo'}`)
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const turns = (n: number) => plural(n, 'turno', 'turnos')

const chargeTexts = (charges: Partial<Charges> = {}) =>
  Object.entries(charges).map(([id, n]) => `+${n} ${UPGRADES.find((u) => u.id === (id as ChargeId))!.name}`)

function modText(m: BoardMod): string {
  switch (m.op) {
    case 'remove': return m.side === 'rival' ? `el rival pierde ${some(m.piece)}` : `pierdes ${some(m.piece)}`
    case 'turn': return `${m.side === 'rival' ? `${some(m.piece)} rival` : your(m.piece)} se convierte en ${NAMES[m.into]}`
    case 'advance': return m.side === 'own' ? 'tus peones d y e salen adelantados' : 'los peones f y g del rival salen adelantados'
    case 'no_castle': return 'el rival no puede enrocar'
    case 'shuffle': return 'las piezas rivales se mezclan'
    case 'trade': return m.own === 'q' && m.rival === 'q'
      ? 'desaparecen las dos damas'
      : `desaparecen ${your(m.own)} y ${some(m.rival)} rival`
  }
}

const freezeText = ({ piece, turns: n }: FreezeSpec) => (piece
  ? `${some(piece)} rival queda ${fem(piece) ? 'paralizada' : 'paralizado'} ${turns(n)}`
  : `todas las piezas rivales quedan paralizadas ${turns(n)}, salvo rey y peones`)

function powerText(powers: readonly BoardPowerKind[] = []): string {
  const uses = [...new Set(powers)].map((kind) => {
    const n = powers.filter((k) => k === kind).length
    return `${BOARD_POWER_INFO[kind].use}${n > 1 ? ` (×${n})` : ''}`
  })
  return uses.length ? `puedes ${uses.join(' y ')}` : ''
}

const WHEN: Record<Exclude<TriggerKind, 'every' | 'capture' | 'capture_with' | 'lost'>, string> = {
  check: 'Al dar jaque', checked: 'Al recibir jaque', castle: 'Al enrocar', promote: 'Al coronar',
}

function triggerText({ when, piece, moves, limit, gain }: ItemTrigger): string {
  const head = when === 'every' ? `Cada ${moves} jugadas`
    : when === 'capture' ? `Al capturar${piece ? ` ${some(piece)}` : ''}`
      : when === 'capture_with' ? `Al capturar con ${some(piece!)}`
        : when === 'lost' ? `Al perder ${piece ? some(piece) : 'una pieza'}`
          : WHEN[when]
  const parts = [
    ...chargeTexts(gain.charges),
    gain.skipTurn && `+${gain.skipTurn} Doble turno`,
    gain.gold && `+${gain.gold} oro`,
    gain.blunder && `el rival falla ${plural(gain.blunder, 'jugada', 'jugadas')}`,
    gain.freeze && `paraliza ${turns(gain.freeze)} la mejor pieza rival`,
    gain.shield && `la pieza que mueves queda protegida ${turns(gain.shield)}`,
    ...(gain.mods ?? []).map(modText),
    powerText(gain.powers),
  ].filter(Boolean)
  return `${head}${limit ? ` (máx. ${limit})` : ''}: ${parts.join(' y ')}`
}

const signed = (n: number) => `${n > 0 ? '+' : '−'}${Math.abs(n)}`

/** El texto sale siempre del efecto: así nunca promete algo distinto de lo que hace. */
export function describeEffect(fx: RogueEffect, scope: RogueScope): string {
  const now = [
    fx.healLife && `+${plural(fx.healLife, 'vida', 'vidas')}`,
    fx.loseLife && `−${plural(fx.loseLife, 'vida', 'vidas')} ahora`,
    fx.gold && `+${fx.gold} oro`,
    fx.rerolls && `+${plural(fx.rerolls, 'cambio de objetos', 'cambios de objetos')}`,
  ]
  const each = [
    ...chargeTexts(fx.charges),
    fx.skipTurn && `+${fx.skipTurn} Doble turno`,
    fx.clockSelfSec && `+${fx.clockSelfSec} s en tu reloj`,
    fx.blunder && `el rival falla ${plural(fx.blunder, 'jugada', 'jugadas')}`,
    fx.tempElo && `−${fx.tempElo.amount} ELO rival durante ${fx.tempElo.moves} jugadas`,
    ...(fx.mods ?? []).map(modText),
    ...(fx.freeze ?? []).map(freezeText),
    scope === 'run' && powerText(fx.powers),
  ].filter(Boolean)
  const always = [
    fx.xray && 'Rayos X',
    fx.evalbar && 'Balanza',
    fx.noWarn && 'Sin Sexto sentido',
    fx.eloDelta && `${signed(fx.eloDelta)} ELO rival`,
    fx.pointsMult && `+${Math.round((fx.pointsMult - 1) * 100)} % oro`,
    fx.freeReroll && '1 cambio de objetos gratis en cada elección',
    fx.secondChance && 'Salva un jaque mate, una vez por run',
    ...(fx.on ?? []).map(triggerText),
  ]
  const capital = (s: string) => s && s[0].toUpperCase() + s.slice(1)
  const eachText = each.join(', ')
  return [
    ...now,
    eachText && (scope === 'run' ? `Cada ronda: ${eachText}` : capital(eachText)),
    scope !== 'run' && capital(powerText(fx.powers)),
    ...always,
  ].filter(Boolean).join('. ')
}

const HELP_TAGS: Partial<Record<ChargeId, RogueTag>> = {
  hint: 'vision', intent: 'vision', oracle: 'vision', brilliant: 'vision', rewind: 'control', warn: 'control', hourglass: 'tiempo', blunder: 'caos',
}
const POWER_TAGS: Record<BoardPowerKind, RogueTag> = {
  freeze_short: 'hielo', freeze: 'hielo', freeze_long: 'hielo', shield: 'control', repel: 'control', shove: 'control',
  recall: 'control', swap_king: 'control', shuffle: 'caos', demote: 'caos', bomb: 'caos', banish_pawn: 'caos',
  banish_minor: 'caos', banish_any: 'caos', convert_pawn: 'caos', convert_minor: 'caos', convert_any: 'caos',
  leap: 'ejercito', morph: 'ejercito', pawn_to_knight: 'ejercito', promote_pawn: 'ejercito', upgrade_minor: 'ejercito',
  drop_pawn: 'ejercito', drop_knight: 'ejercito', clone: 'ejercito', resurrect_minor: 'ejercito',
  resurrect_rook: 'ejercito', resurrect_any: 'ejercito',
}

export function tagsOf(fx: RogueEffect): RogueTag[] {
  const tags = new Set<RogueTag>()
  for (const part of [fx, ...(fx.on ?? []).map((t) => t.gain)]) {
    for (const id of Object.keys(part.charges ?? {})) tags.add(HELP_TAGS[id as ChargeId]!)
    for (const kind of part.powers ?? []) tags.add(POWER_TAGS[kind])
    for (const m of part.mods ?? []) tags.add('side' in m && m.side === 'own' ? 'ejercito' : 'caos')
    if (part.skipTurn) tags.add('tiempo')
    if (part.blunder) tags.add('caos')
    if (part.gold) tags.add('fortuna')
    if (part.freeze) tags.add('hielo')
    if ('shield' in part && part.shield) tags.add('control')
  }
  if (fx.xray || fx.evalbar) tags.add('vision')
  if (fx.clockSelfSec) tags.add('tiempo')
  if (fx.tempElo || (fx.eloDelta ?? 0) < 0) tags.add('caos')
  if ((fx.pointsMult ?? 1) > 1 || fx.rerolls || fx.freeReroll) tags.add('fortuna')
  if (fx.healLife || fx.secondChance) tags.add('control')
  if (fx.loseLife || fx.noWarn || (fx.eloDelta ?? 0) > 0 || fx.mods?.some((m) => m.op === 'remove' && m.side === 'own')) tags.add('riesgo')
  return [...tags]
}
