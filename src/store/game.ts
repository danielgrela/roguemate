import { Chess, type Square } from 'chess.js'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { applyBoardPower, type BoardPowerKind, type PieceStatus } from '../lib/boardPowers.ts'
import { botPlan, MAX_ELO, MIN_ELO, personalityBookMove, pickBlunder, pickMove } from '../lib/bot.ts'
import { CALIBRATION_MIN_MOVES, finalizeCalibrationElo, nextCalibrationElo } from '../lib/calibration.ts'
import { endReason, FEN_MOVE_PREFIX, isSpecialMove, PASS_MOVE, replay, toWhite, uciParts } from '../lib/chess.ts'
import { BAD_CLASSES, classifyMove, isSacrifice, winPercent, type MoveClass } from '../lib/classify.ts'
import { analyst, botPlayer, LIVE_SEARCH } from '../lib/engine.ts'
import { isBookPosition, openingName } from '../lib/openings.ts'
import { computeReward, movePoints, type Outcome, type Reward } from '../lib/points.ts'
import { rivalQuote } from '../lib/rivals.ts'
import {
  DEFAULT_TIME_CONTROL, gameCharges, MODS, START_FEN, startFen, timeControlForClock, ZERO_CHARGES,
  type ChargeId, type Charges, type ModId, type Rival, type TimeControlId, type Upgrades,
} from '../lib/rogue.ts'
import {
  addStatus, applyMods, freezePieces, freezeStrongest, pruneStatuses, restrictedMoves, statusesAfter, triggerFires, type BoardMod,
} from '../lib/rogueEffects.ts'
import {
  addCharges, checkRogueTrigger, evaluateMatchEndMissions, evaluateMoveMissions, freezeBonus, hasEffectNow, rogueItemById,
  roguelikeRoundMultiplier, roguelikeStartFen, rollRogueOffers, roundStart, seededRng, startStatuses,
  type CurseId, type RogueItemId, type RogueQuality,
} from '../lib/roguelike.ts'
import { passTurn } from '../lib/see.ts'
import { play } from '../lib/sound.ts'
import { createResilientStorage, syncFromVault } from '../lib/storage.ts'
import { useProfile, type Puzzle } from './profile.ts'

export const GAME_STORAGE_KEY = 'chessrun-game'

function isPersistedGameEnvelope(parsed: unknown): boolean {
  if (!parsed || typeof parsed !== 'object') return false
  const env = parsed as { state?: unknown }
  return !!env.state && typeof env.state === 'object'
}

const gameStorage = createResilientStorage({
  validate: isPersistedGameEnvelope,
  mirror: true,
})

export interface GameConfig {
  id: string
  mode: 'free' | 'run' | 'roguelike' | 'calibration'
  timeControl: TimeControlId
  rival: Rival
  color: 'w' | 'b'
  startFen: string
  charges: Charges
  /** Milisegundos iniciales por jugador y añadidos por jugada. */
  clock: { player: number; rival: number; inc: number } | null
  pureBonus: boolean
  roundNumber?: number
  curse?: CurseId | null
  isBoss?: boolean
  initialFlags?: { xray?: boolean; evalbar?: boolean }
  initialSkipCharges?: number
  initialBlunder?: number
  initialPowers?: BoardPowerKind[]
  initialStatuses?: PieceStatus[]
  initialEloDelta?: number
  initialTempElo?: { amount: number; movesLeft: number }
  /** Objetos comprados en la hoguera que se estrenan en esta partida. */
  startItems?: RogueItemId[]
  localPvp?: boolean
  endgameId?: string
  captureTimeBonusMs?: number
  chess960?: boolean
}
export interface MoveRecord {
  uci: string
  san: string
  before: string
  after: string
  cls?: MoveClass
  loss?: number
  best?: string
  points: number
  assisted?: boolean
  /** Parálisis y escudos que había antes de la jugada, para poder rebobinar. */
  statuses?: PieceStatus[]
  /** Respuestas que le quedaban al rival si algún efecto le prohibía otras. */
  replies?: string[]
  /** Cambios de tablero de un objeto: al rebobinar se vuelven a aplicar para no perderlo. */
  mods?: BoardMod[]
}
type Status = 'idle' | 'playing' | 'mated' | 'over'

export interface PendingDraft {
  offers: RogueItemId[]
  reason: string
  minQuality: RogueQuality
  d6Used?: boolean
}

interface GameState {
  config: GameConfig | null
  moves: MoveRecord[]
  status: Status
  outcome: Outcome | null
  reason: string
  charges: Charges
  usedAid: boolean
  thinking: boolean
  /** Jugada colocada en el tablero a la espera de que Sexto sentido la dé por buena. */
  tentative: string | null
  warning: { uci: string; loss: number } | null
  warnOn: boolean
  hint: { uci: string; full: boolean } | null
  intent: string | null
  /** Jugada brillante (!!) disponible en la posición actual si el jugador tiene Destello. */
  brilliantMove: string | null
  whiteWin: number
  whiteScore: { cp?: number; mate?: number }
  clocks: { w: number; b: number } | null
  reward: Reward | null
  ratingChange: number
  calibratedElo: number | null
  calibrationFromOnboarding: boolean
  error: string | null
  notice: string | null

  // Estado específico del modo Roguelike
  eloDelta: number
  tempEloDebuff: { amount: number; movesLeft: number } | null
  skipTurnCharges: number
  skipRivalNext: boolean
  forceBlunderLeft: number
  boardPowers: BoardPowerKind[]
  statuses: PieceStatus[]
  /** Veces que ha saltado cada efecto automático en esta partida. */
  procs: Record<string, number>
  matchFlags: { xray?: boolean; evalbar?: boolean }
  matchItems: RogueItemId[]
  pendingDraft: PendingDraft | null
  draftsCount: number
  lastDraftMove: number

  start(config: GameConfig): void
  resume(): void
  playerMove(uci: string): Promise<unknown>
  confirmWarning(accept: boolean): void
  use(charge: Exclude<ChargeId, 'warn'>): Promise<unknown>
  useSkipTurn(): void
  useBoardPower(index: number, targetSquare?: Square): void
  pickRogueOffer(id: RogueItemId): void
  rerollDraft(): void
  toggleWarn(): void
  resign(): void
  finishCalibration(): void
  acceptMate(): void
  close(): void
}

let epoch = 0
let ticker: ReturnType<typeof setInterval> | undefined
let lastTick = 0
let evalAbort: AbortController | null = null

/** Reloj en vivo sin persistencia: evita serializar toda la partida a localStorage 10 veces por segundo. */
export const useClock = create<{ clocks: { w: number; b: number } | null }>(() => ({ clocks: null }))

const evaluate = (fen: string, signal?: AbortSignal, searchmoves?: string[] | null) =>
  analyst().analyze(fen, searchmoves ? { ...LIVE_SEARCH, searchmoves } : LIVE_SEARCH, signal)
