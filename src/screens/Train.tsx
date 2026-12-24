import { Chess } from 'chess.js'
import { useEffect, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Board } from '../components/Board.tsx'
import { Icon } from '../components/Icon.tsx'
import { Points } from '../components/ui.tsx'
import { figurine, sanOf, uciParts } from '../lib/chess.ts'
import { classifyMove } from '../lib/classify.ts'
import { analyst, LIVE_SEARCH } from '../lib/engine.ts'
import { go } from '../lib/router.ts'
import { play } from '../lib/sound.ts'
import { BUILTIN_TACTICS } from '../lib/tactics.ts'
import { isPuzzleDue, SRS_INTERVAL_DAYS, useProfile, type Puzzle } from '../store/profile.ts'

const SOLVE_POINTS = 5
const RUSH_SECONDS = 180
const RUSH_LIVES = 3

type Phase = { name: 'try' | 'checking' | 'wrong' | 'right' | 'shown'; move?: string; error?: string }

function Exercise({ puzzle, streak, onResult }: { puzzle: Puzzle; streak: number; onResult: (clean: boolean) => void }) {
  const solvePuzzle = useProfile((p) => p.solvePuzzle)
  const [phase, setPhase] = useState<Phase>({ name: 'try' })
  const [failed, setFailed] = useState(false)
  const color = puzzle.fen.split(' ')[1] as 'w' | 'b'
  const level = puzzle.level ?? 0

  const attempt = async (uci: string) => {
    setPhase({ name: 'checking', move: uci })
    try {
      const chess = new Chess(puzzle.fen)
      chess.move(uciParts(uci))
      const [before, after] = [await analyst().analyze(puzzle.fen, LIVE_SEARCH), await analyst().analyze(chess.fen(), LIVE_SEARCH)]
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
        <p className="rival-name">
          <strong>{color === 'w' ? 'Juegan blancas' : 'Juegan negras'}</strong>
          <span>SRS {Math.min(level + 1, SRS_INTERVAL_DAYS.length)}/{SRS_INTERVAL_DAYS.length}{streak > 0 ? ` · Racha ${streak}` : ''}</span>
        </p>
      </header>
      <Board
        fen={chess.fen()}
        orientation={color}
        lastMove={shown}
        onMove={phase.name === 'try' ? (uci) => void attempt(uci) : undefined}
        badge={phase.name === 'right' ? { square: uciParts(phase.move!).to, cls: 'mejor' } : phase.name === 'wrong' ? { square: uciParts(phase.move!).to, cls: 'error' } : undefined}
      />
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
          {done && <button className="btn primary" onClick={() => onResult(!failed && phase.name === 'right')}>Siguiente</button>}
          {!done && phase.name !== 'checking' && <button className="btn" onClick={() => { setFailed(true); setPhase({ name: 'shown' }) }}>Solución</button>}
        </div>
      </footer>
    </div>
  )
}

interface RushItem {
  id: string
  theme: string
  fen: string
  best: string
}

function buildRushDeck(puzzles: Puzzle[]): RushItem[] {
  const mine: RushItem[] = puzzles.map((p) => ({ id: p.id, theme: 'Error propio', fen: p.fen, best: p.best }))
  const combined = [...BUILTIN_TACTICS, ...mine]
  for (let i = combined.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[combined[i], combined[j]] = [combined[j], combined[i]]
  }
  return combined
}

function PuzzleRush({ onExit }: { onExit: () => void }) {
  const { puzzles, bestRush, recordRushScore } = useProfile(
    useShallow((p) => ({ puzzles: p.puzzles, bestRush: p.stats.bestRush ?? 0, recordRushScore: p.recordRushScore })),
  )
  const [deck, setDeck] = useState<RushItem[]>(() => buildRushDeck(puzzles))
  const [idx, setIdx] = useState(0)
  const [score, setScore] = useState(0)
  const [lives, setLives] = useState(RUSH_LIVES)
  const [secondsLeft, setSecondsLeft] = useState(RUSH_SECONDS)
  const [feedback, setFeedback] = useState<{ ok: boolean; move: string } | null>(null)
  const [over, setOver] = useState(false)

  useEffect(() => {
    if (over) return
    const t = setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          setOver(true)
          return 0
        }
        return s - 1
      })
    }, 1000)
    return () => clearInterval(t)
  }, [over])

  useEffect(() => {
    if (over) recordRushScore(score)
  }, [over, score, recordRushScore])

  const item = deck[idx % deck.length]
  const color = item.fen.split(' ')[1] as 'w' | 'b'

  const handleMove = (uci: string) => {
    if (over || feedback) return
    const chess = new Chess(item.fen)
    chess.move(uciParts(uci))
    const ok = uci === item.best || chess.isCheckmate()
    setFeedback({ ok, move: uci })
    if (ok) {
      play('brilliant')
      setScore((s) => s + 1)
      setTimeout(() => {
        setFeedback(null)
        setIdx((i) => i + 1)
      }, 380)
    } else {
      play('warn')
      const nextLives = lives - 1
      setLives(nextLives)
      setTimeout(() => {
        setFeedback(null)
        if (nextLives <= 0) setOver(true)
        else setIdx((i) => i + 1)
      }, 550)
    }
  }

  const restart = () => {
    setDeck(buildRushDeck(puzzles))
    setIdx(0)
    setScore(0)
    setLives(RUSH_LIVES)
    setSecondsLeft(RUSH_SECONDS)
    setFeedback(null)
    setOver(false)
  }

  if (over) {
    return (
      <div className="empty">
        <h1 className="huge">Racha: {score}</h1>
        <p>Mejor marca: <strong>{Math.max(bestRush, score)}</strong> tácticas.</p>
        <div className="row">
          <button className="btn primary big" onClick={restart}>Otra racha</button>
          <button className="btn big" onClick={onExit}>Volver</button>
        </div>
      </div>
    )
  }

  const mm = Math.floor(secondsLeft / 60)
  const ss = String(secondsLeft % 60).padStart(2, '0')
  const boardChess = new Chess(item.fen)
  if (feedback) boardChess.move(uciParts(feedback.move))

  return (
    <div className="game">
      <header className="game-top">
        <button className="round" aria-label="Salir de la racha" onClick={onExit}><Icon name="left" /></button>
        <p className="rival-name">
          <strong>{item.theme}</strong>
          <span>Puntos: {score}</span>
        </p>
        <div className="lives" aria-label={`${lives} vidas`}>
          {Array.from({ length: lives }, (_, i) => <Icon key={i} name="heart" />)}
        </div>
        <span className={`clock running${secondsLeft < 30 ? ' low' : ''}`}>{mm}:{ss}</span>
      </header>
      <Board
        fen={boardChess.fen()}
        orientation={color}
        lastMove={feedback?.move}
        onMove={!feedback ? handleMove : undefined}
        badge={feedback ? { square: uciParts(feedback.move).to, cls: feedback.ok ? 'mejor' : 'error' } : undefined}
      />
      <footer className="game-bottom">
        <div className="status">
          <p className="praise">
            {feedback ? (feedback.ok ? '¡Correcto!' : `Era ${figurine(sanOf(item.fen, item.best))}`) : (color === 'w' ? 'Juegan blancas' : 'Juegan negras')}
          </p>
        </div>
      </footer>
    </div>
  )
}

