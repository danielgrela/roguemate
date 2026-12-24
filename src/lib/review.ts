import type { MoveReview, SavedGame } from '../store/profile.ts'
import { replay, toWhite, uciParts } from './chess.ts'
import { classifyMove, winPercent } from './classify.ts'
import { analyst } from './engine.ts'
import { isBookPosition } from './openings.ts'

export function positions(game: Pick<SavedGame, 'startFen' | 'moves'>): { fens: string[]; sans: string[] } {
  const chess = replay(game.startFen, [])
  const fens = [chess.fen()]
  const sans: string[] = []
  for (const uci of game.moves) {
    sans.push(chess.move(uciParts(uci)).san)
    fens.push(chess.fen())
  }
  return { fens, sans }
}

export async function reviewGame(
  game: Pick<SavedGame, 'startFen' | 'moves'>,
  depth: number,
  onProgress: (done: number, total: number) => void,
  signal: AbortSignal,
): Promise<MoveReview[]> {
  const { fens } = positions(game)
  const opts = { depth, multipv: 2, movetime: 4000 }
  const out: MoveReview[] = []
  let before = await analyst().analyze(fens[0], opts, signal)
  for (let i = 0; i < game.moves.length; i++) {
    const after = await analyst().analyze(fens[i + 1], opts, signal)
    const { cls, loss } = classifyMove({
      uci: game.moves[i], before, after, previousLoss: out[i - 1]?.loss, isBook: isBookPosition(fens[i + 1]),
    })
    const mover = winPercent(after.lines[0])
    const whiteToMove = fens[i + 1].split(' ')[1] === 'w'
    // En posición de mate la puntuación es 0 y su signo se pierde: se guarda como mate del que acaba de mover.
    const mated = after.lines[0].mate === 0
    out.push({
      cls, loss, best: before.lines[0].pv[0],
      white: whiteToMove ? mover : 100 - mover,
      score: mated ? { mate: 0 } : toWhite(after.lines[0], fens[i + 1]),
    })
    before = after
    onProgress(i + 1, game.moves.length)
  }
  return out
}
