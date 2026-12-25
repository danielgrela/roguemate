// Mantiene el banco de problemas de src/problems con Stockfish.
//   npm run problems              revisa todo el banco
//   npm run problems -- "FEN"     resuelve la posición y la añade a propios.txt
//   npm run problems -- 50        saca 50 problemas de partidas entre bots y los añade a generados.txt
import { appendFileSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Chess } from 'chess.js'
import { botPlan, pickMove } from '../src/lib/bot.ts'
import { winPercent } from '../src/lib/classify.ts'
import { estimateRating, parseBank, resolveProblem } from '../src/lib/problems.ts'
import { Engine } from '../src/lib/uci.ts'
import { nodeTransport } from './node-engine.ts'

const FOLDER = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'problems')
const DEEP = { depth: 16, multipv: 2 }
const QUICK = { depth: 10, multipv: 2 }
/** Ventaja mínima (probabilidad de ganar) de la solución y distancia con la segunda mejor jugada. */
const WINNING = 78
const MARGIN = 28
const MAX_STEPS = 5

const transport = nodeTransport()
const engine = new Engine(transport)

/** La única jugada que gana (o que da mate antes que ninguna), o null si no la hay. */
async function onlyMove(fen: string, search = DEEP): Promise<{ uci: string; mate: boolean } | null> {
  // Sin vaciar su memoria, el veredicto de los casos límite cambiaría según lo analizado antes.
  if (search === DEEP) transport.send('ucinewgame')
  const [best, second] = (await engine.analyze(fen, search)).lines
  if (!best?.pv.length || winPercent(best) < WINNING) return null
  const mate = best.mate !== undefined
  // La pantalla anuncia «Mate en 3»: otra jugada que gane más despacio no es una segunda solución.
  const unique = !second || (mate
    ? !(second.mate !== undefined && second.mate > 0 && second.mate <= best.mate!)
    : winPercent(best) - winPercent(second) >= MARGIN)
  return unique ? { uci: best.pv[0], mate } : null
}

/** Alarga la solución mientras quien resuelve solo tenga una jugada buena. */
async function solve(fen: string): Promise<string[] | null> {
  const chess = new Chess(fen)
  const san: string[] = []
  let solved: string[] | null = null
  let mating = false
  for (let step = 0; step < MAX_STEPS; step++) {
    const move = await onlyMove(chess.fen())
    if (!move) break
    mating ||= move.mate
    san.push(chess.move(move.uci).san)
    solved = [...san]
    if (chess.isGameOver()) return solved
    san.push(chess.move((await engine.analyze(chess.fen(), DEEP)).lines[0].pv[0]).san)
  }
  // Un mate que se queda a medias porque hay varios caminos dejaría a quien resuelve sin verlo.
  return mating ? null : solved
}

const files = () => readdirSync(FOLDER).filter((f) => /\.(txt|csv)$/.test(f))
const read = (file: string) => parseBank(readFileSync(join(FOLDER, file), 'utf8'))

function add(file: string, fen: string, solution: string[]) {
  const line = `${fen} | ${solution.join(' ')}`
  const problem = resolveProblem(parseBank(line).entries[0])
  // Hasta que el banco se numera por primera vez (scripts/number.ts), los nuevos tampoco llevan número.
  const last = Math.max(0, ...files().map((f) => read(f).entries.reduce((max, e) => Math.max(max, e.number ?? 0), 0)))
  const full = `${line} | ${estimateRating(problem)} | ${problem.theme}${last ? ` | #${last + 1}` : ''}`
  appendFileSync(join(FOLDER, file), `${full}\n`)
  console.log(full)
}

async function review() {
  const seen = new Map<string, string>()
  let total = 0
  let bad = 0
  for (const file of files()) {
    const { entries, errors } = read(file)
    const report = (text: string) => {
      bad++
      console.log(`${file}: ${text}`)
    }
    errors.forEach(report)
    for (const entry of entries) {
      total++
      if (seen.has(entry.id)) report(`repetido (${seen.get(entry.id)}): ${entry.fen}`)
      seen.set(entry.id, file)
      try {
        const { moves, color } = resolveProblem(entry)
        const chess = new Chess(entry.fen)
        for (const uci of moves) {
          if (chess.turn() === color) {
            const best = await onlyMove(chess.fen())
            if (best?.uci !== uci) {
              report(`${entry.fen}\n  ${chess.move(uci).san} no es la única buena${best ? `; Stockfish prefiere ${best.uci}` : ''}`)
              break
            }
          }
          chess.move(uci)
        }
      } catch (e) {
        report(`${entry.fen}\n  ${e instanceof Error ? e.message : e}`)
      }
    }
  }
  console.log(`${total} problemas revisados, ${bad} con avisos`)
  if (bad) process.exitCode = 1
}

async function generate(wanted: number) {
  const known = new Set(files().flatMap((f) => read(f).entries.map((e) => e.id)))
  for (let found = 0; found < wanted;) {
    const chess = new Chess()
    const elo = 1000 + Math.random() * 1100
    let before = 50
    while (!chess.isGameOver() && chess.history().length < 120) {
      const fen = chess.fen()
      const { lines } = await engine.analyze(fen, QUICK)
      const win = winPercent(lines[0])
      const last = chess.history({ verbose: true }).at(-1)
      const id = fen.split(' ').slice(0, 2).join(' ')
      // Interesa el momento justo en que el rival falla: si ya se iba ganando, casi todo gana y solo un mate es claro.
      const fresh = before < 65 || (lines[0].mate !== undefined && before < 99)
      const chance = last && fresh && !known.has(id) && await onlyMove(fen, QUICK)
      // Recapturar es automático y no enseña nada.
      if (chance && !(last.captured && chance.uci.slice(2, 4) === last.to)) {
        const solution = await solve(fen)
        // Con una sola jugada que no es mate no se ve qué se gana.
        if (solution && (solution.length > 1 || solution[0].endsWith('#'))) {
          known.add(id)
          add('generados.txt', fen, solution)
          if (++found >= wanted) return
        }
      }
      const plan = botPlan(elo)
      const legal = chess.moves({ verbose: true }).map((m) => m.lan)
      const search = plan.search.uciElo ? { ...plan.search, movetime: 40 } : plan.search
      chess.move(pickMove((await engine.analyze(fen, search)).lines, legal, plan))
      before = 100 - win
    }
  }
}

const arg = process.argv.slice(2).join(' ').trim()
if (!arg) await review()
else if (/^\d+$/.test(arg)) await generate(Number(arg))
else {
  const solution = await solve(arg)
  if (solution) add('propios.txt', new Chess(arg).fen(), solution)
  else {
    console.log('No vale como problema: ninguna jugada gana con claridad, o ganan varias.')
    process.exitCode = 1
  }
}
process.exit()
