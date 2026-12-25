import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import type { MoveClass } from '../lib/classify.ts'
import type { Lang } from '../lib/i18n.ts'
import { PIECE_SETS, type PieceSetId } from '../lib/pieces.ts'
import { newRating, type Outcome } from '../lib/points.ts'
import { rateProblem, START_DEVIATION, type Skill } from '../lib/problemRating.ts'
import { RECENT_PROBLEMS, type ProblemEntry } from '../lib/problems.ts'
import {
  createResilientStorage, readEmergencySnapshot, readEmergencySnapshotAsync, requestPersistentStorage,
  runIntentionalReset, saveEmergencySnapshot, syncFromVault, type SnapshotReason,
} from '../lib/storage.ts'
import {
  advanceRun, DEFAULT_TIME_CONTROL, isLoadoutUpgrade, MAX_EQUIPPED, newRun, NO_UPGRADES, RUN_COMPLETE_POINTS,
  sanitizeEquipped, takeRelic, THEMES, TIME_CONTROL_IDS, UPGRADES, upgradeCost,
  type RelicId, type Run, type TimeControlId, type UpgradeId, type Upgrades,
} from '../lib/rogue.ts'
import {
  advanceRoguelikeRun, dailyDateKey, DEFAULT_UNLOCKED_ROGUE_ITEMS, evaluateProfileMissions, newRoguelikeRun,
  nextRoguelikeRound, rogueItemById, sanitizeUnlockedRogueItems,
  type RogueClassId, type RogueItemId, type RoguelikeRun,
} from '../lib/roguelike.ts'

/** Cola transitoria de cartas recién desbloqueadas para mostrar el pop-up en pantalla. */
export const useUnlocks = create<{
  queue: RogueItemId[]
  push: (ids: RogueItemId[]) => void
  dismiss: () => void
}>((set) => ({
  queue: [],
  push: (ids) =>
    set((s) => {
      const fresh = ids.filter((id) => !s.queue.includes(id))
      return fresh.length ? { queue: [...s.queue, ...fresh] } : s
    }),
  dismiss: () => set((s) => ({ queue: s.queue.slice(1) })),
}))

export interface MoveReview {
  cls: MoveClass
  loss: number
  /** Probabilidad de victoria de las blancas tras la jugada. */
  white: number
  /** Evaluación tras la jugada en centipeones (blancas) o mate con signo. */
  score: { cp?: number; mate?: number }
  best: string
}
export type RatingsByTime = Record<TimeControlId, number>
export type RatedGamesByTime = Record<TimeControlId, number>
export type EloHistoryByTime = Record<TimeControlId, { date: number; elo: number }[]>

export function makeRatings(elo: number): RatingsByTime {
  return Object.fromEntries(TIME_CONTROL_IDS.map((id) => [id, elo])) as RatingsByTime
}
export function makeRatedGames(n = 0): RatedGamesByTime {
  return Object.fromEntries(TIME_CONTROL_IDS.map((id) => [id, n])) as RatedGamesByTime
}
export function makeEloHistories(initial?: { date: number; elo: number }[]): EloHistoryByTime {
  return Object.fromEntries(TIME_CONTROL_IDS.map((id) => [id, initial ? [...initial] : []])) as EloHistoryByTime
}
function sanitizeRatings(saved: Partial<RatingsByTime> | undefined, fallback: number): RatingsByTime {
  return Object.fromEntries(
    TIME_CONTROL_IDS.map((id) => [id, Number.isFinite(saved?.[id]) ? saved![id]! : fallback]),
  ) as RatingsByTime
}
function sanitizeRatedGames(saved: Partial<RatedGamesByTime> | undefined, legacyGames: number): RatedGamesByTime {
  if (!saved) return { ...makeRatedGames(0), [DEFAULT_TIME_CONTROL]: legacyGames }
  return Object.fromEntries(
    TIME_CONTROL_IDS.map((id) => [id, Number.isFinite(saved[id]) ? saved[id]! : 0]),
  ) as RatedGamesByTime
}
function sanitizeEloHistories(
  saved: Partial<EloHistoryByTime> | undefined,
  legacyHistory: { date: number; elo: number }[],
  ratings: RatingsByTime,
): EloHistoryByTime {
  return Object.fromEntries(
    TIME_CONTROL_IDS.map((id) => {
      const list = saved?.[id]
      if (Array.isArray(list) && list.length > 0) return [id, list.slice(-80)]
      if (id === DEFAULT_TIME_CONTROL && legacyHistory.length > 0) return [id, legacyHistory.slice(-80)]
      return [id, [{ date: Date.now(), elo: ratings[id] }]]
    }),
  ) as EloHistoryByTime
}

export interface SavedGame {
  id: string
  date: number
  mode: 'free' | 'run' | 'roguelike' | 'calibration' | 'imported'
  timeControl?: TimeControlId
  white: string
  black: string
  rivalElo?: number
  playerColor: 'w' | 'b'
  startFen: string
  moves: string[]
  result: string
  outcome?: Outcome
  reason: string
  points: number
  opening: string | null
  review?: { depth: number; moves: MoveReview[] }
}
export interface Puzzle {
  id: string
  fen: string
  best: string
  played: string
  date: number
  solved: boolean
  /** Nivel SRS: 0 -> 1 día, 1 -> 3 días, 2 -> 7 días, 3 -> dominado. */
  level?: number
  nextReview?: number
}

/** Sección Problemas: su ELO va aparte del de las partidas. */
export interface ProblemProgress {
  /** Sin valor hasta el primer problema: se empieza con el nivel que se tenga jugando. */
  rating: number | null
  /** Desviación del ELO (ver `problemRating.ts`). */
  deviation: number
  peak: number
  attempts: number
  solved: number
  streak: number
  bestStreak: number
  /** Del más antiguo al más reciente. */
  seen: string[]
  /** Veces que ha vuelto a salir un problema ya visto. */
  repeats: number
  /** Los de `seen` que se fallaron la última vez. */
  missed: string[]
  history: { date: number; elo: number }[]
}

export const PROBLEM_POINTS = 5
/** Un repetido mide peor el nivel, porque puede recordarse: se trata como si su dificultad fuera muy dudosa. */
const REPEAT_DEVIATION = 350

