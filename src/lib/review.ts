import type { MoveReview, SavedGame } from '../store/profile.ts'
import { FEN_MOVE_PREFIX, isFenMove, isSpecialMove, PASS_MOVE, replay, toWhite, uciParts } from './chess.ts'
import { classifyMove, winPercent } from './classify.ts'
import { reviewWorkers } from './engine.ts'
import { isBookPosition } from './openings.ts'
import { passTurn } from './see.ts'
import type { Analysis } from './uci.ts'

export function positions(game: Pick<SavedGame, 'startFen' | 'moves'>): { fens: string[]; sans: string[] } {
  const chess = replay(game.startFen, [])
  const fens = [chess.fen()]
  const sans: string[] = []
  for (const uci of game.moves) {
    if (uci === PASS_MOVE) {
      const flipped = passTurn(chess.fen())
      if (flipped) chess.load(flipped)
      sans.push('—')
    } else if (isFenMove(uci)) {
      chess.load(uci.slice(FEN_MOVE_PREFIX.length))
      sans.push('★')
    } else {
      sans.push(chess.move(uciParts(uci)).san)
    }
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
  const workers = reviewWorkers()
  const analyses = new Array<Analysis>(fens.length)
  let next = 0
  let completed = 0

  // Repartimos las posiciones entre los workers disponibles en paralelo.
  await Promise.all(
    workers.map(async (worker) => {
      while (!signal.aborted) {
        const idx = next++
        if (idx >= fens.length) break
        analyses[idx] = await worker.analyze(fens[idx], opts, signal)
        completed++
        if (completed > 1) onProgress(Math.min(completed - 1, game.moves.length), game.moves.length)
      }
    }),
  )
  signal.throwIfAborted()

  const out: MoveReview[] = []
  for (let i = 0; i < game.moves.length; i++) {
    const before = analyses[i]
    const after = analyses[i + 1]
    const mover = winPercent(after.lines[0])
    const whiteToMove = fens[i + 1].split(' ')[1] === 'w'
    // En posición de mate la puntuación es 0 y su signo se pierde: se guarda como mate del que acaba de mover.
    const mated = after.lines[0].mate === 0
    if (isSpecialMove(game.moves[i])) {
      out.push({
        cls: 'buena',
        loss: 0,
        best: '',
        white: whiteToMove ? mover : 100 - mover,
        score: mated ? { mate: 0 } : toWhite(after.lines[0], fens[i + 1]),
      })
      continue
    }
    const prevWasSpecial = i > 0 && isSpecialMove(game.moves[i - 1])
    const { cls, loss } = classifyMove({
      uci: game.moves[i],
      before,
      after,
      previousLoss: prevWasSpecial ? undefined : out[i - 1]?.loss,
      isBook: isBookPosition(fens[i + 1]),
    })
    out.push({
      cls, loss, best: before.lines[0].pv[0],
      white: whiteToMove ? mover : 100 - mover,
      score: mated ? { mate: 0 } : toWhite(after.lines[0], fens[i + 1]),
    })
  }
  onProgress(game.moves.length, game.moves.length)
  return out
}
