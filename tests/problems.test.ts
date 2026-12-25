import { describe, expect, it } from 'vitest'
import { problemThemeLabel, translate } from '../src/lib/i18n.ts'
import { parseBank, pickDailyProblem, pickProblem, RECENT_PROBLEMS, resolveProblem, type ProblemEntry } from '../src/lib/problems.ts'
import { rateProblem, START_DEVIATION, type Skill } from '../src/lib/problemRating.ts'
import { seededRng } from '../src/lib/roguelike.ts'
import { PROBLEMS } from '../src/problems/index.ts'
import { currentStreak, problemElo, useProfile } from '../src/store/profile.ts'

const files = import.meta.glob<string>('../src/problems/*.{txt,csv}', { query: '?raw', import: 'default', eager: true })
const LADDER = '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1'
const only = (line: string) => resolveProblem(parseBank(line).entries[0])

describe('banco de problemas', () => {
  it.each(Object.entries(files))('%s está bien escrito', (_, text) => {
    const { entries, errors } = parseBank(text)
    expect(errors).toEqual([])
    for (const e of entries) expect(() => resolveProblem(e), e.fen).not.toThrow()
  })

  it('basta con la posición y la solución: dificultad y tema se deducen', () => {
    const p = only(`${LADDER} | Rd8#`)
    expect(p).toMatchObject({ moves: ['d1d8'], color: 'w', theme: 'Mate en 1' })
    expect(p.rating).toBeGreaterThan(0)
  })
  it('acepta números de jugada, UCI y los campos opcionales en cualquier orden', () => {
    expect(only(`${LADDER} | 1. d1d8 | Pasillo | 640`)).toMatchObject({ moves: ['d1d8'], theme: 'Pasillo', rating: 640, mateIn: 1 })
  })
  it('acepta líneas del CSV de Lichess, donde empieza moviendo el rival', () => {
    const p = only('00sHx,q3k1nr/1pp1nQpp/3p4/1P2p3/4P3/B1PP1b2/B5PP/5K2 b k - 0 17,e8d7 a2e6 d7d8 f7f8,1760,80,83,72,mate mateIn2 middlegame short,https://lichess.org/yyznGmXs/black#34,Italian_Game')
    expect(p).toMatchObject({ color: 'w', rating: 1760, deviation: 80, theme: 'Mate en 2', rivalFirst: true })
    expect(p.moves).toHaveLength(4)
  })
  it('traduce los temas de eliminar al defensor y jugada intermedia de Lichess', () => {
    const lichess = (tag: string) => `00001,6k1/5ppp/8/8/8/8/5PPP/3R2K1 b - - 0 1,g8h8 d1d7 h8g8 d7d8,1500,80,95,2000,${tag} middlegame short,https://lichess.org/test#1,`
    expect(only(lichess('capturingDefender')).theme).toBe('Eliminar al defensor')
    expect(only(lichess('intermezzo')).theme).toBe('Jugada intermedia')
  })
  it('lee el número en los dos formatos, sin confundirlo con la dirección de la partida', () => {
    const lichess = '00001,6k1/5ppp/8/8/8/8/5PPP/3R2K1 b - - 0 1,g8h8 d1d7 h8g8 d7d8,1500,80,95,2000,fork,https://lichess.org/test#85,'
    const number = (line: string) => parseBank(line).entries[0].number
    expect(number(lichess)).toBeUndefined()
    expect(number(`${lichess},#42`)).toBe(42)
    expect(number(`${LADDER} | Rd8#`)).toBeUndefined()
    expect(parseBank(`${LADDER} | Rd8# | 640 | Pasillo | #7`).entries[0]).toMatchObject({ number: 7, rating: 640, theme: 'Pasillo' })
  })
  it('una vez numerado el banco, todos tienen su número y ninguno se repite', () => {
    const numbers = PROBLEMS.map((p) => p.number).filter((n) => n !== undefined)
    if (!numbers.length) return
    expect(numbers).toHaveLength(PROBLEMS.length)
    expect(new Set(numbers).size).toBe(numbers.length)
  })
  it('una línea rota se avisa sin tirar las demás', () => {
    const { entries, errors } = parseBank(`# nota\nesto no vale\n${LADDER} | Rd8#`)
    expect(entries).toHaveLength(1)
    expect(errors[0]).toContain('línea 2')
  })
  it('rechaza soluciones que acaban moviendo el rival y posiciones imposibles', () => {
    expect(() => only(`${LADDER} | Rd8+ Kh7 | 500`)).toThrow()
    expect(() => only(`${LADDER} | Rd7 h6 | 500`)).toThrow('quien resuelve')
    expect(() => only('6rk/5Npp/8/8/8/8/8/6K1 w - - 0 1 | Nh6 | 500')).toThrow('jaque')
  })
})