type ProblemProfile = { problems: ProblemProgress; rating: number }
export const problemElo = (p: ProblemProfile) => p.problems.rating ?? p.rating
export const problemSkill = (p: ProblemProfile): Skill => ({
  rating: problemElo(p),
  deviation: p.problems.deviation,
  date: p.problems.history.at(-1)?.date,
})

export const SRS_INTERVAL_DAYS = [1, 3, 7] as const
const DAY_MS = 24 * 60 * 60 * 1000

export function isPuzzleDue(p: Puzzle, now = Date.now()): boolean {
  if (!p.solved) return true
  if (p.nextReview !== undefined && (p.level ?? 0) < SRS_INTERVAL_DAYS.length) {
    return p.nextReview <= now
  }
  return false
}

export function currentStreak(dates: readonly string[], today = dailyDateKey()): number {
  if (!dates.length) return 0
  const set = new Set(dates)
  const d = new Date(`${today}T12:00:00`)
  if (!set.has(today)) {
    d.setDate(d.getDate() - 1)
    if (!set.has(dailyDateKey(d))) return 0
  }
  let streak = 0
  while (set.has(dailyDateKey(d))) {
    streak++
    d.setDate(d.getDate() - 1)
  }
  return streak
}

function recordToday(dates: readonly string[]): string[] {
  const today = dailyDateKey()
  if (dates.includes(today)) return dates as string[]
  return [...dates, today].slice(-60)
}

export interface RogueBuildRecord {
  date: number
  round: number
  baseElo: number
  items: RogueItemId[]
}

export interface DailyProblemState {
  /** Fechas (YYYY-MM-DD) en las que se resolvió el puzle diario. */
  solvedDates: string[]
  /** Estado del día actual para conservar intentos y si ya está resuelto. */
  today?: {
    date: string
    solved: boolean
    attempts: number
  }
}

export interface Settings {
  sound: boolean
  reviewDepth: 12 | 16 | 20
  darkMode?: boolean
  haptics?: boolean
  confirmMove?: boolean
  lang?: Lang
}

interface ProfileData {
  onboarded: boolean
  name: string
  rating: number
  ratings: RatingsByTime
  peakRatings: RatingsByTime
  ratedGames: number
  ratedGamesByTime: RatedGamesByTime
  points: number
  lifetime: number
  upgrades: Upgrades
  equipped: UpgradeId[]
  unlockedRogueItems: RogueItemId[]
  themes: string[]
  theme: string
  pieceSets: PieceSetId[]
  pieceSet: PieceSetId
  practicedOpenings: string[]
  repertoire: string[]
  completedEndgames: string[]
  activityDates: string[]
  hallOfFame: RogueBuildRecord[]
  games: SavedGame[]
  puzzles: Puzzle[]
  problems: ProblemProgress
  dailyProblem: DailyProblemState
  eloHistory: { date: number; elo: number }[]
  eloHistoryByTime: EloHistoryByTime
  run: Run | null
  roguelikeRun: RoguelikeRun | null
  stats: {
    win: number
    loss: number
    draw: number
    brilliant: number
    bestRank: number
    crowns: number
    bestRogueRound: number
    rogueRuns: number
    bestRush?: number
    bestUpset?: { rivalName: string; rivalElo: number; diff: number; date: number }
    dailyBest?: { date: string; round: number }
  }
  settings: Settings
}

interface ProfileActions {
  onboard(rating: number): void
  completeCalibration(rating: number, timeControl?: TimeControlId): void
  rename(name: string): void
  buyUpgrade(id: UpgradeId): void
  toggleEquip(id: UpgradeId): void
  unlockRogueItems(ids: RogueItemId[]): void
  buyTheme(id: string): void
  buyPieceSet(id: PieceSetId): void
  markOpeningPracticed(name: string): void
  toggleRepertoire(name: string): void
  markEndgameCompleted(id: string): void
  recordRushScore(score: number): void
  startRun(baseElo: number): void
  chooseRival(column: number): void
  takeRelic(id: RelicId): void
  abandonRun(): void
  startRoguelikeRun(baseElo: number, opts?: { isDaily?: boolean; seed?: string; classId?: RogueClassId }): void
  enterRoguelikeRound(): void
  addRoguelikeRunItem(id: RogueItemId): void
  markRogueItemPicked(id: RogueItemId): void
  addRoguelikeRerolls(n: number): void
  spendRoguelikeReroll(): void
  healRoguelikeLife(): void
  loseRoguelikeLife(): void
  markSecondChanceUsed(): void
  campfireHeal(): void
  campfireBuyReroll(): void
  campfireBuyItem(id: RogueItemId): void
  campfirePickBoss(id: RogueItemId): void
  campfireTakeEvent(): void
  leaveCampfire(): void
  abandonRoguelikeRun(): void
  recordGame(game: SavedGame, info: { rated: boolean; brilliants: number; puzzles: Puzzle[] }): void
  importGame(game: SavedGame): void
  saveReview(id: string, review: NonNullable<SavedGame['review']>): void
  deleteGame(id: string): void
  solvePuzzle(id: string, points: number): void
  /** Apunta el primer intento y devuelve cuánto cambia el ELO. Repetir un problema ya visto no puntúa. */
  recordProblem(problem: ProblemEntry, solved: boolean): number
  /** Registra un intento del puzle diario (no afecta al ELO de problemas). */
  recordDailyProblem(date: string, solved: boolean): void
  setSettings(s: Partial<Settings>): void
  restore(data: unknown): void
  reset(): void
}