const cancelEval = () => {
  evalAbort?.abort()
  evalAbort = null
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const other = (c: 'w' | 'b') => (c === 'w' ? 'b' : 'w')

export const currentFen = (s: Pick<GameState, 'moves' | 'config'>) => s.moves.at(-1)?.after ?? s.config?.startFen ?? START_FEN
const turnOf = (fen: string) => fen.split(' ')[1] as 'w' | 'b'

const boardRecord = (before: string, after: string, mods?: BoardMod[]): MoveRecord => ({
  uci: `${FEN_MOVE_PREFIX}${after}`, san: '★', before, after, points: 0, ...(mods ? { mods } : {}),
})

/** La partida justo antes de la jugada `index`, conservando los cambios de tablero de los objetos ya elegidos. */
function rewound(s: Pick<GameState, 'moves' | 'config'>, index: number): Pick<GameState, 'moves' | 'statuses'> {
  const { before, statuses = [] } = s.moves[index]
  const moves = s.moves.slice(0, index)
  const mods = s.moves.slice(index).flatMap((m) => m.mods ?? [])
  const color = s.config!.color
  const after = mods.length ? applyMods(before, color, mods) : before
  if (after !== before) moves.push(boardRecord(before, after, mods))
  return { moves, statuses: pruneStatuses(after, color, statuses) }
}

const silenced = (c: GameConfig) => c.pureBonus || c.rival.mods.includes('silence')

/**
 * La valoración de las jugadas se reserva para el análisis; en partida solo la enseña la mejora Veredicto.
 * La prueba de nivel la enseña siempre: de ella sale el ELO que se va estimando.
 * Todo lo que delate si una jugada fue buena o mala (insignia, sonido, frase del rival) debe consultar esto.
 */
export const showsVerdict = (c: GameConfig, upgrades: Upgrades) =>
  c.mode === 'calibration' || (upgrades.verdict > 0 && c.curse !== 'blind_eval' && !silenced(c))

export function effectiveElo(
  baseElo: number,
  eloDelta: number,
  tempEloDebuff: { amount: number; movesLeft: number } | null,
): number {
  const raw = baseElo + eloDelta - (tempEloDebuff?.amount ?? 0)
  return Math.min(MAX_ELO, Math.max(MIN_ELO, Math.round(raw / 10) * 10))
}

/** Sin reloj, el tiempo extra se cobra en ayudas. */
const CLOCKLESS_BONUS: Partial<Charges> = { hint: 1, warn: 1 }

export function buildConfig(input: {
  mode: 'free' | 'run' | 'roguelike' | 'calibration'
  rival: Rival
  color: 'w' | 'b'
  minutes?: number
  increment?: number
  timeControl?: TimeControlId
  pure?: boolean
  ambush?: boolean
  round?: number
  curse?: CurseId | null
  isBoss?: boolean
  customFen?: string
  localPvp?: boolean
  endgameId?: string
  captureTimeBonusMs?: number
  chess960?: boolean
}): GameConfig {
  const { rival } = input
  const mods: ModId[] = input.pure ? [...rival.mods, 'silence'] : rival.mods
  const color = mods.includes('black') || rival.bossRule === 'white_first' ? 'b' : input.color
  const profile = useProfile.getState()
  const minutes = input.mode === 'calibration' ? 0 : (input.minutes ?? 0)
  const blitz = mods.includes('blitz')
  const curse = input.mode === 'roguelike' ? (input.curse ?? profile.roguelikeRun?.curse ?? null) : null

  let charges: Charges
  let initialFlags: { xray?: boolean; evalbar?: boolean } | undefined
  let initialSkipCharges = 0
  let initialBlunder = 0
  let initialPowers: BoardPowerKind[] = []
  let initialStatuses: PieceStatus[] = []
  let startItems: RogueItemId[] = []
  let captureTimeBonusMs = 0
  let forcedClockMinutes = 0
  let fen = input.mode === 'calibration' ? START_FEN : (input.customFen ?? startFen(input.ambush ? [...mods, 'maimed'] : mods, color))
  if (rival.bossRule === 'no_castle' && fen.includes('KQkq')) {
    fen = fen.replace('KQkq', '-')
  }

  if (input.mode === 'calibration' || input.localPvp) {
    charges = { ...ZERO_CHARGES }
  } else if (input.mode === 'roguelike') {
    const runItems = profile.roguelikeRun?.runItems ?? []
    startItems = profile.roguelikeRun?.nextItems ?? []
    const classId = profile.roguelikeRun?.classId ?? 'classic'
    const begin = roundStart(runItems, startItems, classId)
    charges = begin.charges
    initialSkipCharges = begin.skipTurns
    initialBlunder = begin.blunders
    initialPowers = begin.powers
    if (classId === 'clockmaker') {
      captureTimeBonusMs = 12_000
      forcedClockMinutes = 5
    }
    const sighted = curse !== 'blind_eval'
    initialFlags = { xray: sighted && begin.xray, evalbar: sighted && begin.evalbar }
    const seed = profile.roguelikeRun?.seed
    const rng = seed ? seededRng(`${seed}-fen-${input.round ?? 1}`) : Math.random
    fen = roguelikeStartFen(curse, color, begin.mods, rng)
    if (rival.bossRule === 'no_castle') fen = fen.replace(/ [KQkq]+ /, ' - ')
    initialStatuses = startStatuses(fen, color, runItems, startItems)
  } else {
    const relics = input.mode === 'run' ? (profile.run?.relics ?? []) : []
    charges = gameCharges(profile.upgrades, relics, mods, profile.equipped)
  }

  const clock = curse === 'blitz3'
    ? { player: 3 * 60_000, rival: 0, inc: 0 }
    : forcedClockMinutes
      ? { player: forcedClockMinutes * 60_000, rival: 0, inc: 0 }
      : blitz
        ? { player: 5 * 60_000, rival: 0, inc: 0 }
        : minutes
          ? { player: minutes * 60_000, rival: minutes * 60_000, inc: (input.increment ?? 0) * 1000 }
          : null

  const startEffects = startItems.map((id) => rogueItemById(id).effect)
  for (const { clockSelfSec } of startEffects) {
    if (!clockSelfSec) continue
    if (clock) clock.player += clockSelfSec * 1000
    else charges = addCharges(charges, CLOCKLESS_BONUS)
  }
  const tempElos = startEffects.flatMap((fx) => fx.tempElo ?? [])

  const timeControl: TimeControlId = input.timeControl
    ?? (curse === 'blitz3'
      ? 'blitz3'
      : forcedClockMinutes || blitz
        ? 'blitz5'
        : timeControlForClock(minutes, input.increment ?? 0))

  return {
    id: crypto.randomUUID(),
    mode: input.mode,
    timeControl,
    rival,
    color,
    startFen: fen,
    charges,
    clock,
    pureBonus: !!input.pure,
    roundNumber: input.round,
    curse,
    isBoss: input.isBoss,
    initialFlags,
    initialSkipCharges,
    initialBlunder,
    initialPowers,
    initialStatuses,
    initialEloDelta: startEffects.reduce((sum, fx) => sum + (fx.eloDelta ?? 0), 0),
    initialTempElo: tempElos.length
      ? { amount: tempElos.reduce((sum, t) => sum + t.amount, 0), movesLeft: Math.max(...tempElos.map((t) => t.moves)) }
      : undefined,
    startItems,
    localPvp: !!input.localPvp,
    endgameId: input.endgameId,
    captureTimeBonusMs: captureTimeBonusMs || undefined,
    chess960: !!input.chess960,
  }
}

export const useGame = create<GameState>()(
  persist(
    (set, get) => {
      const isPlayerTurn = () => {
        const cfg = get().config!
        return cfg.localPvp ? true : turnOf(currentFen(get())) === cfg.color
      }
      const fail = (e: unknown) => {
        if (e instanceof DOMException && e.name === 'AbortError') return
        set({ thinking: false, tentative: null, error: e instanceof Error ? e.message : String(e) })
      }

      function startClock() {
        clearInterval(ticker)
        const initial = get().clocks
        useClock.setState({ clocks: initial })
        if (!initial) return
        lastTick = Date.now()
        ticker = setInterval(() => {
          const s = get()
          const now = Date.now()
          const elapsed = now - lastTick
          lastTick = now
          const live = useClock.getState().clocks
          if (s.status !== 'playing' || s.pendingDraft || !live || !s.config?.clock) return
          const turn = turnOf(currentFen(s))
          if (turn !== s.config.color && !s.config.clock.rival) return
          const left = Math.max(0, live[turn] - elapsed)
          const next = { ...live, [turn]: left }
          useClock.setState({ clocks: next })
          if (!left) {
            set({ clocks: next })
            void finish(turn === s.config.color ? 'loss' : 'win', 'tiempo agotado')
          }
        }, 100)
      }

      function refreshEval() {
        cancelEval()
        const mine = epoch
        const fen = currentFen(get())
        set({ brilliantMove: null })
        const ctrl = new AbortController()
        evalAbort = ctrl
        const { config, statuses } = get()
        evaluate(fen, ctrl.signal, config && restrictedMoves(fen, config.color, statuses)).then((a) => {
          const s = get()
          if (mine !== epoch || currentFen(s) !== fen) return
          const score = toWhite(a.lines[0], fen)
          const mover = winPercent(a.lines[0])
          let brilliantMove: string | null = null
          if (s.config && turnOf(fen) === s.config.color && s.charges.brilliant > 0) {
            const best = a.lines[0]?.pv[0]
            const gap = a.lines[1] ? mover - winPercent(a.lines[1]) : 100
            if (best && mover < 90 && mover > 15 && gap >= 15 && isSacrifice(fen, best)) {
              brilliantMove = best
            }
          }
          set({ whiteScore: score, whiteWin: turnOf(fen) === 'w' ? mover : 100 - mover, brilliantMove })
        }, fail)
      }

      async function classify(index: number) {
        const record = get().moves[index]
        if (!record || record.cls || isSpecialMove(record.uci)) return
        const { config } = get()
        const [before, after] = [await evaluate(record.before), await evaluate(record.after, undefined, record.replies)]
        const prev = get().moves[index - 1]
        const verdict = classifyMove({
          uci: record.uci,
          before,
          after,
          previousLoss: prev && !isSpecialMove(prev.uci) ? prev.loss : undefined,
          isBook: isBookPosition(record.after),
        })
        // Dejar una pieza al alcance de otra paralizada no es un sacrificio, ni tiene mérito encontrarlo.
        if (record.replies && (verdict.cls === 'brillante' || verdict.cls === 'genial')) verdict.cls = 'excelente'
        const s = get()
        if (s.moves[index]?.uci !== record.uci || s.moves[index].before !== record.before || s.config !== config) return
        const mine = turnOf(record.before) === s.config!.color
        const points = mine ? movePoints(verdict.cls, verdict.winBefore, !!record.assisted) : 0
        const moves = s.moves.slice()
        moves[index] = { ...s.moves[index], cls: verdict.cls, loss: verdict.loss, best: before.lines[0].pv[0], points }
        if (mine && s.config!.mode === 'calibration') {
          const classifiedMineCount = moves
            .slice(0, index + 1)
            .filter((m) => !isSpecialMove(m.uci) && turnOf(m.before) === s.config!.color && m.cls).length
          const current = effectiveElo(s.config!.rival.elo, s.eloDelta, null)
          const next = nextCalibrationElo(current, verdict.cls, classifiedMineCount)
          set({ moves, eloDelta: next - s.config!.rival.elo })
        } else {
          const blunderQuote =
            mine &&
            showsVerdict(s.config!, useProfile.getState().upgrades) &&
            !s.config!.localPvp &&
            s.status === 'playing' &&
            (verdict.cls === 'grave' || verdict.cls === 'error') &&
            Math.random() < 0.45
              ? rivalQuote('blunder')
              : undefined
          set({ moves, ...(blunderQuote ? { notice: blunderQuote } : {}) })
        }
        if (!mine) return
        if (verdict.cls === 'brillante') useProfile.getState().unlockRogueItems(['colapso_rival'])
        if (verdict.cls === 'genial') useProfile.getState().unlockRogueItems(['tec_genial'])
        if (verdict.cls !== 'brillante' && verdict.cls !== 'genial') return
        if (s.status === 'playing' && showsVerdict(s.config!, useProfile.getState().upgrades)) play('brilliant')
        if (s.config!.mode === 'run' && useProfile.getState().run?.relics.includes('spark') && !silenced(s.config!)) {
          set({ charges: { ...get().charges, hint: get().charges.hint + 1 } })
        }
      }

      function availableRoguePool(s: GameState, extraExclude: readonly RogueItemId[] = []): RogueItemId[] {
        const profile = useProfile.getState()
        const picked = new Set([
          ...(profile.roguelikeRun?.pickedItems ?? []),
          ...(profile.roguelikeRun?.runItems ?? []),
          ...s.matchItems,
          ...extraExclude,
        ])
        const fen = currentFen(s)
        return profile.unlockedRogueItems.filter((id) => {
          // Ningún objeto (pasivo ni activo) vuelve a salir una vez elegido en esta run.
          if (picked.has(id)) return false
          const { xray, evalbar, ...rest } = rogueItemById(id).effect
          const redundant = (!xray || s.matchFlags.xray) && (!evalbar || s.matchFlags.evalbar)
          if (redundant && !Object.keys(rest).length) return false
          return hasEffectNow(id, fen, s.config!.color)
        })
      }

      /** Añade la jugada y devuelve true si toca turno del rival. */
      function commit(uci: string): boolean {
        const s = get()
        const chess = replay(s.config!.startFen, s.moves.map((m) => m.uci))
        const before = chess.fen()
        const mine = chess.turn() === s.config!.color
        const move = chess.move(uciParts(uci))
        const record: MoveRecord = {
          uci: move.lan, san: move.san, before, after: chess.fen(), points: 0,
          assisted: mine && s.hint?.uci === move.lan,
          ...(s.statuses.length ? { statuses: s.statuses } : {}),
        }
        const liveClocks = useClock.getState().clocks ?? s.clocks
        let clocks = liveClocks && { ...liveClocks, [move.color]: liveClocks[move.color] + s.config!.clock!.inc }
        let notice: string | null = null

        // Regla de jefe: Ladrón de tiempo roba 10 s al jugador cada vez que el rival da jaque.
        if (!mine && !s.config!.localPvp && chess.inCheck() && s.config!.rival.bossRule === 'time_thief' && clocks) {
          const pColor = s.config!.color
          clocks = { ...clocks, [pColor]: Math.max(0, clocks[pColor] - 10_000) }
          notice = 'Ladrón de tiempo: −10 s.'
        } else if (!mine && !s.config!.localPvp && chess.inCheck() && s.config!.mode !== 'calibration') {
          notice = rivalQuote('check')
        }
        useClock.setState({ clocks })

        let charges = { ...s.charges }
        const profile = useProfile.getState()
        const relics = s.config!.mode === 'run' ? (profile.run?.relics ?? []) : []
        const runItems = s.config!.mode === 'roguelike' ? (profile.roguelikeRun?.runItems ?? []) : []

        if (mine && move.captured && clocks && s.config!.captureTimeBonusMs) {
          clocks = { ...clocks, [s.config!.color]: clocks[s.config!.color] + s.config!.captureTimeBonusMs }
          useClock.setState({ clocks })
          notice = `+${Math.round(s.config!.captureTimeBonusMs / 1000)} s por captura.`
        }
        if (mine && move.captured === 'q' && relics.includes('fang') && !silenced(s.config!)) charges.rewind++

        // Segunda oportunidad (Roguelike Q4): intercepta un jaque mate del rival una vez por run.
        if (
          !mine &&
          chess.isCheckmate() &&
          runItems.some((id) => rogueItemById(id).effect.secondChance) &&
          !profile.roguelikeRun?.secondChanceUsed
        ) {
          const mineIndex = s.moves.findLastIndex((m) => !isSpecialMove(m.uci) && turnOf(m.before) === s.config!.color)
          if (mineIndex >= 0) {
            epoch++
            cancelEval()
            profile.markSecondChanceUsed()
            set({
              ...rewound(s, mineIndex),
              status: 'playing',
              reason: '',
              tentative: null,
              warning: null,
              hint: null,
              intent: null,
              eloDelta: s.eloDelta - 100,
              notice: 'Segunda oportunidad: −100 ELO rival.',
            })
            play('rewind')
            lastTick = Date.now()
            refreshEval()
            return false
          }
        }

        const nextMoves = [...s.moves, record]
        let skipRivalNext = s.skipRivalNext
        let skipTurnCharges = s.skipTurnCharges
        let skipped = false
        let fen = chess.fen()
        let statuses = statusesAfter(s.statuses, move, s.config!.color, fen)
        let forceBlunderLeft = s.forceBlunderLeft
        const boardPowers = [...s.boardPowers]
        const procs = { ...s.procs }

        const reason = endReason(chess)

        // Comprobación en vivo de misiones de desbloqueo Roguelike (en cualquier modo).
        const myMoves = nextMoves.filter((m) => !isSpecialMove(m.uci) && turnOf(m.before) === s.config!.color)
        const unlockedNow = evaluateMoveMissions(
          {
            mine,
            playerColor: s.config!.color,
            move,
            opening: openingName(nextMoves.map((m) => m.after)),
            playerMoveCount: myMoves.length,
            playerCaptures: myMoves.filter((m) => m.san.includes('x')).length,
            playerChecks: myMoves.filter((m) => m.san.includes('+') || m.san.includes('#')).length,
            bookMoves: myMoves.filter((m) => isBookPosition(m.after)).length,
            isCheckmate: chess.isCheckmate(),
          },
          profile.unlockedRogueItems,
        )
        if (unlockedNow.length) profile.unlockRogueItems(unlockedNow)

        // Efectos automáticos de los objetos: al capturar, al dar jaque, cada varias jugadas…
        const fired: string[] = []
        if (!reason && s.config!.mode === 'roguelike') {
          const { color } = s.config!
          const event = { move, mine, inCheck: chess.inCheck(), playerMoves: myMoves.length }
          const mods: BoardMod[] = []
          let gold = 0
          for (const id of new Set([...runItems, ...s.matchItems])) {
            const item = rogueItemById(id)
            item.effect.on?.forEach((trigger, i) => {
              const key = `${id}:${i}`
              const used = procs[key] ?? 0
              if ((trigger.limit && used >= trigger.limit) || !triggerFires(trigger, event)) return
              const { gain } = trigger
              procs[key] = used + 1
              fired.push(item.name)
              charges = addCharges(charges, gain.charges)
              skipTurnCharges += gain.skipTurn ?? 0
              forceBlunderLeft += gain.blunder ?? 0
              gold += gain.gold ?? 0
              boardPowers.push(...(gain.powers ?? []))
              mods.push(...(gain.mods ?? []))
              if (gain.freeze) statuses = freezeStrongest(fen, color, statuses, gain.freeze + freezeBonus(runItems))
              if (gain.shield) statuses = addStatus(statuses, { square: move.to, kind: 'shielded', turns: gain.shield })
            })
          }
          const replies = restrictedMoves(fen, color, statuses)
          if (replies) record.replies = replies
          const changed = applyMods(fen, color, mods)
          if (changed !== fen) {
            nextMoves.push(boardRecord(fen, changed, mods))
            fen = changed
            statuses = pruneStatuses(fen, color, statuses)
          }
          if (gold) profile.addRoguelikeGold(gold)
          if (fired.length) notice = `¡${[...new Set(fired)].join(', ')}!${gold ? ` +${gold} oro.` : ''}`
        }

        // Si el jugador tenía armado Doble turno y la partida sigue, intentamos saltar el turno del rival.
        if (mine && !reason && skipRivalNext) {
          const flipped = passTurn(fen)
          skipRivalNext = false
          if (flipped) {
            nextMoves.push({ uci: PASS_MOVE, san: '—', before: fen, after: flipped, points: 0 })
            skipped = true
            notice = 'Doble turno.'
          } else {
            skipTurnCharges++
            notice = 'Rival en jaque: doble turno devuelto.'
          }
        }

        // Comprobar disparadores de draft en modo Roguelike tras jugada propia.
        let pendingDraft = s.pendingDraft
        let draftsCount = s.draftsCount
        let lastDraftMove = s.lastDraftMove
        if (mine && !reason && s.config!.mode === 'roguelike') {
          const trigger = checkRogueTrigger({
            playerMoves: myMoves.length,
            lastDraftMove,
            draftsCount,
            captured: move.captured,
            promoted: !!move.promotion,
          })
          if (trigger) {
            const pool = availableRoguePool(s)
            const count = profile.upgrades.choice ? 4 : 3
            const seed = profile.roguelikeRun?.seed
            const rng = seed ? seededRng(`${seed}-d-${s.config!.roundNumber ?? 1}-${draftsCount}`) : Math.random
            const offers = rollRogueOffers(pool, count, trigger.minQuality, rng)
            if (offers.length > 0) {
              pendingDraft = { offers, reason: trigger.reason, minQuality: trigger.minQuality, d6Used: false }
              draftsCount++
              lastDraftMove = myMoves.length
            }
          }
        }

        set({
          moves: nextMoves,
          tentative: null,
          warning: null,
          hint: null,
          intent: null,
          clocks,
          charges,
          skipRivalNext,
          skipTurnCharges,
          forceBlunderLeft,
          boardPowers,
          statuses,
          procs,
          pendingDraft,
          draftsCount,
          lastDraftMove,
          notice,
        })
        play(skipped || fired.length ? 'power' : move.promotion ? 'promote' : chess.inCheck() ? 'check' : move.captured ? 'capture' : 'move')
        classify(s.moves.length).catch(fail)
        refreshEval()

        if (!reason) return !s.config!.localPvp && !skipped && !pendingDraft
        if (!chess.isCheckmate()) void finish('draw', reason)
        else if (s.config!.localPvp) void finish(move.color === 'w' ? 'win' : 'loss', reason)
        else if (mine) void finish('win', reason)
        else if (get().charges.rewind > 0) set({ status: 'mated', reason })
        else void finish('loss', reason)
        return false
      }

      async function rivalTurn() {
        const mine = epoch
        const s = get()
        const { config } = s
        if (!config || s.pendingDraft || s.status !== 'playing') return
        const fen = currentFen(s)
        set({ thinking: true })
        try {
          const allowed = restrictedMoves(fen, config.color, s.statuses)
          const known = s.forceBlunderLeft === 0 && s.moves.length < 10
            ? personalityBookMove(fen, config.rival.personality)
            : null
          const bookMove = known && (!allowed || allowed.includes(known)) ? known : null
          let chosen: string
          if (bookMove) {
            await wait(350 + Math.random() * 350)
            if (mine !== epoch) return
            chosen = bookMove
          } else {
            const elo = effectiveElo(config.rival.elo, s.eloDelta, s.tempEloDebuff)
            const plan = botPlan(elo)
            const legal = allowed ?? new Chess(fen).moves({ verbose: true }).map((m) => m.lan)
            // Con fuerza limitada el motor solo da una jugada: para fallar hace falta ver varias.
            const searchOpts = {
              ...(s.forceBlunderLeft > 0 ? { depth: 8, multipv: 16 } : plan.search),
              ...(allowed ? { searchmoves: allowed } : {}),
            }
            const [result] = await Promise.all([botPlayer().analyze(fen, searchOpts), wait(450 + Math.random() * 500)])
            if (mine !== epoch) return

            chosen = s.forceBlunderLeft > 0 ? pickBlunder(result.lines) : pickMove(result.lines, legal, plan)
          }

          const debuff = get().tempEloDebuff
          const nextDebuff = debuff && debuff.movesLeft > 1 ? { ...debuff, movesLeft: debuff.movesLeft - 1 } : null
          set({ thinking: false, forceBlunderLeft: Math.max(0, get().forceBlunderLeft - 1), tempEloDebuff: nextDebuff })
          commit(chosen)
        } catch (e) {
          if (mine === epoch) fail(e)
        }
      }

      async function finish(outcome: Outcome, reason: string, manualCalibration = false) {
        const mine = ++epoch
        cancelEval()
        clearInterval(ticker)
        const liveClocks = useClock.getState().clocks
        set({
          status: 'over', outcome, reason, thinking: false, tentative: null, warning: null, pendingDraft: null,
          skipRivalNext: false, reward: null, error: null, notice: null,
          ...(liveClocks ? { clocks: liveClocks } : {}),
        })
        play(outcome === 'win' ? 'win' : outcome === 'loss' ? 'loss' : 'move')
        try {
          for (let i = 0; i < get().moves.length; i++) await classify(i)
        } catch {
          // Sin motor no hay clasificación, pero el resultado de la partida cuenta igual.
        }
        if (mine !== epoch) return
        settle(outcome, reason, manualCalibration)
      }

      function settle(outcome: Outcome, reason: string, manualCalibration = false) {
        const { config, moves, usedAid, matchItems, eloDelta, whiteWin } = get()
        if (!config) return
        const profile = useProfile.getState()
        const mineMoves = moves.filter((m) => !isSpecialMove(m.uci) && turnOf(m.before) === config.color)

        if (config.mode === 'calibration') {
          const losses = mineMoves
            .filter((m) => m.loss !== undefined && m.cls !== 'libro' && m.cls !== 'forzada')
            .map((m) => m.loss!)
          const liveElo = effectiveElo(config.rival.elo, eloDelta, null)
          const playerWinPercent = config.color === 'w' ? whiteWin : 100 - whiteWin
          const finalElo = finalizeCalibrationElo({
            initialElo: config.rival.elo,
            liveElo,
            losses,
            outcome: manualCalibration ? 'finished' : outcome,
            playerMoves: mineMoves.length,
            playerWinPercent,
          })
          const puzzles: Puzzle[] = mineMoves
            .filter((m) => m.cls && BAD_CLASSES.includes(m.cls) && m.best)
            .map((m) => ({ id: `${config.id}-${m.before}`, fen: m.before, best: m.best!, played: m.uci, date: Date.now(), solved: false }))
          const targetTc = get().calibrationFromOnboarding ? undefined : config.timeControl
          profile.completeCalibration(finalElo, targetTc)
          profile.recordGame(
            {
              id: config.id,
              date: Date.now(),
              mode: 'calibration',
              timeControl: targetTc,
              white: config.color === 'w' ? 'Tú' : config.rival.name,
              black: config.color === 'b' ? 'Tú' : config.rival.name,
              rivalElo: liveElo,
              playerColor: config.color,
              startFen: config.startFen,
              moves: moves.map((m) => m.uci),
              result: manualCalibration
                ? '*'
                : outcome === 'draw'
                  ? '1/2-1/2'
                  : (outcome === 'win') === (config.color === 'w')
                    ? '1-0'
                    : '0-1',
              outcome: manualCalibration ? undefined : outcome,
              reason,
              points: 0,
              opening: openingName(moves.map((m) => m.after)),
            },
            { rated: false, brilliants: 0, puzzles },
          )
          set({
            reward: { moves: 0, result: 0, factors: [], total: 0 },
            calibratedElo: finalElo,
            ratingChange: finalElo - config.rival.elo,
          })
          return
        }
        const purses = config.mode === 'run' ? (profile.run?.relics.filter((r) => r === 'purse').length ?? 0) : 0
        const roundMult = config.mode === 'roguelike' ? roguelikeRoundMultiplier(config.roundNumber ?? 1) : 1
        const matchBonus = config.mode === 'roguelike'
          ? matchItems.map(rogueItemById).filter((i) => i.scope !== 'run').reduce((acc, i) => acc * (i.effect.pointsMult ?? 1), 1)
          : 1
        const runBonus = config.mode === 'roguelike'
          ? (profile.roguelikeRun?.runItems ?? []).reduce((acc, id) => acc * (rogueItemById(id).effect.pointsMult ?? 1), 1)
          : 1

        const strongMoves = mineMoves.filter((m) => m.cls && ['brillante', 'genial', 'mejor', 'excelente'].includes(m.cls)).length
        const endUnlocks = evaluateMatchEndMissions(
          {
            outcome,
            playerColor: config.color,
            rivalElo: config.rival.elo,
            playerMoves: mineMoves.length,
            usedAid,
            strongMoves,
          },
          profile.unlockedRogueItems,
        )
        if (endUnlocks.length) profile.unlockRogueItems(endUnlocks)

        const tc = config.timeControl ?? DEFAULT_TIME_CONTROL
        const oldRating = profile.ratings[tc] ?? profile.rating
        const reward = computeReward({
          movePoints: mineMoves.reduce((s, m) => s + m.points, 0),
          playerMoves: mineMoves.length,
          outcome,
          rivalElo: config.rival.elo,
          playerElo: oldRating,
          extra: [
            ...config.rival.mods.map((m) => ({ label: MODS[m].name, value: MODS[m].points })),
            { label: 'Sin ayudas', value: config.pureBonus ? 1.3 : 1 },
            { label: 'Bolsa sin fondo', value: Math.pow(1.25, purses) },
            { label: `Ronda ${config.roundNumber ?? 1}`, value: roundMult },
            { label: 'Cartas de partida', value: Number(matchBonus.toFixed(2)) },
            { label: 'Pasivas de run', value: Number(runBonus.toFixed(2)) },
            { label: 'Codicia', value: 1 + 0.1 * profile.upgrades.greed },
          ],
        })
        const puzzles: Puzzle[] = mineMoves
          .filter((m) => m.cls && BAD_CLASSES.includes(m.cls) && m.best)
          .map((m) => ({ id: `${config.id}-${m.before}`, fen: m.before, best: m.best!, played: m.uci, date: Date.now(), solved: false }))
        if (config.endgameId) {
          const passed = outcome === 'win' || (config.endgameId === 'philidor_defense' && outcome === 'draw')
          if (passed) profile.markEndgameCompleted(config.endgameId)
        }
        const rivalName = config.localPvp ? 'Negras' : config.rival.name
        const whiteName = config.localPvp ? 'Blancas' : (config.color === 'w' ? 'Tú' : rivalName)
        const blackName = config.localPvp ? 'Negras' : (config.color === 'b' ? 'Tú' : rivalName)
        const uneven = config.startFen !== startFen([], config.color)
        const rated = !config.localPvp && !config.endgameId && config.mode !== 'roguelike' && !uneven && !(usedAid && outcome === 'win')
        profile.recordGame(
          {
            id: config.id, date: Date.now(), mode: config.mode, timeControl: tc,
            white: whiteName, black: blackName,
            rivalElo: config.localPvp ? undefined : config.rival.elo, playerColor: config.color, startFen: config.startFen,
            moves: moves.map((m) => m.uci),
            result: outcome === 'draw' ? '1/2-1/2' : (outcome === 'win') === (config.color === 'w') ? '1-0' : '0-1',
            outcome, reason, points: config.localPvp ? 0 : reward.total, opening: openingName(moves.map((m) => m.after)),
          },
          { rated, brilliants: config.localPvp ? 0 : mineMoves.filter((m) => m.cls === 'brillante').length, puzzles: config.localPvp ? [] : puzzles },
        )
        const updated = useProfile.getState()
        set({
          reward: config.localPvp ? { moves: 0, result: 0, factors: [], total: 0 } : reward,
          ratingChange: rated ? (updated.ratings[tc] ?? updated.rating) - oldRating : 0,
        })
      }

      return {
        config: null, moves: [], status: 'idle', outcome: null, reason: '',
        charges: { ...ZERO_CHARGES }, usedAid: false, thinking: false,
        tentative: null, warning: null, warnOn: true, hint: null, intent: null, brilliantMove: null,
        whiteWin: 50, whiteScore: { cp: 0 }, clocks: null, reward: null, ratingChange: 0, calibratedElo: null, calibrationFromOnboarding: false, error: null, notice: null,
        eloDelta: 0, tempEloDebuff: null, skipTurnCharges: 0, skipRivalNext: false, forceBlunderLeft: 0,
        boardPowers: [], statuses: [], procs: {}, matchFlags: {}, matchItems: [], pendingDraft: null, draftsCount: 0, lastDraftMove: 0,

        start: (config) => {
          epoch++
          const c = config.clock
          const fromOnboarding = config.mode === 'calibration' && !useProfile.getState().onboarded
          const startNotice = !config.localPvp && config.mode !== 'calibration' && !config.endgameId
            ? rivalQuote('start')
            : null
          set({
            config, moves: [], status: 'playing', outcome: null, reason: '', charges: { ...ZERO_CHARGES, ...config.charges }, usedAid: false,
            thinking: false, tentative: null, warning: null, hint: null, intent: null, brilliantMove: null, whiteWin: 50, whiteScore: { cp: 0 },
            clocks: c && { [config.color]: c.player, [other(config.color)]: c.rival } as { w: number; b: number },
            reward: null, ratingChange: 0, calibratedElo: null, calibrationFromOnboarding: fromOnboarding, error: null, notice: startNotice,
            eloDelta: config.initialEloDelta ?? 0, tempEloDebuff: config.initialTempElo ?? null, skipTurnCharges: config.initialSkipCharges ?? 0, skipRivalNext: false, forceBlunderLeft: config.initialBlunder ?? 0,
            boardPowers: config.initialPowers ?? [], statuses: config.initialStatuses ?? [], procs: {},
            matchFlags: config.initialFlags ?? {}, matchItems: config.startItems ?? [], pendingDraft: null, draftsCount: 0, lastDraftMove: 0,
          })
          startClock()
          refreshEval()
          if (!config.localPvp && !isPlayerTurn()) void rivalTurn()
        },

        resume: () => {
          const s = get()
          if (!s.config) return
          epoch++
          set({
            thinking: false, tentative: null, warning: null, error: null, brilliantMove: null,
            charges: { ...ZERO_CHARGES, ...s.charges },
            config: {
              ...s.config,
              timeControl: s.config.timeControl ?? DEFAULT_TIME_CONTROL,
              charges: { ...ZERO_CHARGES, ...s.config.charges },
            },
          })
          if (s.status === 'over' && !s.reward) return void finish(s.outcome!, s.reason)
          if (s.status !== 'playing') return
          startClock()
          refreshEval()
          if (!s.pendingDraft && !isPlayerTurn()) void rivalTurn()
        },

        playerMove: async (uci) => {
          const s = get()
          if (s.status !== 'playing' || s.thinking || s.tentative || s.pendingDraft || !isPlayerTurn()) return
          if (s.warnOn && s.charges.warn > 0) {
            cancelEval()
            const mine = epoch
            set({ tentative: uci })
            try {
              const chess = new Chess(currentFen(s))
              const before = await evaluate(chess.fen())
              const move = chess.move(uciParts(uci))
              const { color } = s.config!
              const statuses = statusesAfter(s.statuses, move, color, chess.fen())
              const after = await evaluate(chess.fen(), undefined, restrictedMoves(chess.fen(), color, statuses))
              if (mine !== epoch) return
              const { loss } = classifyMove({ uci, before, after })
              if (loss >= 10) {
                play('warn')
                set({ warning: { uci, loss }, charges: { ...get().charges, warn: get().charges.warn - 1 }, usedAid: true })
                return
              }
            } catch (e) {
              return fail(e)
            }
          }
          if (commit(uci)) void rivalTurn()
        },

        confirmWarning: (accept) => {
          const { warning, status } = get()
          if (!warning || status !== 'playing') return
          if (!accept) return set({ warning: null, tentative: null })
          if (commit(warning.uci)) void rivalTurn()
        },

        use: async (charge) => {
          const s = get()
          if (!s.config || s.thinking || s.tentative || s.pendingDraft) return
          const spend = () => set({ charges: { ...get().charges, [charge]: get().charges[charge] - 1 }, usedAid: true })
          const fen = currentFen(s)

          if (charge === 'rewind') {
            const mineIndex = s.moves.findLastIndex((m) => !isSpecialMove(m.uci) && turnOf(m.before) === s.config!.color)
            if (s.charges.rewind < 1 || mineIndex < 0 || (s.status !== 'playing' && s.status !== 'mated')) return
            epoch++
            cancelEval()
            spend()
            set({
              ...rewound(s, mineIndex), status: 'playing', reason: '',
              hint: null, intent: null, error: null, notice: null, skipRivalNext: false,
            })
            play('rewind')
            lastTick = Date.now()
            refreshEval()
            return
          }
          if (s.status !== 'playing' || !isPlayerTurn()) return
          const mine = epoch
          try {
            if (charge === 'hint') {
              if (s.hint) return set({ hint: { ...s.hint, full: true } })
              if (s.charges.hint < 1) return
              cancelEval()
              const best = (await evaluate(fen)).lines[0].pv[0]
              if (mine !== epoch || currentFen(get()) !== fen || get().hint) return
              spend()
              set({ hint: { uci: best, full: false } })
            } else if (charge === 'oracle') {
              if (s.charges.oracle < 1) return
              cancelEval()
              const best = (await evaluate(fen)).lines[0].pv[0]
              if (!best || mine !== epoch || currentFen(get()) !== fen) return
              spend()
              set({ hint: { uci: best, full: true }, notice: 'Mejor jugada.' })
            } else if (charge === 'hourglass') {
              if (s.charges.hourglass < 1) return
              const liveClocks = useClock.getState().clocks ?? s.clocks
              if (!liveClocks) return set({ notice: 'Solo en partidas con reloj.' })
              const next = { ...liveClocks, [s.config.color]: liveClocks[s.config.color] + 60_000 }
              useClock.setState({ clocks: next })
              spend()
              set({ clocks: next, notice: '+60 s.' })
              play('move')
            } else if (charge === 'blunder') {
              if (s.charges.blunder < 1) return
              spend()
              set({ forceBlunderLeft: s.forceBlunderLeft + 1, notice: 'Despiste activo.' })
              play('move')
            } else if (charge === 'brilliant') {
              if (s.charges.brilliant < 1 || !s.brilliantMove) return
              spend()
              set({ hint: { uci: s.brilliantMove, full: true }, brilliantMove: null, notice: '¡Brillante!' })
              play('brilliant')
            } else {
              if (s.charges.intent < 1 || s.intent) return
              const flipped = passTurn(fen)
              if (!flipped) return set({ error: 'Estás en jaque.' })
              cancelEval()
              const best = (await evaluate(flipped, undefined, restrictedMoves(flipped, s.config.color, s.statuses))).lines[0].pv[0]
              if (!best || mine !== epoch || currentFen(get()) !== fen || get().intent) return
              spend()
              set({ intent: best })
            }
          } catch (e) {
            fail(e)
          }
        },

        useSkipTurn: () => {
          const s = get()
          if (!s.config || s.status !== 'playing' || s.thinking || s.tentative || s.pendingDraft || !isPlayerTurn()) return
          if (s.skipRivalNext) {
            set({ skipRivalNext: false, skipTurnCharges: s.skipTurnCharges + 1, notice: null })
            return
          }
          if (s.skipTurnCharges < 1) return
          set({
            skipRivalNext: true,
            skipTurnCharges: s.skipTurnCharges - 1,
            notice: 'Doble turno listo.',
          })
        },

        useBoardPower: (index, targetSquare) => {
          const s = get()
          if (!s.config || s.status !== 'playing' || s.thinking || s.tentative || s.pendingDraft || !isPlayerTurn()) return
          const kind = s.boardPowers[index]
          if (!kind) return
          const fen = currentFen(s)
          const { color } = s.config
          const res = applyBoardPower(fen, color, kind, targetSquare, s.config.startFen)
          if ('error' in res) {
            set({ notice: res.error })
            return
          }
          let { statuses } = s
          if (res.status) {
            const bonus = res.status.kind === 'frozen' ? freezeBonus(useProfile.getState().roguelikeRun?.runItems ?? []) : 0
            statuses = addStatus(statuses, { ...res.status, turns: res.status.turns + bonus })
          }
          epoch++
          cancelEval()
          set({
            moves: res.fen === fen ? s.moves : [...s.moves, boardRecord(fen, res.fen)],
            boardPowers: s.boardPowers.filter((_, i) => i !== index),
            statuses: pruneStatuses(res.fen, color, statuses),
            hint: null,
            intent: null,
            notice: res.message,
          })
          play('power')
          refreshEval()
        },

        pickRogueOffer: (id) => {
          const s = get()
          if (!s.config || !s.pendingDraft || !s.pendingDraft.offers.includes(id)) return
          const profile = useProfile.getState()
          const item = rogueItemById(id)
          const fx = item.effect

          const { color } = s.config

          let charges = addCharges(s.charges, fx.charges)
          let clocks = useClock.getState().clocks ?? s.clocks
          if (fx.clockSelfSec) {
            if (clocks) {
              clocks = { ...clocks, [color]: clocks[color] + fx.clockSelfSec * 1000 }
              useClock.setState({ clocks })
            } else {
              charges = addCharges(charges, CLOCKLESS_BONUS)
            }
          }
          if (fx.noWarn) charges.warn = 0

          const sighted = s.config.curse !== 'blind_eval'
          const matchFlags = {
            xray: sighted && (s.matchFlags.xray || fx.xray),
            evalbar: sighted && (s.matchFlags.evalbar || fx.evalbar),
          }
          const tempEloDebuff = fx.tempElo
            ? {
                amount: (s.tempEloDebuff?.amount ?? 0) + fx.tempElo.amount,
                movesLeft: Math.max(s.tempEloDebuff?.movesLeft ?? 0, fx.tempElo.moves),
              }
            : s.tempEloDebuff

          profile.gainRogueItem(id)
          const bonus = freezeBonus(useProfile.getState().roguelikeRun?.runItems ?? [])
          const fen = currentFen(s)
          const after = fx.mods ? applyMods(fen, color, fx.mods) : fen

          set({
            moves: after === fen ? s.moves : [...s.moves, boardRecord(fen, after, fx.mods)],
            statuses: freezePieces(after, color, pruneStatuses(after, color, s.statuses), fx.freeze ?? [], bonus),
            charges,
            matchFlags,
            eloDelta: s.eloDelta + (fx.eloDelta ?? 0),
            tempEloDebuff,
            skipTurnCharges: s.skipTurnCharges + (fx.skipTurn ?? 0),
            forceBlunderLeft: s.forceBlunderLeft + (fx.blunder ?? 0),
            boardPowers: [...s.boardPowers, ...(fx.powers ?? [])],
            clocks,
            matchItems: [...s.matchItems, id],
            pendingDraft: null,
            notice: `${item.name}.`,
          })
          if (after !== fen) refreshEval()
          play('move')
          lastTick = Date.now()
          if (get().status === 'playing' && !isPlayerTurn()) void rivalTurn()
        },

        rerollDraft: () => {
          const s = get()
          if (!s.config || !s.pendingDraft) return
          const profile = useProfile.getState()
          const rr = profile.roguelikeRun
          if (!rr) return
          const hasD6 = rr.runItems.includes('d6')
          const canFreeD6 = hasD6 && !s.pendingDraft.d6Used
          if (!canFreeD6 && rr.rerolls <= 0) return

          const count = profile.upgrades.choice ? 4 : 3
          let pool = availableRoguePool(s, s.pendingDraft.offers)
          if (pool.length < count) pool = availableRoguePool(s)
          const offers = rollRogueOffers(pool, count, s.pendingDraft.minQuality)
          if (!offers.length) return

          if (!canFreeD6) profile.spendRoguelikeReroll()
          set({
            pendingDraft: {
              ...s.pendingDraft,
              offers,
              d6Used: canFreeD6 ? true : s.pendingDraft.d6Used,
            },
          })
          play('move')
        },

        toggleWarn: () => set({ warnOn: !get().warnOn }),
        resign: () => {
          if (get().status === 'playing') void finish('loss', 'abandono')
        },
        finishCalibration: () => {
          const s = get()
          if (s.status !== 'playing' || s.config?.mode !== 'calibration') return
          const playerMoves = s.moves.filter((m) => !isSpecialMove(m.uci) && turnOf(m.before) === s.config!.color).length
          if (playerMoves < CALIBRATION_MIN_MOVES) return
          void finish('draw', 'calibración completada', true)
        },
        acceptMate: () => {
          if (get().status === 'mated') void finish('loss', 'jaque mate')
        },
        close: () => {
          epoch++
          cancelEval()
          clearInterval(ticker)
          useClock.setState({ clocks: null })
          set({
            config: null, moves: [], status: 'idle', reward: null, ratingChange: 0, calibratedElo: null, calibrationFromOnboarding: false, clocks: null,
            thinking: false, tentative: null, warning: null, hint: null, intent: null, brilliantMove: null, error: null, notice: null,
            eloDelta: 0, tempEloDebuff: null, skipTurnCharges: 0, skipRivalNext: false, forceBlunderLeft: 0,
            boardPowers: [], statuses: [], procs: {}, matchFlags: {}, matchItems: [], pendingDraft: null, draftsCount: 0, lastDraftMove: 0,
          })
        },
      }
    },
    {
      name: GAME_STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => gameStorage),
      migrate: (persisted) => (persisted && typeof persisted === 'object' ? persisted : {}),
      partialize: ({
        config, moves, status, outcome, reason, charges, usedAid, warnOn, clocks, reward, ratingChange, calibratedElo, calibrationFromOnboarding, hint,
        eloDelta, tempEloDebuff, skipTurnCharges, skipRivalNext, forceBlunderLeft, boardPowers, statuses, procs, matchFlags, matchItems,
        pendingDraft, draftsCount, lastDraftMove,
      }) => ({
        config, moves, status, outcome, reason, charges, usedAid, warnOn, clocks, reward, ratingChange, calibratedElo, calibrationFromOnboarding, hint,
        eloDelta, tempEloDebuff, skipTurnCharges, skipRivalNext, forceBlunderLeft, boardPowers, statuses, procs, matchFlags, matchItems,
        pendingDraft, draftsCount, lastDraftMove,
      }),
    },
  ),
)

let gameProtectionInitialized = false

export function initGameProtection(): void {
  if (gameProtectionInitialized || typeof window === 'undefined') return
  gameProtectionInitialized = true
  void syncFromVault(GAME_STORAGE_KEY, {
    validate: isPersistedGameEnvelope,
    isPopulated: (parsed) => {
      if (!isPersistedGameEnvelope(parsed)) return false
      const st = (parsed as { state?: { status?: string; config?: unknown } }).state
      return !!st?.config && st.status !== 'idle'
    },
  }).then((recovered) => {
    if (recovered) {
      void useGame.persist.rehydrate()
      useGame.getState().resume()
    }
  })
}

// Sincroniza el reloj en vivo al ocultar o cerrar la pestaña para no perder el tiempo restante.
if (typeof window !== 'undefined') {
  const flushClock = () => {
    const live = useClock.getState().clocks
    const s = useGame.getState()
    if (live && s.status === 'playing' && s.clocks !== live) useGame.setState({ clocks: live })
  }
  window.addEventListener('pagehide', flushClock)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushClock()
  })
}
