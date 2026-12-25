import { useEffect, useMemo, useState } from 'react'
import { Board } from '../components/Board.tsx'
import { Icon } from '../components/Icon.tsx'
import { figurine, lineStates, uciParts } from '../lib/chess.ts'
import type { Lesson } from '../lib/road.ts'
import { play } from '../lib/sound.ts'

// Mirar, repetir con flechas y repetir sin ayuda: la lección cuenta cuando sale de memoria y sin fallos.
const STEPS = ['Mira', 'Con ayuda', 'De memoria'] as const
type Phase = 0 | 1 | 2 | 3

export function LessonScreen({ lesson, following, onLearned, onOpen, onClose }: {
  lesson: Lesson
  following?: Lesson
  onLearned: () => void
  onOpen: (lesson: Lesson) => void
  onClose: () => void
}) {
  const line = useMemo(() => lineStates(lesson.moves), [lesson])
  const [phase, setPhase] = useState<Phase>(0)
  const [ply, setPly] = useState(0)
  const [missed, setMissed] = useState(false)
  const [hint, setHint] = useState(false)
  const total = lesson.moves.length
  const ended = ply >= total
  const mine = !ended && (ply % 2 === 0 ? 'w' : 'b') === lesson.color
  const learned = phase === 3

  const begin = (p: Phase) => {
    setPhase(p)
    setPly(0)
    setMissed(false)
    setHint(false)
  }

  useEffect(() => { scrollTo(0, 0) }, [])

  // Avanza solo cuando no le toca al alumno.
  useEffect(() => {
    if (ended || learned || (phase > 0 && mine)) return
    const t = setTimeout(() => {
      setPly(ply + 1)
      play('move')
    }, phase === 0 ? (ply ? 900 : 700) : 450)
    return () => clearTimeout(t)
  }, [phase, ply, ended, mine, learned])

  useEffect(() => {
    if (phase !== 2 || !ended || missed) return
    setPhase(3)
    play('win')
    onLearned()
  }, [phase, ended, missed, onLearned])

  const onMove = (uci: string) => {
    if (uci === line[ply + 1].uci) {
      setHint(false)
      setPly(ply + 1)
      play('move')
    } else {
      play('warn')
      setHint(true)
      if (phase === 2) setMissed(true)
    }
  }

  const showArrow = mine && (phase === 1 || hint)
  const target = showArrow ? uciParts(line[ply + 1].uci!) : undefined

  let title: string = STEPS[Math.min(phase, 2)]
  let text: React.ReactNode = lesson.idea
  if (learned) {
    title = 'Aprendida'
  } else if (phase > 0 && ended) {
    title = phase === 1 ? 'Ahora sin flechas' : 'Casi la tienes'
    text = phase === 1 ? 'Repite la línea de memoria.' : 'Repítela una vez sin fallos para completar la lección.'
  } else if (phase > 0) {
    text = !mine
      ? 'Responde el rival.'
      : showArrow
        ? <>Juega <strong>{figurine(lesson.moves[ply])}</strong>.</>
        : '¿Qué jugada toca?'
  }

  return (
    <div className="lesson">
      <div className="lesson-top">
        <button className="round" aria-label="Volver al camino" onClick={onClose}><Icon name="left" /></button>
        <div className="lesson-steps" role="img" aria-label={learned ? 'Lección completada' : `Paso ${phase + 1} de 3`}>
          {STEPS.map((s, i) => {
            const part = i < phase ? 1 : i > phase ? 0 : ply / total
            return <i key={s}><b style={{ transform: `scaleX(${part})` }} /></i>
          })}
        </div>
      </div>
      <Board
        fen={line[ply].fen}
        orientation={lesson.color}
        lastMove={line[ply].uci}
        onMove={phase > 0 && mine ? onMove : undefined}
        shapes={target ? [{ orig: target.from, dest: target.to, brush: 'blue' }] : []}
      />
      <section className="lesson-side">
        <small>{lesson.name}</small>
        <h1>{title}</h1>
        <p aria-live="polite">{text}</p>
        {learned ? (
          <>
            <button className="btn primary" onClick={() => (following ? onOpen(following) : onClose())}>
              {following ? `Siguiente: ${following.name}` : 'Volver al camino'}
            </button>
            {following && <button className="link" onClick={onClose}>Volver al camino</button>}
          </>
        ) : phase === 0 ? (
          <>
            <button className="btn primary" onClick={() => begin(1)}>Probar yo</button>
            <button className="link" disabled={!ended} onClick={() => begin(0)}>Ver otra vez</button>
          </>
        ) : ended ? (
          <button className="btn primary" onClick={() => begin(2)}>{phase === 1 ? 'Jugar de memoria' : 'Repetir'}</button>
        ) : phase === 2 ? (
          <button className="btn" disabled={!mine || hint} onClick={() => { setHint(true); setMissed(true) }}>Ver la jugada</button>
        ) : null}
      </section>
    </div>
  )
}