export function TrainScreen() {
  const { puzzles, bestRush } = useProfile(useShallow((p) => ({ puzzles: p.puzzles, bestRush: p.stats.bestRush ?? 0 })))
  const [mode, setMode] = useState<'srs' | 'rush'>('srs')
  const [queue] = useState(() => puzzles.filter((p) => isPuzzleDue(p)))
  const [index, setIndex] = useState(0)
  const [streak, setStreak] = useState(0)

  if (mode === 'rush') return <PuzzleRush onExit={() => setMode('srs')} />

  const puzzle = queue[index]
  if (puzzle) {
    return (
      <Exercise
        key={puzzle.id}
        puzzle={puzzle}
        streak={streak}
        onResult={(clean) => {
          setStreak(clean ? streak + 1 : 0)
          setIndex(index + 1)
        }}
      />
    )
  }
  return (
    <div className="empty">
      <h1>{queue.length ? 'Todo repasado hoy' : 'Nada pendiente hoy'}</h1>
      <p>Tus errores vuelven a los 1, 3 y 7 días para fijarlos. O prueba una racha táctica de 3 min (récord: <strong>{bestRush}</strong>).</p>
      <div className="row">
        <button className="btn primary big" onClick={() => setMode('rush')}>Racha 3 min</button>
        <button className="btn big" onClick={() => go('perfil')}>Volver</button>
      </div>
    </div>
  )
}
