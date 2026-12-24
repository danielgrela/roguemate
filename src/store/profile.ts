import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { MoveClass } from '../lib/classify.ts'
import { newRating, type Outcome } from '../lib/points.ts'
import {
  advanceRun, isLoadoutUpgrade, MAX_EQUIPPED, newRun, NO_UPGRADES, RUN_COMPLETE_POINTS, sanitizeEquipped, takeRelic, THEMES, UPGRADES, upgradeCost,
  type RelicId, type Run, type UpgradeId, type Upgrades,
} from '../lib/rogue.ts'
import {
  advanceRoguelikeRun, dailyDateKey, DEFAULT_UNLOCKED_ROGUE_ITEMS, evaluateProfileMissions, newRoguelikeRun,
  nextRoguelikeRound, rogueItemById, sanitizeUnlockedRogueItems, type RogueItemId, type RoguelikeRun,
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
export interface SavedGame {
  id: string
  date: number
  mode: 'free' | 'run' | 'roguelike' | 'calibration' | 'imported'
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
}
export interface Settings {
  sound: boolean
  reviewDepth: 12 | 16 | 20
}

interface ProfileData {
  onboarded: boolean
  name: string
  rating: number
  ratedGames: number
  points: number
  lifetime: number
  upgrades: Upgrades
  equipped: UpgradeId[]
  unlockedRogueItems: RogueItemId[]
  themes: string[]
  theme: string
  games: SavedGame[]
  puzzles: Puzzle[]
  eloHistory: { date: number; elo: number }[]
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
    dailyBest?: { date: string; round: number }
  }
  settings: Settings
}

interface ProfileActions {
  onboard(rating: number): void
  completeCalibration(rating: number): void
  rename(name: string): void
  buyUpgrade(id: UpgradeId): void
  toggleEquip(id: UpgradeId): void
  unlockRogueItems(ids: RogueItemId[]): void
  buyTheme(id: string): void
  startRun(baseElo: number): void
  chooseRival(column: number): void
  takeRelic(id: RelicId): void
  abandonRun(): void
  startRoguelikeRun(baseElo: number, opts?: { isDaily?: boolean }): void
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
  leaveCampfire(): void
  abandonRoguelikeRun(): void
  recordGame(game: SavedGame, info: { rated: boolean; brilliants: number; puzzles: Puzzle[] }): void
  importGame(game: SavedGame): void
  saveReview(id: string, review: NonNullable<SavedGame['review']>): void
  deleteGame(id: string): void
  solvePuzzle(id: string, points: number): void
  setSettings(s: Partial<Settings>): void
  restore(data: unknown): void
  reset(): void
}

const INITIAL: ProfileData = {
  onboarded: false,
  name: '',
  rating: 600,
  ratedGames: 0,
  points: 0,
  lifetime: 0,
  upgrades: NO_UPGRADES,
  equipped: [],
  unlockedRogueItems: DEFAULT_UNLOCKED_ROGUE_ITEMS,
  themes: ['club'],
  theme: 'club',
  games: [],
  puzzles: [],
  eloHistory: [],
  run: null,
  roguelikeRun: null,
  stats: { win: 0, loss: 0, draw: 0, brilliant: 0, bestRank: 0, crowns: 0, bestRogueRound: 0, rogueRuns: 0 },
  settings: { sound: true, reviewDepth: 16 },
}

// localStorage ronda los 5 MB; con revisión incluida una partida larga ocupa unos 15 KB.
const MAX_GAMES = 120
const MAX_PUZZLES = 200

function isProfile(data: unknown): data is ProfileData {
  const d = data as ProfileData
  return (
    !!d && typeof d === 'object' && Number.isFinite(d.points) && Number.isFinite(d.rating) &&
    Array.isArray(d.games) && Array.isArray(d.puzzles) && !!d.upgrades && !!d.stats && !!d.settings
  )
}

