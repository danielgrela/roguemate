// Enfrenta niveles vecinos del rival y compara el resultado con el que predice la fórmula ELO.
// Uso: npm run calibrate -- [partidas por emparejamiento]
import { Chess } from 'chess.js'
import { botPlan, pickMove } from '../src/lib/bot.ts'
import { Engine } from '../src/lib/uci.ts'
import { nodeTransport } from './node-engine.ts'

const engine = new Engine(nodeTransport())

async function botMove(fen: string, elo: number) {
  const plan = botPlan(elo)
  const legal = new Chess(fen).moves({ verbose: true }).map((m) => m.lan)
  const search = plan.search.uciElo ? { ...plan.search, movetime: 60 } : plan.search
  return pickMove((await engine.analyze(fen, search)).lines, legal, plan)
}

/** Devuelve el resultado de las blancas: 1, 0,5 o 0. */
async function play(white: number, black: number): Promise<number> {
  const chess = new Chess()
  while (!chess.isGameOver() && chess.history().length < 240) {
    chess.move(await botMove(chess.fen(), chess.turn() === 'w' ? white : black))
  }
  if (chess.isCheckmate()) return chess.turn() === 'w' ? 0 : 1
  if (chess.isGameOver()) return 0.5
  const { cp = 0, mate } = (await engine.analyze(chess.fen(), { depth: 10 })).lines[0]
  const score = (mate !== undefined ? Math.sign(mate) * 9999 : cp) * (chess.turn() === 'w' ? 1 : -1)
  return score > 200 ? 1 : score < -200 ? 0 : 0.5
}

const games = Number(process.argv[2] ?? 40)
const levels = [250, 500, 750, 1000, 1200, 1400, 1600]
for (let i = 1; i < levels.length; i++) {
  const [low, high] = [levels[i - 1], levels[i]]
  let score = 0
  for (let g = 0; g < games; g++) score += g % 2 ? 1 - (await play(low, high)) : await play(high, low)
  const p = Math.min(0.99, Math.max(0.01, score / games))
  const diff = Math.round(-400 * Math.log10(1 / p - 1))
  console.log(`${high} contra ${low}: ${score}/${games}, diferencia medida ${diff} (esperada ${high - low})`)
}
process.exit(0)
