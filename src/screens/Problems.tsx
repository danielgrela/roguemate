import { Chess } from 'chess.js'
import { useEffect, useMemo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Board } from '../components/Board.tsx'
import { EloChart } from '../components/EloChart.tsx'
import { Tower } from '../components/Tower.tsx'
import { Fold, Piece, Points } from '../components/ui.tsx'
import { figurine, replay, sanOf, uciParts } from '../lib/chess.ts'
import { rateProblem } from '../lib/problemRating.ts'
import { pickProblem, resolveProblem, type Problem } from '../lib/problems.ts'
import { play } from '../lib/sound.ts'
import { PROBLEMS } from '../problems/index.ts'
import { PROBLEM_POINTS, problemElo, problemSkill, useProfile } from '../store/profile.ts'

type Phase = 'play' | 'wrong' | 'right' | 'shown'

/** Resuelve la siguiente línea del banco; si alguna tiene jugadas imposibles, la salta. */
function nextProblem(): { problem: Problem; repeated: boolean } | undefined {
  const profile = useProfile.getState()
  let bank = PROBLEMS
  for (;;) {
    const pick = pickProblem(bank, problemElo(profile), profile.problems.seen)
    if (!pick) return undefined
    try {
      return { problem: resolveProblem(pick.entry), repeated: pick.repeated }
    } catch (e) {
      console.warn(`Problema con errores: ${pick.entry.fen}`, e)
      bank = bank.filter((p) => p !== pick.entry)
    }
  }
}

