import { describe, expect, it } from 'vitest'
import { packBank, readBank, type PackedBank } from '../scripts/bank.ts'
import { problemThemeLabel, translate } from '../src/lib/i18n.ts'
import { ProblemBank } from '../src/lib/problemBank.ts'
import { decodeShard } from '../src/lib/problemCodec.ts'
import { rateProblem, RECENT_PROBLEMS, START_DEVIATION, type Skill } from '../src/lib/problemRating.ts'
import { parseBank, resolveProblem, type ProblemEntry } from '../src/lib/problems.ts'
import { seededRng } from '../src/lib/roguelike.ts'
import { currentStreak, problemElo, useProfile } from '../src/store/profile.ts'
import { dailyReference, pickReference } from './bankReference.ts'

const { entries: PROBLEMS, warnings: WARNINGS } = readBank()
const PACKED = packBank(PROBLEMS)
const LADDER = '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1'
const only = (line: string) => resolveProblem(parseBank(line).entries[0])

/** Un banco que se descarga de la memoria y apunta qué trozos se han pedido. */
function open({ index, parts }: PackedBank, fetchPart = async (part: number) => parts[part]) {
  const fetched: number[] = []
  const bank = new ProblemBank(index, (part) => {
    fetched.push(part)
    return fetchPart(part)
  })
  return { bank, fetched }
}
/** Posiciones de verdad con las dificultades que se pidan. */
const rated = (ratings: number[]) => ratings.map((rating, i): ProblemEntry => ({ ...PROBLEMS[i * 7], rating }))