const INITIAL: ProfileData = {
  onboarded: false,
  name: '',
  rating: 600,
  ratings: makeRatings(600),
  peakRatings: makeRatings(600),
  ratedGames: 0,
  ratedGamesByTime: makeRatedGames(0),
  points: 0,
  lifetime: 0,
  upgrades: NO_UPGRADES,
  equipped: [],
  unlockedRogueItems: DEFAULT_UNLOCKED_ROGUE_ITEMS,
  themes: ['club'],
  theme: 'club',
  pieceSets: ['classic'],
  pieceSet: 'classic',
  practicedOpenings: [],
  repertoire: [],
  completedEndgames: [],
  activityDates: [],
  hallOfFame: [],
  games: [],
  puzzles: [],
  problems: { rating: null, deviation: START_DEVIATION, peak: 0, attempts: 0, solved: 0, streak: 0, bestStreak: 0, seen: [], repeats: 0, missed: [], history: [] },
  dailyProblem: { solvedDates: [] },
  eloHistory: [],
  eloHistoryByTime: makeEloHistories(),
  run: null,
  roguelikeRun: null,
  stats: { win: 0, loss: 0, draw: 0, brilliant: 0, bestRank: 0, crowns: 0, bestRogueRound: 0, rogueRuns: 0, bestRush: 0 },
  settings: { sound: true, reviewDepth: 16, darkMode: false, haptics: true, confirmMove: false },
}

// localStorage ronda los 5 MB; con revisión incluida una partida larga ocupa unos 15 KB.
const MAX_GAMES = 120
const MAX_PUZZLES = 200
export const PROFILE_STORAGE_KEY = 'chessrun-profile'

function isProfile(data: unknown): data is ProfileData {
  const d = data as ProfileData
  return (
    !!d && typeof d === 'object' && Number.isFinite(d.points) && Number.isFinite(d.rating) &&
    Array.isArray(d.games) && Array.isArray(d.puzzles) && !!d.upgrades && !!d.stats && !!d.settings
  )
}

function unwrapProfilePayload(data: unknown): unknown {
  if (data && typeof data === 'object' && 'state' in data && !isProfile(data)) {
    return (data as { state?: unknown }).state
  }
  return data
}

function isPopulatedProfileData(d: Partial<ProfileData> | null | undefined): boolean {
  if (!d || typeof d !== 'object') return false
  return Boolean(
    d.onboarded ||
    (Array.isArray(d.games) && d.games.length > 0) ||
    (Number.isFinite(d.lifetime) && (d.lifetime ?? 0) > 0) ||
    (Number.isFinite(d.points) && (d.points ?? 0) > 0) ||
    (Array.isArray(d.puzzles) && d.puzzles.length > 0) ||
    (d.problems && Number.isFinite(d.problems.attempts) && d.problems.attempts > 0) ||
    (Array.isArray(d.practicedOpenings) && d.practicedOpenings.length > 0) ||
    (Array.isArray(d.completedEndgames) && d.completedEndgames.length > 0) ||
    d.run ||
    d.roguelikeRun,
  )
}

function isPersistedProfileEnvelope(parsed: unknown): boolean {
  if (!parsed || typeof parsed !== 'object') return false
  const env = parsed as { state?: unknown }
  return !!env.state && typeof env.state === 'object'
}

function isPopulatedProfileEnvelope(parsed: unknown): boolean {
  if (!isPersistedProfileEnvelope(parsed)) return false
  return isPopulatedProfileData((parsed as { state: Partial<ProfileData> }).state)
}

function trimProfileOnQuota(raw: string): string | null {
  try {
    const parsed = JSON.parse(raw) as { state?: Partial<ProfileData>; version?: number }
    if (!parsed?.state || !Array.isArray(parsed.state.games)) return null
    // Primero quitamos análisis pesados de partidas antiguas, conservando las 15 más recientes.
    const games = parsed.state.games.map((g, i) => (i < 15 || !g.review ? g : { ...g, review: undefined }))
    const firstPass = JSON.stringify({ ...parsed, state: { ...parsed.state, games } })
    if (firstPass.length < raw.length) return firstPass
    // Si sigue sin bastar, conservamos las 60 partidas más recientes sin tocar ELO, fichas ni mejoras.
    if (games.length > 60) {
      return JSON.stringify({ ...parsed, state: { ...parsed.state, games: games.slice(0, 60) } })
    }
    return null
  } catch {
    return null
  }
}

const profileStorage = createResilientStorage({
  validate: isPersistedProfileEnvelope,
  isPopulated: isPopulatedProfileEnvelope,
  trimOnQuota: trimProfileOnQuota,
  mirror: true,
})

