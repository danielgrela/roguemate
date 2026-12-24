import { Chess } from 'chess.js'
import { useState } from 'react'
import { Board } from '../components/Board.tsx'
import { Icon } from '../components/Icon.tsx'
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
    <div className="game">
      <header className="game-top">
        <button className="round" aria-label="Volver al perfil" onClick={() => go('perfil')}><Icon name="left" /></button>
        <p className="rival-name"><strong>{color === 'w' ? 'Juegan blancas' : 'Juegan negras'}</strong></p>
      </header>
      <Board fen={chess.fen()} orientation={color} lastMove={shown}
        onMove={phase.name === 'try' ? (uci) => void attempt(uci) : undefined}
        badge={phase.name === 'right' ? { square: uciParts(phase.move!).to, cls: 'mejor' } : phase.name === 'wrong' ? { square: uciParts(phase.move!).to, cls: 'error' } : undefined} />
      <footer className="game-bottom">
        <div className="ask">
          <p aria-live="polite">
            {phase.error}
            {phase.name === 'try' && !phase.error && <>Aquí fallaste con <strong>{figurine(sanOf(puzzle.fen, puzzle.played))}</strong>. Busca algo mejor.</>}
            {phase.name === 'checking' && 'Comprobando…'}
            {phase.name === 'wrong' && <><strong>{figurine(sanOf(puzzle.fen, phase.move!))}</strong> tampoco.</>}
            {phase.name === 'right' && <>Bien visto. {!failed && <Points value={SOLVE_POINTS} />}</>}
            {phase.name === 'shown' && <>Era <strong>{figurine(sanOf(puzzle.fen, puzzle.best))}</strong>.</>}
          </p>
          {phase.name === 'wrong' && <button className="btn primary" onClick={() => setPhase({ name: 'try' })}>Otra vez</button>}
          {done && <button className="btn primary" onClick={onNext}>Siguiente</button>}
          {!done && phase.name !== 'checking' && <button className="btn" onClick={() => { setFailed(true); setPhase({ name: 'shown' }) }}>Solución</button>}
        </div>
      </footer>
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
      <h1>{queue.length ? 'Todo repasado' : 'Nada que repasar'}</h1>
      <p>Tus próximos errores aparecerán aquí.</p>
      <button className="btn primary big" onClick={() => go('perfil')}>Volver</button>
    </div>
  )
}
