import { Chess } from 'chess.js'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { botPlan, pickMove } from '../lib/bot.ts'
import { endReason, replay, toWhite, uciParts } from '../lib/chess.ts'
import { BAD_CLASSES, classifyMove, winPercent, type MoveClass } from '../lib/classify.ts'
import { analyst, botPlayer, LIVE_SEARCH } from '../lib/engine.ts'
import { isBookPosition, openingName } from '../lib/openings.ts'
import { computeReward, movePoints, type Outcome, type Reward } from '../lib/points.ts'
import { gameCharges, MODS, startFen, type ChargeId, type Charges, type ModId, type Rival } from '../lib/rogue.ts'
import { passTurn } from '../lib/see.ts'
import { play } from '../lib/sound.ts'
import { useProfile, type Puzzle } from './profile.ts'

export interface GameConfig {
  id: string
  mode: 'free' | 'run'
  rival: Rival
  color: 'w' | 'b'
  startFen: string
  charges: Charges
  /** Milisegundos iniciales por jugador y añadidos por jugada. */
  clock: { player: number; rival: number; inc: number } | null
  pureBonus: boolean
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
}
type Status = 'idle' | 'playing' | 'mated' | 'over'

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
  whiteWin: number
  whiteScore: { cp?: number; mate?: number }
  clocks: { w: number; b: number } | null
  reward: Reward | null
  ratingChange: number
  error: string | null

  start(config: GameConfig): void
  resume(): void
  playerMove(uci: string): Promise<unknown>
  confirmWarning(accept: boolean): void
  use(charge: Exclude<ChargeId, 'warn'>): Promise<unknown>
  toggleWarn(): void
  resign(): void
  acceptMate(): void
  close(): void
}

// Cualquier respuesta asíncrona del motor que llegue con un turno antiguo se descarta:
// tras rebobinar o empezar otra partida ya no corresponde a lo que hay en el tablero.
let epoch = 0
let ticker: ReturnType<typeof setInterval> | undefined
let lastTick = 0

const evaluate = (fen: string) => analyst().analyze(fen, LIVE_SEARCH)
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const other = (c: 'w' | 'b') => (c === 'w' ? 'b' : 'w')

export const currentFen = (s: Pick<GameState, 'moves' | 'config'>) => s.moves.at(-1)?.after ?? s.config?.startFen ?? new Chess().fen()
const turnOf = (fen: string) => fen.split(' ')[1] as 'w' | 'b'

export function buildConfig(input: {
  mode: 'free' | 'run'
  rival: Rival
  color: 'w' | 'b'
  minutes?: number
  increment?: number
  pure?: boolean
  ambush?: boolean
}): GameConfig {
  const { rival } = input
  const mods: ModId[] = input.pure ? [...rival.mods, 'silence'] : rival.mods
  const color = mods.includes('black') ? 'b' : input.color
  const profile = useProfile.getState()
  const relics = input.mode === 'run' ? (profile.run?.relics ?? []) : []
  const minutes = input.minutes ?? 0
  const blitz = mods.includes('blitz')
  return {
    id: crypto.randomUUID(),
    mode: input.mode,
    rival,
    color,
    startFen: startFen(input.ambush ? [...mods, 'maimed'] : mods, color),
    charges: gameCharges(profile.upgrades, relics, mods),
    clock: blitz
      ? { player: 5 * 60_000, rival: 0, inc: 0 }
      : minutes
        ? { player: minutes * 60_000, rival: minutes * 60_000, inc: (input.increment ?? 0) * 1000 }
        : null,
    pureBonus: !!input.pure,
  }
}