export const useProfile = create<ProfileData & ProfileActions>()(
  persist(
    (set, get) => ({
      ...INITIAL,

      onboard: (rating) => {
        const entry = [{ date: Date.now(), elo: rating }]
        set({
          onboarded: true,
          rating,
          ratings: makeRatings(rating),
          peakRatings: makeRatings(rating),
          ratedGamesByTime: makeRatedGames(0),
          eloHistory: entry,
          eloHistoryByTime: makeEloHistories(entry),
        })
      },
      completeCalibration: (rating, timeControl) =>
        set((s) => {
          const now = Date.now()
          if (!s.onboarded || !timeControl) {
            const nextRatings = makeRatings(rating)
            const nextPeaks = !s.onboarded
              ? makeRatings(rating)
              : Object.fromEntries(TIME_CONTROL_IDS.map((id) => [id, Math.max(s.peakRatings[id] ?? 0, rating)])) as RatingsByTime
            const nextHistories = Object.fromEntries(
              TIME_CONTROL_IDS.map((id) => {
                const prev = s.eloHistoryByTime[id] ?? []
                const next = !s.onboarded && prev.length === 0
                  ? [{ date: now, elo: rating }]
                  : [...prev, { date: now, elo: rating }].slice(-80)
                return [id, next]
              }),
            ) as EloHistoryByTime
            return {
              onboarded: true,
              rating,
              ratings: nextRatings,
              peakRatings: nextPeaks,
              eloHistory: nextHistories[DEFAULT_TIME_CONTROL],
              eloHistoryByTime: nextHistories,
            }
          }
          const nextRatings = { ...s.ratings, [timeControl]: rating }
          const nextPeaks = { ...s.peakRatings, [timeControl]: Math.max(s.peakRatings[timeControl] ?? 0, rating) }
          const nextTcHistory = [...(s.eloHistoryByTime[timeControl] ?? []), { date: now, elo: rating }].slice(-80)
          const nextHistories = { ...s.eloHistoryByTime, [timeControl]: nextTcHistory }
          return {
            onboarded: true,
            rating: nextRatings[DEFAULT_TIME_CONTROL],
            ratings: nextRatings,
            peakRatings: nextPeaks,
            eloHistory: nextHistories[DEFAULT_TIME_CONTROL],
            eloHistoryByTime: nextHistories,
          }
        }),
      rename: (name) => set({ name: name.slice(0, 24) }),

      buyUpgrade: (id) => {
        const { points, upgrades, equipped } = get()
        const up = UPGRADES.find((u) => u.id === id)!
        const cost = upgradeCost(up, upgrades)
        if (points < cost || upgrades[id] >= up.max) return
        const nextUpgrades = { ...upgrades, [id]: upgrades[id] + 1 }
        const autoEquip = up.category === 'loadout' && upgrades[id] === 0 && !equipped.includes(id) && equipped.length < MAX_EQUIPPED
        set({
          points: points - cost,
          upgrades: nextUpgrades,
          equipped: autoEquip ? [...equipped, id] : equipped,
        })
      },

      toggleEquip: (id) => {
        const { upgrades, equipped } = get()
        if (!isLoadoutUpgrade(id) || upgrades[id] < 1) return
        if (equipped.includes(id)) {
          set({ equipped: equipped.filter((x) => x !== id) })
        } else if (equipped.length < MAX_EQUIPPED) {
          set({ equipped: [...equipped, id] })
        }
      },

      unlockRogueItems: (ids) => {
        if (!ids.length) return
        const { unlockedRogueItems } = get()
        const fresh = Array.from(new Set(ids)).filter((id) => !unlockedRogueItems.includes(id))
        if (!fresh.length) return
        set({ unlockedRogueItems: [...unlockedRogueItems, ...fresh] })
        useUnlocks.getState().push(fresh)
      },

      buyTheme: (id) => {
        const { points, themes } = get()
        if (themes.includes(id)) return set({ theme: id })
        const theme = THEMES.find((t) => t.id === id)!
        if (points < theme.cost) return
        set({ points: points - theme.cost, themes: [...themes, id], theme: id })
      },

      buyPieceSet: (id) => {
        const { points, pieceSets } = get()
        if (pieceSets.includes(id)) return set({ pieceSet: id })
        const meta = PIECE_SETS.find((p) => p.id === id)
        if (!meta || points < meta.cost) return
        set({ points: points - meta.cost, pieceSets: [...pieceSets, id], pieceSet: id })
      },

      markOpeningPracticed: (name) =>
        set((s) => (s.practicedOpenings.includes(name) ? s : { practicedOpenings: [...s.practicedOpenings, name] })),
      toggleRepertoire: (name) =>
        set((s) => ({
          repertoire: s.repertoire.includes(name)
            ? s.repertoire.filter((x) => x !== name)
            : [...s.repertoire, name],
        })),

      markEndgameCompleted: (id) =>
        set((s) => ({
          completedEndgames: s.completedEndgames.includes(id) ? s.completedEndgames : [...s.completedEndgames, id],
          activityDates: recordToday(s.activityDates),
        })),

      recordRushScore: (score) =>
        set((s) => ({
          activityDates: recordToday(s.activityDates),
          stats: { ...s.stats, bestRush: Math.max(s.stats.bestRush ?? 0, score) },
        })),

      startRun: (baseElo) => set({ run: newRun(baseElo, get().upgrades) }),
      chooseRival: (column) => {
        const { run } = get()
        if (!run) return
        // La emboscada se gasta al sentarse a jugar, gane quien gane.
        const used = run.relics.indexOf('ambush')
        set({ run: { ...run, column, stage: 'playing', relics: run.relics.filter((_, i) => i !== used) } })
      },
      takeRelic: (id) => {
        const { run } = get()
        if (run?.stage === 'relic' && run.offers.includes(id)) set({ run: takeRelic(run, id) })
      },
      abandonRun: () => set({ run: null }),

      startRoguelikeRun: (baseElo, opts) =>
        set((s) => {
          const seed = opts?.seed ? opts.seed : opts?.isDaily ? `DAILY-${dailyDateKey()}` : undefined
          return {
            roguelikeRun: newRoguelikeRun(baseElo, s.upgrades, Math.random, {
              isDaily: opts?.isDaily,
              seed,
              classId: opts?.classId,
            }),
            stats: { ...s.stats, rogueRuns: s.stats.rogueRuns + 1 },
          }
        }),
      enterRoguelikeRound: () => {
        const { roguelikeRun } = get()
        if (!roguelikeRun || roguelikeRun.stage !== 'ready') return
        set({ roguelikeRun: { ...roguelikeRun, stage: 'playing' } })
      },
      addRoguelikeRunItem: (id) => {
        const { roguelikeRun } = get()
        if (!roguelikeRun) return
        if (roguelikeRun.runItems.includes(id)) return
        set({ roguelikeRun: { ...roguelikeRun, runItems: [...roguelikeRun.runItems, id] } })
      },
      markRogueItemPicked: (id) => {
        const { roguelikeRun } = get()
        if (!roguelikeRun || roguelikeRun.pickedItems.includes(id)) return
        set({ roguelikeRun: { ...roguelikeRun, pickedItems: [...roguelikeRun.pickedItems, id] } })
      },
      addRoguelikeRerolls: (n) => {
        const { roguelikeRun } = get()
        if (!roguelikeRun || n <= 0) return
        set({ roguelikeRun: { ...roguelikeRun, rerolls: roguelikeRun.rerolls + n } })
      },
      spendRoguelikeReroll: () => {
        const { roguelikeRun } = get()
        if (!roguelikeRun || roguelikeRun.rerolls <= 0) return
        set({ roguelikeRun: { ...roguelikeRun, rerolls: roguelikeRun.rerolls - 1 } })
      },
      healRoguelikeLife: () => {
        const { roguelikeRun } = get()
        if (!roguelikeRun) return
        set({ roguelikeRun: { ...roguelikeRun, lives: Math.min(4, roguelikeRun.lives + 1) } })
      },
      loseRoguelikeLife: () => {
        const { roguelikeRun } = get()
        if (!roguelikeRun) return
        set({ roguelikeRun: { ...roguelikeRun, lives: Math.max(1, roguelikeRun.lives - 1) } })
      },
      markSecondChanceUsed: () => {
        const { roguelikeRun } = get()
        if (!roguelikeRun) return
        set({ roguelikeRun: { ...roguelikeRun, secondChanceUsed: true } })
      },
      campfireHeal: () => {
        const { roguelikeRun } = get()
        if (!roguelikeRun?.shop || roguelikeRun.stage !== 'shop' || roguelikeRun.shop.healed) return
        if (roguelikeRun.gold < roguelikeRun.shop.healCost || roguelikeRun.lives >= 4) return
        set({
          roguelikeRun: {
            ...roguelikeRun,
            gold: roguelikeRun.gold - roguelikeRun.shop.healCost,
            lives: Math.min(4, roguelikeRun.lives + 1),
            shop: { ...roguelikeRun.shop, healed: true },
          },
        })
      },
      campfireBuyReroll: () => {
        const { roguelikeRun } = get()
        if (!roguelikeRun?.shop || roguelikeRun.stage !== 'shop' || roguelikeRun.shop.rerollBought) return
        if (roguelikeRun.gold < roguelikeRun.shop.rerollCost) return
        set({
          roguelikeRun: {
            ...roguelikeRun,
            gold: roguelikeRun.gold - roguelikeRun.shop.rerollCost,
            rerolls: roguelikeRun.rerolls + 1,
            shop: { ...roguelikeRun.shop, rerollBought: true },
          },
        })
      },
      campfireBuyItem: (id) => {
        const { roguelikeRun } = get()
        if (!roguelikeRun?.shop || roguelikeRun.stage !== 'shop') return
        const entry = roguelikeRun.shop.items.find((x) => x.id === id && !x.bought)
        if (!entry || roguelikeRun.gold < entry.cost) return
        const item = rogueItemById(id)
        const fx = item.effect
        const nextPicked = roguelikeRun.pickedItems.includes(id) ? roguelikeRun.pickedItems : [...roguelikeRun.pickedItems, id]
        const nextRunItems = (item.scope === 'run' && !roguelikeRun.runItems.includes(id))
          ? [...roguelikeRun.runItems, id]
          : roguelikeRun.runItems
        let lives = roguelikeRun.lives
        if (fx.runHealLife) lives = Math.min(4, lives + fx.runHealLife)
        if (fx.riskLoseLife) lives = Math.max(1, lives - fx.riskLoseLife)
        set({
          roguelikeRun: {
            ...roguelikeRun,
            gold: roguelikeRun.gold - entry.cost,
            lives,
            rerolls: roguelikeRun.rerolls + (fx.rerolls ?? 0),
            pickedItems: nextPicked,
            runItems: nextRunItems,
            shop: {
              ...roguelikeRun.shop,
              items: roguelikeRun.shop.items.map((x) => (x.id === id ? { ...x, bought: true } : x)),
            },
          },
        })
      },
      campfirePickBoss: (id) => {
        const { roguelikeRun } = get()
        if (!roguelikeRun?.shop?.bossOffers?.includes(id)) return
        const item = rogueItemById(id)
        const fx = item.effect
        const nextPicked = roguelikeRun.pickedItems.includes(id) ? roguelikeRun.pickedItems : [...roguelikeRun.pickedItems, id]
        const nextRunItems = (item.scope === 'run' && !roguelikeRun.runItems.includes(id))
          ? [...roguelikeRun.runItems, id]
          : roguelikeRun.runItems
        let lives = roguelikeRun.lives
        if (fx.runHealLife) lives = Math.min(4, lives + fx.runHealLife)
        if (fx.riskLoseLife) lives = Math.max(1, lives - fx.riskLoseLife)
        set({
          roguelikeRun: {
            ...roguelikeRun,
            lives,
            rerolls: roguelikeRun.rerolls + (fx.rerolls ?? 0),
            pickedItems: nextPicked,
            runItems: nextRunItems,
            shop: { ...roguelikeRun.shop, bossOffers: undefined },
          },
        })
      },
      campfireTakeEvent: () => {
        const { roguelikeRun } = get()
        const ev = roguelikeRun?.shop?.event
        if (!roguelikeRun?.shop || roguelikeRun.stage !== 'shop' || !ev || ev.done) return
        if (ev.costGold && roguelikeRun.gold < ev.costGold) return
        if (ev.costLife && roguelikeRun.lives <= 1) return

        let gold = roguelikeRun.gold - (ev.costGold ?? 0)
        let lives = ev.costLife ? roguelikeRun.lives - 1 : roguelikeRun.lives
        let rerolls = roguelikeRun.rerolls
        let nextEloBoost = roguelikeRun.nextEloBoost ?? 0
        let pickedItems = roguelikeRun.pickedItems
        let runItems = roguelikeRun.runItems

        if (ev.kind === 'pact') {
          gold += 50
          rerolls += 1
          nextEloBoost += 80
        } else if (ev.rewardItem) {
          const id = ev.rewardItem
          const item = rogueItemById(id)
          const fx = item.effect
          if (!pickedItems.includes(id)) pickedItems = [...pickedItems, id]
          if (item.scope === 'run' && !runItems.includes(id)) runItems = [...runItems, id]
          if (fx.runHealLife) lives = Math.min(4, lives + fx.runHealLife)
          if (fx.riskLoseLife) lives = Math.max(1, lives - fx.riskLoseLife)
          rerolls += fx.rerolls ?? 0
        }

        set({
          roguelikeRun: {
            ...roguelikeRun,
            gold,
            lives,
            rerolls,
            nextEloBoost,
            pickedItems,
            runItems,
            shop: { ...roguelikeRun.shop, event: { ...ev, done: true } },
          },
        })
      },
      leaveCampfire: () => {
        const { roguelikeRun } = get()
        if (!roguelikeRun || roguelikeRun.stage !== 'shop') return
        set({ roguelikeRun: nextRoguelikeRound(roguelikeRun) })
      },
      abandonRoguelikeRun: () => set({ roguelikeRun: null }),

      recordGame: (game, { rated, brilliants, puzzles }) =>
        set((s) => {
          if (s.games.some((g) => g.id === game.id)) return s
          const outcome = game.outcome
          let { run, roguelikeRun } = s
          let bonus = 0
          if (game.mode === 'run' && run?.stage === 'playing' && outcome) {
            run = advanceRun(run, outcome, game.points, s.upgrades.choice ? 4 : 3)
            if (run.stage === 'won') {
              bonus = Math.round(RUN_COMPLETE_POINTS * Math.pow(run.baseElo / 1000, 1.2))
              run = { ...run, earned: run.earned + bonus }
            }
          }
          if (game.mode === 'roguelike' && roguelikeRun?.stage === 'playing' && outcome) {
            roguelikeRun = advanceRoguelikeRun(roguelikeRun, outcome, game.points, Math.random, s.unlockedRogueItems)
          }
          // Roguelike usa oro propio de la run y calibración no otorga fichas globales.
          const gained = game.mode === 'roguelike' || game.mode === 'calibration' ? 0 : game.points + bonus
          const today = dailyDateKey()
          const prevDaily = s.stats.dailyBest
          const nextDaily = roguelikeRun?.isDaily
            ? {
                date: today,
                round: prevDaily?.date === today ? Math.max(prevDaily.round, roguelikeRun.roundsWon) : roguelikeRun.roundsWon,
              }
            : prevDaily
          const nextStats = game.mode === 'calibration'
            ? s.stats
            : {
                ...s.stats,
                ...(outcome ? { [outcome]: s.stats[outcome] + 1 } : {}),
                brilliant: s.stats.brilliant + brilliants,
                bestRank: Math.max(s.stats.bestRank, run?.path.length ?? 0),
                crowns: s.stats.crowns + (bonus ? 1 : 0),
                bestRogueRound: Math.max(s.stats.bestRogueRound, roguelikeRun?.roundsWon ?? 0),
                dailyBest: nextDaily,
              }
          const tc: TimeControlId = game.timeControl ?? DEFAULT_TIME_CONTROL
          const currentTcRating = s.ratings[tc] ?? s.rating
          const currentTcGames = s.ratedGamesByTime[tc] ?? 0
          const nextTcRating = rated && outcome ? newRating(currentTcRating, game.rivalElo!, outcome, currentTcGames) : currentTcRating
          const nextRatings = rated && outcome ? { ...s.ratings, [tc]: nextTcRating } : s.ratings
          const nextRatedGamesByTime = rated ? { ...s.ratedGamesByTime, [tc]: currentTcGames + 1 } : s.ratedGamesByTime
          const nextEloHistoryByTime = rated && outcome
            ? { ...s.eloHistoryByTime, [tc]: [...(s.eloHistoryByTime[tc] ?? []), { date: game.date, elo: nextTcRating }].slice(-80) }
            : s.eloHistoryByTime
          const nextRating = nextRatings[DEFAULT_TIME_CONTROL]
          const nextPeakRatings = rated && outcome
            ? { ...s.peakRatings, [tc]: Math.max(s.peakRatings[tc] ?? 0, nextTcRating) }
            : s.peakRatings
          const nextEloHistory = nextEloHistoryByTime[DEFAULT_TIME_CONTROL]
          const rivalName = game.playerColor === 'w' ? game.black : game.white
          const upsetDiff = outcome === 'win' && game.rivalElo ? game.rivalElo - currentTcRating : -Infinity
          const prevUpset = s.stats.bestUpset
          const nextBestUpset = outcome === 'win' && game.rivalElo && (!prevUpset || upsetDiff > prevUpset.diff || (upsetDiff === prevUpset.diff && game.rivalElo > prevUpset.rivalElo))
            ? { rivalName, rivalElo: game.rivalElo, diff: upsetDiff, date: game.date }
            : prevUpset
          const nextHallOfFame = game.mode === 'roguelike' && roguelikeRun?.stage === 'lost' && roguelikeRun.roundsWon > 0
            ? [
                ...s.hallOfFame,
                { date: game.date, round: roguelikeRun.roundsWon, baseElo: roguelikeRun.baseElo, items: [...roguelikeRun.runItems] },
              ]
                .sort((a, b) => b.round - a.round || b.baseElo - a.baseElo)
                .slice(0, 5)
            : s.hallOfFame
          const nextPuzzles = [...puzzles, ...s.puzzles].slice(0, MAX_PUZZLES)
          const fresh = evaluateProfileMissions(
            {
              puzzlesSolved: nextPuzzles.filter((p) => p.solved).length,
              rogueRound: nextStats.bestRogueRound,
              climbRank: nextStats.bestRank,
              totalWins: nextStats.win,
              totalGames: nextStats.win + nextStats.loss + nextStats.draw,
              totalBrilliants: nextStats.brilliant,
            },
            s.unlockedRogueItems,
          )
          if (fresh.length) useUnlocks.getState().push(fresh)
          return {
            games: [game, ...s.games].slice(0, MAX_GAMES),
            puzzles: nextPuzzles,
            eloHistory: nextEloHistory,
            eloHistoryByTime: nextEloHistoryByTime,
            points: s.points + gained,
            lifetime: s.lifetime + gained,
            rating: nextRating,
            ratings: nextRatings,
            peakRatings: nextPeakRatings,
            ratedGames: s.ratedGames + (rated ? 1 : 0),
            ratedGamesByTime: nextRatedGamesByTime,
            activityDates: recordToday(s.activityDates),
            hallOfFame: nextHallOfFame,
            run,
            roguelikeRun,
            unlockedRogueItems: fresh.length ? [...s.unlockedRogueItems, ...fresh] : s.unlockedRogueItems,
            stats: { ...nextStats, bestUpset: nextBestUpset },
          }
        }),

      importGame: (game) => set((s) => ({ games: [game, ...s.games].slice(0, MAX_GAMES) })),
      saveReview: (id, review) => set((s) => ({ games: s.games.map((g) => (g.id === id ? { ...g, review } : g)) })),
      deleteGame: (id) => set((s) => ({ games: s.games.filter((g) => g.id !== id) })),

      solvePuzzle: (id, points) =>
        set((s) => {
          const now = Date.now()
          const nextPuzzles = s.puzzles.map((p) => {
            if (p.id !== id) return p
            const prevLevel = p.level ?? 0
            const nextLevel = points > 0 ? prevLevel + 1 : 0
            const days = SRS_INTERVAL_DAYS[nextLevel - 1]
            return {
              ...p,
              solved: true,
              level: nextLevel,
              nextReview: days ? now + days * DAY_MS : undefined,
            }
          })
          const fresh = evaluateProfileMissions(
            {
              puzzlesSolved: nextPuzzles.filter((p) => p.solved).length,
              rogueRound: s.stats.bestRogueRound,
              climbRank: s.stats.bestRank,
              totalWins: s.stats.win,
              totalGames: s.stats.win + s.stats.loss + s.stats.draw,
              totalBrilliants: s.stats.brilliant,
            },
            s.unlockedRogueItems,
          )
          if (fresh.length) useUnlocks.getState().push(fresh)
          return {
            puzzles: nextPuzzles,
            points: s.points + points,
            lifetime: s.lifetime + points,
            activityDates: recordToday(s.activityDates),
            unlockedRogueItems: fresh.length ? [...s.unlockedRogueItems, ...fresh] : s.unlockedRogueItems,
          }
        }),

      recordProblem: (problem, solved) => {
        const { id } = problem
        const s = get()
        const p = s.problems
        const seen = [...p.seen.filter((x) => x !== id), id]
        const others = p.missed.filter((x) => x !== id)
        const missed = solved ? others : [...others, id]
        const activityDates = recordToday(s.activityDates)
        const before = problemElo(s)
        if (p.seen.includes(id)) {
          const problems = { ...p, seen, missed, repeats: p.repeats + 1 }
          if (p.seen.slice(-RECENT_PROBLEMS).includes(id)) {
            set({ problems, activityDates })
            return 0
          }
          // Los repetidos mueven el ELO: si no, quien agota los de su nivel se quedaría atascado en él.
          // Fichas, racha y aciertos a la primera son solo de los nuevos.
          const now = Date.now()
          const { rating, deviation } = rateProblem(problemSkill(s), { rating: problem.rating, deviation: REPEAT_DEVIATION }, solved, now)
          set({
            problems: {
              ...problems,
              rating,
              deviation,
              peak: Math.max(p.peak, before, rating),
              history: [...p.history, { date: now, elo: rating }].slice(-80),
            },
            activityDates,
          })
          return rating - before
        }
        const streak = solved ? p.streak + 1 : 0
        const points = solved ? PROBLEM_POINTS : 0
        const now = Date.now()
        const { rating: elo, deviation } = rateProblem(problemSkill(s), problem, solved, now)
        const history = p.history.length ? p.history : [{ date: now, elo: before }]
        set({
          problems: {
            ...p,
            rating: elo,
            deviation,
            peak: Math.max(p.peak, before, elo),
            attempts: p.attempts + 1,
            solved: p.solved + (solved ? 1 : 0),
            streak,
            bestStreak: Math.max(p.bestStreak, streak),
            seen,
            missed,
            history: [...history, { date: now, elo }].slice(-80),
          },
          points: s.points + points,
          lifetime: s.lifetime + points,
          activityDates,
        })
        return elo - before
      },

      recordDailyProblem: (date, solved) =>
        set((s) => {
          const prev = s.dailyProblem
          const same = prev.today?.date === date ? prev.today : undefined
          const alreadySolved = !!same?.solved || prev.solvedDates.includes(date)
          const attempts = alreadySolved ? (same?.attempts ?? 1) : (same?.attempts ?? 0) + 1
          const nextSolved = alreadySolved || solved
          const solvedDates = nextSolved && !prev.solvedDates.includes(date)
            ? [...prev.solvedDates, date].slice(-60)
            : prev.solvedDates
          return {
            dailyProblem: {
              solvedDates,
              today: { date, solved: nextSolved, attempts },
            },
            activityDates: nextSolved ? recordToday(s.activityDates) : s.activityDates,
          }
        }),

      setSettings: (settings) => set((s) => ({ settings: { ...s.settings, ...settings } })),
      restore: (rawInput) => {
        const data = unwrapProfilePayload(rawInput)
        if (!isProfile(data)) throw new Error('El archivo no es una copia de ChessRun.')
        const prev = get()
        if (isPopulatedProfileData(prev)) {
          saveEmergencySnapshot(PROFILE_STORAGE_KEY, serializeProfile(prev), 'restore')
        }
        const upgrades = { ...INITIAL.upgrades, ...data.upgrades }
        const known = Object.fromEntries(Object.keys(INITIAL).map((k) => [k, data[k as keyof ProfileData] ?? INITIAL[k as keyof ProfileData]])) as unknown as ProfileData
        known.upgrades = upgrades
        known.equipped = sanitizeEquipped(data.equipped, upgrades)
        known.unlockedRogueItems = sanitizeUnlockedRogueItems(data.unlockedRogueItems)
        known.ratings = sanitizeRatings(data.ratings, data.rating)
        known.peakRatings = sanitizeRatings(data.peakRatings, data.rating)
        known.ratedGamesByTime = sanitizeRatedGames(data.ratedGamesByTime, data.ratedGames ?? 0)
        const legacyHistory = Array.isArray(data.eloHistory) ? data.eloHistory : []
        known.eloHistoryByTime = sanitizeEloHistories(data.eloHistoryByTime, legacyHistory, known.ratings)
        known.rating = known.ratings[DEFAULT_TIME_CONTROL]
        known.eloHistory = known.eloHistoryByTime[DEFAULT_TIME_CONTROL]
        known.pieceSets = Array.isArray(data.pieceSets) && data.pieceSets.length ? data.pieceSets : ['classic']
        known.pieceSet = data.pieceSet ?? 'classic'
        known.practicedOpenings = Array.isArray(data.practicedOpenings) ? data.practicedOpenings : []
        known.repertoire = Array.isArray(data.repertoire) ? data.repertoire : []
        known.completedEndgames = Array.isArray(data.completedEndgames) ? data.completedEndgames : []
        known.activityDates = Array.isArray(data.activityDates) ? data.activityDates : []
        known.hallOfFame = Array.isArray(data.hallOfFame) ? data.hallOfFame : []
        known.stats = { ...INITIAL.stats, ...data.stats }
        known.problems = { ...INITIAL.problems, ...data.problems }
        known.dailyProblem = { ...INITIAL.dailyProblem, ...(data.dailyProblem ?? {}) }
        known.settings = { ...INITIAL.settings, ...data.settings }
        runIntentionalReset(PROFILE_STORAGE_KEY, () => set(known))
      },
      reset: () => {
        const prev = get()
        if (isPopulatedProfileData(prev)) {
          saveEmergencySnapshot(PROFILE_STORAGE_KEY, serializeProfile(prev), 'reset')
        }
        runIntentionalReset(PROFILE_STORAGE_KEY, () => set(INITIAL))
      },
    }),
    {
      name: PROFILE_STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => profileStorage),
      // Evita que Zustand descarte el perfil guardado si alguna vez cambia la versión del esquema.
      migrate: (persisted) => (persisted && typeof persisted === 'object' ? persisted : {}),
      // Las mejoras añadidas en versiones futuras no existirán en los perfiles guardados.
      merge: (saved, current) => {
        const s = (saved ?? {}) as Partial<ProfileData>
        const upgrades = { ...current.upgrades, ...s.upgrades }
        const baseRating = Number.isFinite(s.rating) ? s.rating! : current.rating
        const ratings = sanitizeRatings(s.ratings, baseRating)
        const peakRatings = sanitizeRatings(s.peakRatings, baseRating)
        const ratedGamesByTime = sanitizeRatedGames(s.ratedGamesByTime, s.ratedGames ?? 0)
        const legacyHistory = Array.isArray(s.eloHistory) ? s.eloHistory : []
        const eloHistoryByTime = sanitizeEloHistories(s.eloHistoryByTime, legacyHistory, ratings)
        const rr = s.roguelikeRun
          ? {
              ...s.roguelikeRun,
              curse: s.roguelikeRun.curse ?? null,
              isBoss: s.roguelikeRun.isBoss ?? false,
              gold: s.roguelikeRun.gold ?? 0,
              rerolls: s.roguelikeRun.rerolls ?? 0,
              pickedItems: Array.isArray(s.roguelikeRun.pickedItems) ? s.roguelikeRun.pickedItems : [...(s.roguelikeRun.runItems ?? [])],
              shop: s.roguelikeRun.shop ?? null,
            }
          : null
        return {
          ...current,
          ...s,
          rating: ratings[DEFAULT_TIME_CONTROL],
          ratings,
          peakRatings,
          ratedGamesByTime,
          upgrades,
          equipped: sanitizeEquipped(s.equipped, upgrades),
          unlockedRogueItems: sanitizeUnlockedRogueItems(s.unlockedRogueItems),
          pieceSets: Array.isArray(s.pieceSets) && s.pieceSets.length ? s.pieceSets : current.pieceSets,
          pieceSet: s.pieceSet ?? current.pieceSet,
          practicedOpenings: Array.isArray(s.practicedOpenings) ? s.practicedOpenings : [],
          repertoire: Array.isArray(s.repertoire) ? s.repertoire : [],
          completedEndgames: Array.isArray(s.completedEndgames) ? s.completedEndgames : [],
          activityDates: Array.isArray(s.activityDates) ? s.activityDates : [],
          hallOfFame: Array.isArray(s.hallOfFame) ? s.hallOfFame : [],
          eloHistory: eloHistoryByTime[DEFAULT_TIME_CONTROL],
          eloHistoryByTime,
          roguelikeRun: rr,
          stats: { ...current.stats, ...s.stats },
          problems: { ...current.problems, ...s.problems },
          dailyProblem: { ...current.dailyProblem, ...(s.dailyProblem ?? {}) },
          settings: { ...current.settings, ...s.settings },
        }
      },
    },
  ),
)