export const useProfile = create<ProfileData & ProfileActions>()(
  persist(
    (set, get) => ({
      ...INITIAL,

      onboard: (rating) => set({ onboarded: true, rating, eloHistory: [{ date: Date.now(), elo: rating }] }),
      completeCalibration: (rating) =>
        set((s) => ({
          onboarded: true,
          rating,
          eloHistory: !s.onboarded && s.eloHistory.length === 0
            ? [{ date: Date.now(), elo: rating }]
            : [...s.eloHistory, { date: Date.now(), elo: rating }].slice(-80),
        })),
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
          const seed = opts?.isDaily ? `daily-${dailyDateKey()}` : undefined
          return {
            roguelikeRun: newRoguelikeRun(baseElo, s.upgrades, Math.random, { isDaily: opts?.isDaily, seed }),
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
          const nextRating = rated && outcome ? newRating(s.rating, game.rivalElo!, outcome, s.ratedGames) : s.rating
          const nextEloHistory = rated && outcome
            ? [...s.eloHistory, { date: game.date, elo: nextRating }].slice(-80)
            : s.eloHistory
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
            points: s.points + gained,
            lifetime: s.lifetime + gained,
            rating: nextRating,
            ratedGames: s.ratedGames + (rated ? 1 : 0),
            run,
            roguelikeRun,
            unlockedRogueItems: fresh.length ? [...s.unlockedRogueItems, ...fresh] : s.unlockedRogueItems,
            stats: nextStats,
          }
        }),

      importGame: (game) => set((s) => ({ games: [game, ...s.games].slice(0, MAX_GAMES) })),
      saveReview: (id, review) => set((s) => ({ games: s.games.map((g) => (g.id === id ? { ...g, review } : g)) })),
      deleteGame: (id) => set((s) => ({ games: s.games.filter((g) => g.id !== id) })),

      solvePuzzle: (id, points) =>
        set((s) => {
          const nextPuzzles = s.puzzles.map((p) => (p.id === id ? { ...p, solved: true } : p))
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
            unlockedRogueItems: fresh.length ? [...s.unlockedRogueItems, ...fresh] : s.unlockedRogueItems,
          }
        }),

      setSettings: (settings) => set((s) => ({ settings: { ...s.settings, ...settings } })),
      restore: (data) => {
        if (!isProfile(data)) throw new Error('El archivo no es una copia de ChessRun.')
        const upgrades = { ...INITIAL.upgrades, ...data.upgrades }
        const known = Object.fromEntries(Object.keys(INITIAL).map((k) => [k, data[k as keyof ProfileData] ?? INITIAL[k as keyof ProfileData]])) as unknown as ProfileData
        known.upgrades = upgrades
        known.equipped = sanitizeEquipped(data.equipped, upgrades)
        known.unlockedRogueItems = sanitizeUnlockedRogueItems(data.unlockedRogueItems)
        known.stats = { ...INITIAL.stats, ...data.stats }
        set(known)
      },
      reset: () => set(INITIAL),
    }),
    {
      name: 'roguemate-profile',
      version: 1,
      // Las mejoras añadidas en versiones futuras no existirán en los perfiles guardados.
      merge: (saved, current) => {
        const s = (saved ?? {}) as Partial<ProfileData>
        const upgrades = { ...current.upgrades, ...s.upgrades }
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
          upgrades,
          equipped: sanitizeEquipped(s.equipped, upgrades),
          unlockedRogueItems: sanitizeUnlockedRogueItems(s.unlockedRogueItems),
          eloHistory: Array.isArray(s.eloHistory) ? s.eloHistory : [],
          roguelikeRun: rr,
          stats: { ...current.stats, ...s.stats },
          settings: { ...current.settings, ...s.settings },
        }
      },
    },
  ),
)

export function exportProfile(): string {
  const state = useProfile.getState()
  return JSON.stringify(Object.fromEntries(Object.keys(INITIAL).map((k) => [k, state[k as keyof ProfileData]])))
}