describe('banco de problemas', () => {
  // Todas las jugadas de todos los problemas se revisan con «npm run test:bank».
  it('todas las líneas están bien escritas y una muestra se resuelve', () => {
    expect(WARNINGS).toEqual([])
    expect(PACKED.warnings).toEqual([])
    for (let i = 0; i < PROBLEMS.length; i += 97) expect(() => resolveProblem(PROBLEMS[i]), PROBLEMS[i].fen).not.toThrow()
  })
  it('el banco compilado conserva todos los problemas', () => {
    const { index, parts } = PACKED
    const packed = index.sizes.flatMap((size, i) => decodeShard(parts[i], size, index.themes))
    expect(packed).toHaveLength(PROBLEMS.length)
    // Los contadores de jugadas del final de la posición son lo único que no se guarda.
    const fen = (e: ProblemEntry) => e.fen.split(' ').slice(0, 4).join(' ')
    const text = (e: ProblemEntry) => [e.id, fen(e), e.number, e.rating, e.deviation, e.theme, e.rivalFirst].join('|')
    const wrong = packed.filter((e) => {
      const source = PROBLEMS[e.order]
      const solution = source.rivalFirst ? source.solution : resolveProblem(source).moves.join(' ')
      return text(e) !== text(source) || e.solution !== solution
    })
    expect(wrong).toEqual([])
  })
  it('un problema que no se puede compilar se avisa sin perder los demás', () => {
    const [a, b, c] = PROBLEMS.slice(1000)
    const { index, warnings } = packBank([a, { ...b, solution: 'a1a1' }, c])
    expect(index.sizes).toEqual([2])
    expect(warnings).toHaveLength(1)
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
    const numbers = PROBLEMS.map((p) => p.number).filter((n): n is number => n !== undefined)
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
  it('elige el más cercano sin ver y, con todos vistos, repite el más antiguo', async () => {
    const entries = rated([400, 900, 1000, 1600])
    const [p400, p900, p1000, p1600] = entries.map((e) => e.id)
    const { bank } = open(packBank(entries))
    const pick = (seen: string[]) => bank.find(() => bank.pick(990, seen))
    expect(await pick([])).toMatchObject({ entry: { id: p1000 }, repeated: false })
    expect(await pick([p1000])).toMatchObject({ entry: { id: p900 }, repeated: false })
    expect(await pick([p900, p1600, p400, p1000])).toMatchObject({ entry: { id: p900 }, repeated: true })
    const empty = open(packBank([])).bank
    expect(await empty.find(() => empty.pick(990, []))).toBeUndefined()
  })
  it('cuando se acaban los de su nivel repite los más antiguos, sin saltos de dificultad', async () => {
    // Una muestra pequeña, para agotarla pronto sea cual sea el tamaño del banco.
    const size = 1000
    const { bank } = open(packBank(rated(Array.from({ length: size }, (_, i) => 400 + ((i * 37) % 2000)))))
    for (const level of [500, 1000, 1500, 2000]) {
      const seen: string[] = []
      let repeats = 0
      // Sin mejorar nunca, ve más problemas de los que tiene el banco.
      for (let turn = 0; turn < size * 2; turn++) {
        const { entry, repeated } = (await bank.find(() => bank.pick(level, seen, turn)))!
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
  it('por trozos elige lo mismo que mirando todo el banco', async () => {
    const rng = seededRng('trozos')
    const int = (from: number, to: number) => from + Math.floor(rng() * (to - from))
    const levels = [-500, 100, 400, 2990, 3400]
    const check = async (entries: ProblemEntry[], bank: ProblemBank, seen: string[], label: string) => {
      const level = rng() < 0.2 ? levels[int(0, levels.length)] : int(100, 3300)
      const turn = seen.length + int(0, 9)
      const expected = pickReference(entries, level, seen, turn)
      const picked = await bank.find(() => bank.pick(level, seen, turn))
      expect([picked?.entry.id, picked?.repeated], `${label}, nivel ${level}, turno ${turn}`).toEqual([expected?.entry.id, expected?.repeated])
    }
    // Bancos con huecos y empates, casi agotados o agotados del todo.
    for (let n = 0; n < 40; n++) {
      const step = [1, 25, 100][int(0, 3)]
      const entries = rated(Array.from({ length: int(1, 2500) }, () => 400 + step * int(0, 2600 / step)))
      const packed = packBank(entries)
      for (let k = 0; k < 6; k++) {
        const share = [0, 0.5, 0.95, 0.995, 1][int(0, 5)]
        const [from, to] = rng() < 0.5 ? [0, 9999] : [int(300, 1500), int(1500, 3000)]
        const seen = entries.filter((e) => e.rating >= from && e.rating <= to && rng() < share).map((e) => e.id)
        for (let i = seen.length - 1; i > 0; i--) {
          const j = int(0, i + 1)
          ;[seen[i], seen[j]] = [seen[j], seen[i]]
        }
        if (rng() < 0.3) seen.unshift('retirado del banco w')
        await check(entries, open(packed).bank, seen, `banco ${n}`)
      }
    }
    // El banco de verdad, sin ver nada y con tramos enteros ya vistos.
    const { bank } = open(PACKED)
    for (let n = 0; n < 30; n++) {
      const from = int(300, 2900)
      const to = from + int(0, 700)
      await check(PROBLEMS, bank, n % 3 ? PROBLEMS.filter((e) => e.rating >= from && e.rating <= to).map((e) => e.id) : [], 'completo')
    }
  }, 60_000)
  it('solo descarga lo que hace falta', async () => {
    const { bank, fetched } = open(PACKED)
    expect(bank.now(() => bank.pick(1210, []))).toBeUndefined()
    await bank.find(() => bank.pick(1210, []))
    expect(fetched.length).toBeLessThanOrEqual(2)
    expect(bank.now(() => bank.pick(1210, []))).toBeDefined()
    // El enlace a un problema: el orden del banco y su trozo.
    const before = fetched.length
    expect(await bank.find(() => bank.byNumber(PROBLEMS.at(-1)!.number!))).toMatchObject({ id: PROBLEMS.at(-1)!.id })
    expect(fetched.length - before).toBeLessThanOrEqual(2)
    expect(await bank.find(() => bank.byNumber(99_999_999))).toBeUndefined()
  })
  it('encuentra los de la historia y sabe cuáles ya no están', async () => {
    const { bank } = open(PACKED)
    for (const e of [PROBLEMS[0], PROBLEMS[50_000], PROBLEMS.at(-1)!]) {
      expect(await bank.find(() => bank.byId(e.id, 1200))).toMatchObject({ number: e.number, rating: e.rating })
    }
    expect(await bank.find(() => bank.byId('8/8/8/8/8/8/8/8 w', 1200))).toBeUndefined()
  })
  it('si falla la descarga lo dice y se puede volver a intentar', async () => {
    let online = false
    const { bank } = open(PACKED, async (part) => {
      if (!online) throw new Error('sin red')
      return PACKED.parts[part]
    })
    await expect(bank.find(() => bank.pick(1200, []))).rejects.toThrow('sin red')
    online = true
    expect(await bank.find(() => bank.pick(1200, []))).toBeDefined()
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

  it('el puzle diario es el que toca por fecha en el banco entero', async () => {
    const { bank } = open(PACKED)
    const ids = new Set<string>()
    for (let day = 0; day < 400; day++) {
      const date = new Date(Date.UTC(2026, 0, 1 + day)).toISOString().slice(0, 10)
      const entry = await bank.find(() => bank.daily(date))
      expect(entry?.id, date).toBe(dailyReference(PROBLEMS, date)!.id)
      ids.add(entry!.id)
    }
    expect(ids.size).toBeGreaterThan(300)
    // Si el que toca no se puede usar, hay otro.
    const first = bank.daily('2026-12-25')!
    expect(await bank.find(() => bank.daily('2026-12-25', new Set([first.id])))).not.toMatchObject({ id: first.id })
  }, 30_000)

  it('el puzle diario registra racha sin tocar el ELO', () => {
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