function serializeProfile(state: ProfileData): string {
  return JSON.stringify(Object.fromEntries(Object.keys(INITIAL).map((k) => [k, state[k as keyof ProfileData]])))
}

export function exportProfile(): string {
  return serializeProfile(useProfile.getState())
}

export interface ProfileEmergencySnapshot {
  ts: number
  reason: SnapshotReason
  rating: number
  games: number
  points: number
  raw: string
}

function summarizeEmergency(meta: { ts: number; reason: SnapshotReason; raw: string } | null): ProfileEmergencySnapshot | null {
  if (!meta) return null
  try {
    const data = unwrapProfilePayload(JSON.parse(meta.raw))
    if (!isProfile(data)) return null
    return {
      ts: meta.ts,
      reason: meta.reason,
      rating: data.ratings?.[DEFAULT_TIME_CONTROL] ?? data.rating,
      games: data.games.length,
      points: data.points,
      raw: meta.raw,
    }
  } catch {
    return null
  }
}

export function getProfileEmergencySnapshot(): ProfileEmergencySnapshot | null {
  return summarizeEmergency(readEmergencySnapshot(PROFILE_STORAGE_KEY))
}

export async function getProfileEmergencySnapshotAsync(): Promise<ProfileEmergencySnapshot | null> {
  return summarizeEmergency(await readEmergencySnapshotAsync(PROFILE_STORAGE_KEY))
}

export function recoverProfileEmergencySnapshot(): boolean {
  const snap = getProfileEmergencySnapshot()
  if (!snap) return false
  try {
    useProfile.getState().restore(JSON.parse(snap.raw))
    return true
  } catch {
    return false
  }
}

let protectionInitialized = false

/**
 * Inicializa la protección de datos en el cliente:
 * - Pide almacenamiento persistente al navegador.
 * - Recupera el perfil desde IndexedDB si localStorage fue purgado.
 * - Sincroniza cambios entre pestañas abiertas para evitar sobrescrituras.
 */
export function initProfileProtection(): void {
  if (protectionInitialized || typeof window === 'undefined') return
  protectionInitialized = true

  void requestPersistentStorage()
  void syncFromVault(PROFILE_STORAGE_KEY, {
    validate: isPersistedProfileEnvelope,
    isPopulated: isPopulatedProfileEnvelope,
  }).then((recovered) => {
    if (recovered) void useProfile.persist.rehydrate()
  })

  window.addEventListener('storage', (e) => {
    if (e.key === PROFILE_STORAGE_KEY && e.newValue) {
      void useProfile.persist.rehydrate()
    }
  })
}