describe('elección y ELO de los problemas', () => {
  const bank = [400, 900, 1000, 1600].map((rating) => ({ id: `p${rating}`, rating }) as ProblemEntry)

  it('elige el más cercano sin ver y, con todos vistos, repite el más antiguo', () => {
    expect(pickProblem(bank, 990, [])).toMatchObject({ entry: { id: 'p1000' }, repeated: false })
    expect(pickProblem(bank, 990, ['p1000'])).toMatchObject({ entry: { id: 'p900' }, repeated: false })
    expect(pickProblem(bank, 990, ['p900', 'p1600', 'p400', 'p1000'])).toMatchObject({ entry: { id: 'p900' }, repeated: true })
    expect(pickProblem([], 990, [])).toBeUndefined()
  })
  it('cuando se acaban los de su nivel repite los más antiguos, sin saltos de dificultad', () => {
    // Una muestra pequeña, para agotarla pronto sea cual sea el tamaño del banco.
    const bank = Array.from({ length: 1000 }, (_, i) => ({ id: `p${i}`, rating: 400 + ((i * 37) % 2000) }) as ProblemEntry)
    for (const level of [500, 1000, 1500, 2000]) {
      const seen: string[] = []
      let repeats = 0
      // Sin mejorar nunca, ve más problemas de los que tiene el banco.
      for (let turn = 0; turn < bank.length * 2; turn++) {
        const { entry, repeated } = pickProblem(bank, level, seen, turn)!
        expect(Math.abs(entry.rating - level), `nivel ${level}, turno ${turn}`).toBeLessThanOrEqual(400)
        expect(seen.slice(-RECENT_PROBLEMS)).not.toContain(entry.id)
        const at = seen.indexOf(entry.id)
        expect(repeated).toBe(at >= 0)
        if (repeated) {
          repeats++
          seen.splice(at, 1)
        }
        seen.push(entry.id)
      }
      expect(repeats).toBeGreaterThan(0)
    }
  })
  it('un repetido mueve el ELO menos que uno nuevo y no da fichas ni cuenta como acierto', () => {
    const profile = useProfile.getState
    profile().reset()
    const first = { ...PROBLEMS[0], rating: 600 }
    for (const p of PROBLEMS.slice(0, RECENT_PROBLEMS + 1)) profile().recordProblem({ ...p, rating: 600 }, false)
    const { points, problems, rating } = profile()
    const skill: Skill = { rating: problems.rating ?? rating, deviation: problems.deviation, date: problems.history.at(-1)!.date }
    const fresh = rateProblem(skill, { rating: 600, deviation: first.deviation }, true).rating - skill.rating
    const delta = profile().recordProblem(first, true)
    expect(delta).toBeGreaterThan(0)
    expect(delta).toBeLessThan(fresh)
    expect(profile().points).toBe(points)
    // Fallado antes y acertado ahora: deja de figurar entre los fallados.
    expect(problems.missed).toContain(first.id)
    expect(profile().problems.missed).not.toContain(first.id)
    expect(profile().problems).toMatchObject({ attempts: problems.attempts, solved: problems.solved, repeats: 1 })
    profile().reset()
  })
  it('sube al acertar, baja al fallar, no puntúa dos veces y no toca el ELO de las partidas', () => {
    const profile = useProfile.getState
    profile().reset()
    const [a, b] = PROBLEMS
    const games = profile().ratings
    expect(problemElo(profile())).toBe(profile().rating)
    const up = profile().recordProblem({ ...a, rating: 600 }, true)
    expect(up).toBeGreaterThan(0)
    expect(profile().recordProblem({ ...a, rating: 600 }, true)).toBe(0)
    const down = profile().recordProblem({ ...b, rating: 600 }, false)
    expect(down).toBeLessThan(0)
    expect(profile().problems).toMatchObject({ rating: 600 + up + down, peak: 600 + up, attempts: 2, solved: 1, streak: 0, bestStreak: 1, seen: [a.id, b.id] })
    expect(profile().ratings).toEqual(games)
    profile().reset()
  })

  it('elige el puzle diario de forma determinista y registra racha sin tocar el ELO', () => {
    const a = pickDailyProblem(PROBLEMS, '2026-12-25')
    const b = pickDailyProblem(PROBLEMS, '2026-12-25')
    const c = pickDailyProblem(PROBLEMS, '2026-12-26')
    expect(a).toBeDefined()
    expect(a?.id).toBe(b?.id)
    expect(a?.id).not.toBe(c?.id)

    const profile = useProfile.getState
    profile().reset()
    const eloBefore = problemElo(profile())
    profile().recordDailyProblem('2026-12-24', true)
    profile().recordDailyProblem('2026-12-25', false)
    profile().recordDailyProblem('2026-12-25', true)
    expect(problemElo(profile())).toBe(eloBefore)
    expect(profile().problems.attempts).toBe(0)
    expect(currentStreak(profile().dailyProblem.solvedDates, '2026-12-25')).toBe(2)
    expect(profile().dailyProblem.today).toEqual({ date: '2026-12-25', solved: true, attempts: 2 })
    profile().reset()
  })

  it('traduce etiquetas y temas de problemas a español e inglés', () => {
    expect(translate('es', 'daily.title')).toBe('Puzle del día')
    expect(translate('en', 'daily.title')).toBe('Daily puzzle')
    expect(translate('en', 'problems.mateIn', { n: 2 })).toBe('Mate in 2')
    expect(problemThemeLabel('en', 'Mate en 3')).toBe('Mate in 3')
    expect(problemThemeLabel('en', 'Ataque doble')).toBe('Fork')
  })
})