export const useGame = create<GameState>()(
  persist(
    (set, get) => {
      const isPlayerTurn = () => turnOf(currentFen(get())) === get().config!.color
      const fail = (e: unknown) => {
        if (e instanceof DOMException && e.name === 'AbortError') return
        set({ thinking: false, tentative: null, error: e instanceof Error ? e.message : String(e) })
      }

      function startClock() {
        clearInterval(ticker)
        if (!get().clocks) return
        lastTick = Date.now()
        ticker = setInterval(() => {
          const s = get()
          const now = Date.now()
          const elapsed = now - lastTick
          lastTick = now
          if (s.status !== 'playing' || !s.clocks || !s.config?.clock) return
          const turn = turnOf(currentFen(s))
          // En Contrarreloj solo el jugador tiene reloj.
          if (turn !== s.config.color && !s.config.clock.rival) return
          const left = Math.max(0, s.clocks[turn] - elapsed)
          set({ clocks: { ...s.clocks, [turn]: left } })
          if (!left) void finish(turn === s.config.color ? 'loss' : 'win', 'tiempo agotado')
        }, 100)
      }

      function refreshEval() {
        const mine = epoch
        const fen = currentFen(get())
        evaluate(fen).then((a) => {
          if (mine !== epoch || currentFen(get()) !== fen) return
          const score = toWhite(a.lines[0], fen)
          const mover = winPercent(a.lines[0])
          set({ whiteScore: score, whiteWin: turnOf(fen) === 'w' ? mover : 100 - mover })
        }, fail)
      }

      async function classify(index: number) {
        const record = get().moves[index]
        if (!record || record.cls) return
        const { config } = get()
        const [before, after] = [await evaluate(record.before), await evaluate(record.after)]
        const verdict = classifyMove({
          uci: record.uci,
          before,
          after,
          previousLoss: get().moves[index - 1]?.loss,
          isBook: isBookPosition(record.after),
        })
        const s = get()
        // Identidad de la jugada: si se rebobinó mientras tanto, el hueco ya es de otra.
        if (s.moves[index]?.uci !== record.uci || s.moves[index].before !== record.before || s.config !== config) return
        const mine = turnOf(record.before) === s.config!.color
        const points = mine ? movePoints(verdict.cls, verdict.winBefore, !!record.assisted) : 0
        const moves = s.moves.slice()
        moves[index] = { ...s.moves[index], cls: verdict.cls, loss: verdict.loss, best: before.lines[0].pv[0], points }
        set({ moves })
        if (!mine || (verdict.cls !== 'brillante' && verdict.cls !== 'genial')) return
        if (s.status === 'playing') play('brilliant')
        if (s.config!.mode === 'run' && useProfile.getState().run?.relics.includes('spark') && !silenced(s.config!)) {
          set({ charges: { ...get().charges, hint: get().charges.hint + 1 } })
        }
      }

      const silenced = (c: GameConfig) => c.pureBonus || c.rival.mods.includes('silence')

      /** Añade la jugada y devuelve true si la partida sigue. */
      function commit(uci: string): boolean {
        const s = get()
        const chess = replay(s.config!.startFen, s.moves.map((m) => m.uci))
        const before = chess.fen()
        const mine = chess.turn() === s.config!.color
        const move = chess.move(uciParts(uci))
        const record: MoveRecord = {
          uci: move.lan, san: move.san, before, after: chess.fen(), points: 0,
          assisted: mine && s.hint?.uci === move.lan,
        }
        const clocks = s.clocks && { ...s.clocks, [move.color]: s.clocks[move.color] + s.config!.clock!.inc }
        const charges = { ...s.charges }
        const relics = s.config!.mode === 'run' ? (useProfile.getState().run?.relics ?? []) : []
        if (mine && move.captured === 'q' && relics.includes('fang') && !silenced(s.config!)) charges.rewind++
        set({ moves: [...s.moves, record], tentative: null, warning: null, hint: null, intent: null, clocks, charges })
        play(chess.inCheck() ? 'check' : move.captured ? 'capture' : 'move')
        classify(s.moves.length).catch(fail)
        refreshEval()

        const reason = endReason(chess)
        if (!reason) return true
        if (!chess.isCheckmate()) void finish('draw', reason)
        else if (mine) void finish('win', reason)
        else if (get().charges.rewind > 0) set({ status: 'mated', reason })
        else void finish('loss', reason)
        return false
      }

      async function rivalTurn() {
        const mine = epoch
        const { config } = get()
        const fen = currentFen(get())
        set({ thinking: true })
        try {
          const plan = botPlan(config!.rival.elo)
          const legal = new Chess(fen).moves({ verbose: true }).map((m) => m.lan)
          const [result] = await Promise.all([botPlayer().analyze(fen, plan.search), wait(450 + Math.random() * 500)])
          if (mine !== epoch) return
          set({ thinking: false })
          commit(pickMove(result.lines, legal, plan))
        } catch (e) {
          if (mine === epoch) fail(e)
        }
      }

      async function finish(outcome: Outcome, reason: string) {
        const mine = ++epoch
        clearInterval(ticker)
        set({ status: 'over', outcome, reason, thinking: false, tentative: null, warning: null, reward: null, error: null })
        play(outcome === 'win' ? 'win' : outcome === 'loss' ? 'loss' : 'move')
        try {
          for (let i = 0; i < get().moves.length; i++) await classify(i)
        } catch {
          // Sin motor no hay clasificación, pero el resultado de la partida cuenta igual.
        }
        if (mine !== epoch) return
        settle(outcome, reason)
      }

      function settle(outcome: Outcome, reason: string) {
        const { config, moves, usedAid } = get()
        if (!config) return
        const profile = useProfile.getState()
        const mineMoves = moves.filter((m) => turnOf(m.before) === config.color)
        const purses = config.mode === 'run' ? (profile.run?.relics.filter((r) => r === 'purse').length ?? 0) : 0
        const reward = computeReward({
          movePoints: mineMoves.reduce((s, m) => s + m.points, 0),
          playerMoves: mineMoves.length,
          outcome,
          rivalElo: config.rival.elo,
          playerElo: profile.rating,
          extra: [
            ...config.rival.mods.map((m) => ({ label: MODS[m].name, value: MODS[m].points })),
            { label: 'Sin ayudas', value: config.pureBonus ? 1.3 : 1 },
            { label: 'Bolsa sin fondo', value: Math.pow(1.25, purses) },
            { label: 'Codicia', value: 1 + 0.1 * profile.upgrades.greed },
          ],
        })
        const puzzles: Puzzle[] = mineMoves
          .filter((m) => m.cls && BAD_CLASSES.includes(m.cls) && m.best)
          .map((m) => ({ id: `${config.id}-${m.before}`, fen: m.before, best: m.best!, played: m.uci, date: Date.now(), solved: false }))
        const rivalName = config.rival.name
        // Ganar con ayudas o con piezas de más no dice nada del nivel propio; perder así, sí.
        const uneven = config.startFen !== startFen([], config.color)
        const rated = !uneven && !(usedAid && outcome === 'win')
        const oldRating = profile.rating
        profile.recordGame(
          {
            id: config.id, date: Date.now(), mode: config.mode,
            white: config.color === 'w' ? 'Tú' : rivalName, black: config.color === 'b' ? 'Tú' : rivalName,
            rivalElo: config.rival.elo, playerColor: config.color, startFen: config.startFen,
            moves: moves.map((m) => m.uci),
            result: outcome === 'draw' ? '1/2-1/2' : (outcome === 'win') === (config.color === 'w') ? '1-0' : '0-1',
            outcome, reason, points: reward.total, opening: openingName(moves.map((m) => m.after)),
          },
          { rated, brilliants: mineMoves.filter((m) => m.cls === 'brillante').length, puzzles },
        )
        set({ reward, ratingChange: useProfile.getState().rating - oldRating })
      }

      return {
        config: null, moves: [], status: 'idle', outcome: null, reason: '',
        charges: { rewind: 0, warn: 0, hint: 0, intent: 0 }, usedAid: false, thinking: false,
        tentative: null, warning: null, warnOn: true, hint: null, intent: null,
        whiteWin: 50, whiteScore: { cp: 0 }, clocks: null, reward: null, ratingChange: 0, error: null,

        start: (config) => {
          epoch++
          const c = config.clock
          set({
            config, moves: [], status: 'playing', outcome: null, reason: '', charges: config.charges, usedAid: false,
            thinking: false, tentative: null, warning: null, hint: null, intent: null, whiteWin: 50, whiteScore: { cp: 0 },
            clocks: c && { [config.color]: c.player, [other(config.color)]: c.rival } as { w: number; b: number },
            reward: null, ratingChange: 0, error: null,
          })
          startClock()
          refreshEval()
          if (!isPlayerTurn()) void rivalTurn()
        },

        resume: () => {
          const s = get()
          if (!s.config) return
          epoch++
          set({ thinking: false, tentative: null, warning: null, error: null })
          if (s.status === 'over' && !s.reward) return void finish(s.outcome!, s.reason)
          if (s.status !== 'playing') return
          startClock()
          refreshEval()
          if (!isPlayerTurn()) void rivalTurn()
        },

        playerMove: async (uci) => {
          const s = get()
          if (s.status !== 'playing' || s.thinking || s.tentative || !isPlayerTurn()) return
          if (s.warnOn && s.charges.warn > 0) {
            const mine = epoch
            set({ tentative: uci })
            try {
              const chess = new Chess(currentFen(s))
              const before = await evaluate(chess.fen())
              chess.move(uciParts(uci))
              const after = await evaluate(chess.fen())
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
          if (!s.config || s.thinking || s.tentative) return
          const spend = () => set({ charges: { ...get().charges, [charge]: get().charges[charge] - 1 }, usedAid: true })
          const fen = currentFen(s)

          if (charge === 'rewind') {
            const mineIndex = s.moves.findLastIndex((m) => turnOf(m.before) === s.config!.color)
            if (s.charges.rewind < 1 || mineIndex < 0 || (s.status !== 'playing' && s.status !== 'mated')) return
            epoch++
            spend()
            set({ moves: s.moves.slice(0, mineIndex), status: 'playing', reason: '', hint: null, intent: null, error: null })
            play('rewind')
            lastTick = Date.now()
            refreshEval()
            return
          }
          if (s.status !== 'playing' || !isPlayerTurn()) return
          const mine = epoch
          try {
            if (charge === 'hint') {
              // La segunda pulsación completa la pista ya pagada.
              if (s.hint) return set({ hint: { ...s.hint, full: true } })
              if (s.charges.hint < 1) return
              const best = (await evaluate(fen)).lines[0].pv[0]
              if (mine !== epoch || currentFen(get()) !== fen || get().hint) return
              spend()
              set({ hint: { uci: best, full: false } })
            } else {
              if (s.charges.intent < 1 || s.intent) return
              const flipped = passTurn(fen)
              if (!flipped) return set({ error: 'Estás en jaque: esa es su intención. Telepatía no gasta uso.' })
              const best = (await evaluate(flipped)).lines[0].pv[0]
              if (!best || mine !== epoch || currentFen(get()) !== fen || get().intent) return
              spend()
              set({ intent: best })
            }
          } catch (e) {
            fail(e)
          }
        },

        toggleWarn: () => set({ warnOn: !get().warnOn }),
        resign: () => {
          if (get().status === 'playing') void finish('loss', 'abandono')
        },
        acceptMate: () => {
          if (get().status === 'mated') void finish('loss', 'jaque mate')
        },
        close: () => {
          epoch++
          clearInterval(ticker)
          set({ config: null, moves: [], status: 'idle', reward: null, clocks: null })
        },
      }
    },
    {
      // Se guarda la partida en curso para que cerrar la pestaña no sea una forma de escapar.
      name: 'roguemate-game',
      storage: createJSONStorage(() => localStorage),
      partialize: ({ config, moves, status, outcome, reason, charges, usedAid, warnOn, clocks, reward, ratingChange, hint }) => ({
        config, moves, status, outcome, reason, charges, usedAid, warnOn, clocks, reward, ratingChange, hint,
      }),
    },
  ),
)
