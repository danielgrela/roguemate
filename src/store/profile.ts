import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { MoveClass } from '../lib/classify.ts'
import { newRating, type Outcome } from '../lib/points.ts'
import {
  advanceRun, newRun, NO_UPGRADES, RUN_COMPLETE_POINTS, takeRelic, THEMES, UPGRADES, upgradeCost,
  type RelicId, type Run, type UpgradeId, type Upgrades,
} from '../lib/rogue.ts'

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
  mode: 'free' | 'run' | 'imported'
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
  rating: number
  ratedGames: number
  points: number
  lifetime: number
  upgrades: Upgrades
  themes: string[]
  theme: string
  games: SavedGame[]
  puzzles: Puzzle[]
  run: Run | null
  stats: { win: number; loss: number; draw: number; brilliant: number; bestRank: number; crowns: number }
  settings: Settings
}

interface ProfileActions {
  onboard(rating: number): void
  buyUpgrade(id: UpgradeId): void
  buyTheme(id: string): void
  startRun(baseElo: number): void
  chooseRival(column: number): void
  takeRelic(id: RelicId): void
  abandonRun(): void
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
  rating: 600,
  ratedGames: 0,
  points: 0,
  lifetime: 0,
  upgrades: NO_UPGRADES,
  themes: ['club'],
  theme: 'club',
  games: [],
  puzzles: [],
  run: null,
  stats: { win: 0, loss: 0, draw: 0, brilliant: 0, bestRank: 0, crowns: 0 },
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

      onboard: (rating) => set({ onboarded: true, rating }),

      buyUpgrade: (id) => {
        const { points, upgrades } = get()
        const up = UPGRADES.find((u) => u.id === id)!
        const cost = upgradeCost(up, upgrades)
        if (points < cost || upgrades[id] >= up.max) return
        set({ points: points - cost, upgrades: { ...upgrades, [id]: upgrades[id] + 1 } })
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

      recordGame: (game, { rated, brilliants, puzzles }) =>
        set((s) => {
          if (s.games.some((g) => g.id === game.id)) return s
          const outcome = game.outcome!
          let { run } = s
          let bonus = 0
          if (game.mode === 'run' && run?.stage === 'playing') {
            run = advanceRun(run, outcome, game.points, s.upgrades.choice ? 4 : 3)
            if (run.stage === 'won') {
              bonus = Math.round(RUN_COMPLETE_POINTS * Math.pow(run.baseElo / 1000, 1.2))
              run = { ...run, earned: run.earned + bonus }
            }
          }
          const gained = game.points + bonus
          return {
            games: [game, ...s.games].slice(0, MAX_GAMES),
            puzzles: [...puzzles, ...s.puzzles].slice(0, MAX_PUZZLES),
            points: s.points + gained,
            lifetime: s.lifetime + gained,
            rating: rated ? newRating(s.rating, game.rivalElo!, outcome, s.ratedGames) : s.rating,
            ratedGames: s.ratedGames + (rated ? 1 : 0),
            run,
            stats: {
              ...s.stats,
              [outcome]: s.stats[outcome] + 1,
              brilliant: s.stats.brilliant + brilliants,
              bestRank: Math.max(s.stats.bestRank, run?.path.length ?? 0),
              crowns: s.stats.crowns + (bonus ? 1 : 0),
            },
          }
        }),

      importGame: (game) => set((s) => ({ games: [game, ...s.games].slice(0, MAX_GAMES) })),
      saveReview: (id, review) => set((s) => ({ games: s.games.map((g) => (g.id === id ? { ...g, review } : g)) })),
      deleteGame: (id) => set((s) => ({ games: s.games.filter((g) => g.id !== id) })),

      solvePuzzle: (id, points) =>
        set((s) => ({
          puzzles: s.puzzles.map((p) => (p.id === id ? { ...p, solved: true } : p)),
          points: s.points + points,
          lifetime: s.lifetime + points,
        })),

      setSettings: (settings) => set((s) => ({ settings: { ...s.settings, ...settings } })),
      restore: (data) => {
        if (!isProfile(data)) throw new Error('El archivo no es una copia de RogueMate.')
        const known = Object.fromEntries(Object.keys(INITIAL).map((k) => [k, data[k as keyof ProfileData] ?? INITIAL[k as keyof ProfileData]]))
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
        return {
          ...current,
          ...s,
          upgrades: { ...current.upgrades, ...s.upgrades },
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