describe('algoritmo del ELO de problemas', () => {
  const now = Date.UTC(2026, 0, 1)
  const settled: Skill = { rating: 1200, deviation: 52, date: now }
  const change = (rating: number, solved: boolean, player = settled, deviation = 150) =>
    rateProblem(player, { rating, deviation }, solved, now).rating - player.rating

  it('mueve más cuanto más sorprende el resultado, y siempre en su sentido', () => {
    expect(change(1500, true)).toBeGreaterThan(change(1200, true))
    expect(change(1200, true)).toBeGreaterThan(change(900, true))
    expect(change(900, false)).toBeLessThan(change(1200, false))
    expect(change(1200, false)).toBeLessThan(change(1500, false))
    expect(change(100, true)).toBeGreaterThan(0)
    expect(change(3000, false)).toBeLessThan(0)
  })
  it('acertar y fallar un problema de tu nivel pesan lo mismo', () => {
    expect(change(1200, true)).toBe(-change(1200, false))
  })
  it('se mueve menos con el nivel ya medido y con dificultades poco fiables', () => {
    expect(change(1200, true)).toBeLessThan(change(1200, true, { ...settled, deviation: START_DEVIATION }))
    expect(change(1200, true, settled, 300)).toBeLessThan(change(1200, true, settled, 50))
  })
  it('tras una temporada sin jugar vuelve a dudar del nivel', () => {
    const later = rateProblem(settled, { rating: 1200, deviation: 150 }, true, now + 90 * 86_400_000)
    expect(later.rating - 1200).toBeGreaterThan(change(1200, true))
  })

  it('encuentra el nivel real y se queda cerca, aunque las dificultades estén mal estimadas', () => {
    const rng = seededRng('glicko')
    const noise = () => (rng() + rng() + rng() + rng() - 2) * 260
    for (const [start, real] of [[1100, 1100], [900, 1400], [1600, 1100]]) {
      let error = 0
      const players = 60
      for (let n = 0; n < players; n++) {
        let skill: Skill = { rating: start, deviation: START_DEVIATION }
        for (let i = 0; i < 80; i++) {
          const rating = skill.rating + (rng() - 0.5) * 240
          const solved = rng() < 1 / (1 + 10 ** ((rating + noise() - real) / 400))
          skill = rateProblem(skill, { rating, deviation: 150 }, solved, now)
        }
        error += Math.abs(skill.rating - real) / players
      }
      expect(error, `de ${start} a ${real}`).toBeLessThan(100)
    }
  })
})
