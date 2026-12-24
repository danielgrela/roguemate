import { Chess } from 'chess.js'
import { useState } from 'react'
import { Board } from '../components/Board.tsx'
import { Points } from '../components/ui.tsx'
import { figurine, sanOf, uciParts } from '../lib/chess.ts'
import { classifyMove } from '../lib/classify.ts'
import { analyst, LIVE_SEARCH } from '../lib/engine.ts'
import { go } from '../lib/router.ts'
import { play } from '../lib/sound.ts'
import { useProfile, type Puzzle } from '../store/profile.ts'

const SOLVE_POINTS = 5

type Phase = { name: 'try' | 'checking' | 'wrong' | 'right' | 'shown'; move?: string; error?: string }

function Exercise({ puzzle, onNext }: { puzzle: Puzzle; onNext: () => void }) {
  const solvePuzzle = useProfile((p) => p.solvePuzzle)
  const [phase, setPhase] = useState<Phase>({ name: 'try' })
  const [failed, setFailed] = useState(false)
  const color = puzzle.fen.split(' ')[1] as 'w' | 'b'

  const attempt = async (uci: string) => {
    setPhase({ name: 'checking', move: uci })
    try {
      const chess = new Chess(puzzle.fen)
      chess.move(uciParts(uci))
      const [before, after] = [await analyst().analyze(puzzle.fen, LIVE_SEARCH), await analyst().analyze(chess.fen(), LIVE_SEARCH)]
      // Vale cualquier jugada casi igual de buena, no solo la primera del motor.
      if (uci === puzzle.best || classifyMove({ uci, before, after }).loss < 3) {
        play('brilliant')
        solvePuzzle(puzzle.id, failed ? 0 : SOLVE_POINTS)
        setPhase({ name: 'right', move: uci })
      } else {
        play('warn')
        setFailed(true)
        setPhase({ name: 'wrong', move: uci })
      }
    } catch (e) {
      setPhase({ name: 'try', error: e instanceof Error ? e.message : String(e) })
    }
  }

  const shown = phase.name === 'shown' ? puzzle.best : phase.move
  const chess = new Chess(puzzle.fen)
  if (shown) chess.move(uciParts(shown))
  const done = phase.name === 'right' || phase.name === 'shown'

  return (
    <div className="table">
      <div className="table-board">
        <div className="board-row">
          <Board fen={chess.fen()} orientation={color} lastMove={shown}
            onMove={phase.name === 'try' ? (uci) => void attempt(uci) : undefined}
            badge={phase.name === 'right' ? { square: uciParts(phase.move!).to, cls: 'mejor' } : phase.name === 'wrong' ? { square: uciParts(phase.move!).to, cls: 'error' } : undefined} />
        </div>
      </div>
      <aside className="panel">
        <h1>Tus errores, otra vez</h1>
        <p>En esta posición jugaste {figurine(sanOf(puzzle.fen, puzzle.played))} y te costó caro. Juegan {color === 'w' ? 'blancas' : 'negras'}: encuentra algo mejor.</p>
        <div aria-live="polite">
          {phase.error && <p className="alert">{phase.error}</p>}
          {phase.name === 'checking' && <p className="note">Comprobando…</p>}
          {phase.name === 'wrong' && <p className="note">{figurine(sanOf(puzzle.fen, phase.move!))} tampoco es buena.</p>}
          {phase.name === 'right' && <p className="note">Bien visto. {!failed && <Points value={SOLVE_POINTS} />}</p>}
          {phase.name === 'shown' && <p className="note">La mejor era {figurine(sanOf(puzzle.fen, puzzle.best))}. Volverá a salir más adelante.</p>}
        </div>
        <div className="actions">
          {phase.name === 'wrong' && <button className="btn primary" onClick={() => setPhase({ name: 'try' })}>Probar otra</button>}
          {done && <button className="btn primary" onClick={onNext}>Siguiente</button>}
          {!done && phase.name !== 'checking' && <button className="btn" onClick={() => { setFailed(true); setPhase({ name: 'shown' }) }}>Ver la solución</button>}
        </div>
      </aside>
    </div>
  )
}

export function TrainScreen() {
  const puzzles = useProfile((p) => p.puzzles)
  // La cola se fija al entrar: si dependiera del perfil, al resolver un ejercicio desaparecería de la pantalla.
  const [queue] = useState(() => puzzles.filter((p) => !p.solved))
  const [index, setIndex] = useState(0)
  const puzzle = queue[index]
  if (puzzle) return <Exercise key={puzzle.id} puzzle={puzzle} onNext={() => setIndex(index + 1)} />
  return (
    <div className="empty">
      <h1>{queue.length ? 'No queda nada por repasar' : 'Aún no hay ejercicios'}</h1>
      <p>Cada error que cometas en una partida aparecerá aquí como ejercicio.</p>
      <button className="btn primary" onClick={() => go('escalada')}>Jugar</button>
    </div>
  )
}