function Solver({ problem, repeated, onNext }: { problem: Problem; repeated: boolean; onNext: () => void }) {
  const { elo, streak, recordProblem } = useProfile(
    useShallow((p) => ({ elo: problemElo(p), streak: p.problems.streak, recordProblem: p.recordProblem })),
  )
  const { fen, moves, color, theme, mateIn } = problem
  // Lo que hay en juego se enseña antes de mover: así el cambio nunca sorprende.
  const [stakes] = useState(() => {
    const skill = problemSkill(useProfile.getState())
    const change = (solved: boolean) => Math.abs(rateProblem(skill, problem, solved).rating - skill.rating)
    return { win: change(true), lose: change(false) }
  })
  const [phase, setPhase] = useState<Phase>('play')
  const [ply, setPly] = useState(0)
  /** Jugada fuera de la solución: un fallo o un mate distinto del previsto. */
  const [stray, setStray] = useState<string>()
  /** Primer resultado y cuánto ha movido el ELO; sin definir hasta que se decide. */
  const [result, setResult] = useState<{ solved: boolean; delta: number }>()

  const position = useMemo(() => replay(fen, moves.slice(0, ply)).fen(), [fen, moves, ply])
  const shownFen = useMemo(() => (stray ? replay(position, [stray]).fen() : position), [position, stray])
  const mine = position.split(' ')[1] === color
  const ended = ply >= moves.length
  const lastMove = stray ?? moves[ply - 1]

  // Solo cuenta el primer resultado: fallar y acertar después no devuelve el ELO.
  const settle = (solved: boolean) => {
    if (!result) setResult({ solved, delta: recordProblem(problem, solved) })
  }

  // El tablero mueve solo cuando le toca al rival o cuando se enseña la solución.
  useEffect(() => {
    if (ended || (phase !== 'shown' && (phase !== 'play' || mine))) return
    const t = setTimeout(() => {
      setPly(ply + 1)
      play('move')
    }, phase === 'shown' ? 750 : 450)
    return () => clearTimeout(t)
  }, [phase, ply, mine, ended])

  const onMove = (uci: string) => {
    const expected = uci === moves[ply]
    const chess = new Chess(position)
    chess.move(uciParts(uci))
    if (!expected && !chess.isCheckmate()) {
      play('warn')
      setStray(uci)
      setPhase('wrong')
      settle(false)
      return
    }
    if (expected) setPly(ply + 1)
    else setStray(uci)
    if (!expected || ply + 1 >= moves.length) {
      play('brilliant')
      setPhase('right')
      settle(true)
    } else play(chess.inCheck() ? 'check' : 'move')
  }

  const giveUp = () => {
    settle(false)
    setStray(undefined)
    setPhase('shown')
  }

  const delta = result?.delta
  const done = phase === 'right' || phase === 'shown'
  const clean = !!result?.solved && !repeated
  const firstMove = problem.rivalFirst ? 1 : 0
  const found = phase === 'right' ? mateIn : Math.ceil((ply - firstMove) / 2)

  return (
    <div className={`problem ${phase}`}>
      <Tower elo={elo} mood={result && !repeated ? (result.solved ? 'up' : 'down') : undefined} />
      <header className="problem-head">
        <p className="problem-elo">
          <strong>{elo}</strong> ELO
          {!!delta && <b className={delta > 0 ? 'up' : 'down'}>{delta > 0 ? `+${delta}` : `−${-delta}`}</b>}
        </p>
        <h1>
          {phase === 'right' ? 'Resuelto' : phase === 'wrong' ? 'Esa no es' : phase === 'shown' ? 'La solución' : mateIn ? `Mate en ${mateIn}` : 'La mejor jugada'}
        </h1>
        {mateIn > 1 && (
          <p className="problem-steps" role="img" aria-label={`${found} de ${mateIn} jugadas`}>
            {Array.from({ length: mateIn }, (_, i) => <i key={i} className={i < found ? 'on' : undefined} />)}
          </p>
        )}
        <p className="problem-text" aria-live="polite">
          {phase === 'play' && <span className="problem-turn"><Piece type="k" color={color} size={34} />{color === 'w' ? 'Juegan blancas' : 'Juegan negras'}</span>}
          {phase === 'play' && (result ? 'Sigue buscando. Este ya no puntúa.' : repeated ? 'Ya los has visto todos: este no puntúa.' : <span>Acertar <strong>+{stakes.win}</strong>, fallar <strong>−{stakes.lose}</strong></span>)}
          {phase === 'wrong' && <span><strong>{figurine(sanOf(position, stray!))}</strong> no resuelve el problema.</span>}
          {done && <span>{theme}. Dificultad {problem.rating}.{clean && streak > 1 && ` ${streak} seguidos.`} {clean && <Points value={PROBLEM_POINTS} />}</span>}
        </p>
      </header>
      <div className="problem-sheet">
        <div className="problem-board" data-no-swipe>
          <Board
            fen={shownFen}
            orientation={color}
            lastMove={lastMove}
            onMove={phase === 'play' && mine && !ended ? onMove : undefined}
            badge={lastMove && (phase === 'right' || phase === 'wrong') ? { square: uciParts(lastMove).to, cls: phase === 'right' ? 'mejor' : 'error' } : undefined}
          />
        </div>
        <section className="problem-actions">
          <div className="row">
            {phase === 'wrong' && <button className="btn primary" onClick={() => { setStray(undefined); setPhase('play') }}>Otra vez</button>}
            {done && <button className="btn primary big" onClick={onNext}>Siguiente</button>}
            {!done && <button className="btn" onClick={giveUp}>Ver solución</button>}
          </div>
          <Progress />
        </section>
      </div>
    </div>
  )
}

function Progress() {
  const { problems, elo } = useProfile(useShallow((p) => ({ problems: p.problems, elo: problemElo(p) })))
  return (
    <Fold title="Tu progreso">
      <EloChart history={problems.history} current={elo} pace="en problemas" />
      <dl className="tally">
        <div><dt>Resueltos a la primera</dt><dd>{problems.solved} de {problems.attempts}</dd></div>
        <div><dt>Mejor racha</dt><dd>{problems.bestStreak}</dd></div>
        <div><dt>Margen de tu ELO</dt><dd>±{Math.round(problems.deviation * 2)}</dd></div>
        <div><dt>ELO máximo</dt><dd>{Math.max(problems.peak, elo)}</dd></div>
      </dl>
    </Fold>
  )
}

export function ProblemsScreen() {
  const [current, setCurrent] = useState(nextProblem)
  const [round, setRound] = useState(0)
  if (!current) return <div className="page narrow"><p>Todavía no hay problemas.</p></div>
  return <Solver key={round} {...current} onNext={() => { setCurrent(nextProblem()); setRound(round + 1) }} />
}
