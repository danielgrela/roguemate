import type { DrawShape } from '@lichess-org/chessground/draw'
import { Chess } from 'chess.js'
import { useMemo, useState } from 'react'
import { Board } from '../components/Board.tsx'
import { Icon } from '../components/Icon.tsx'
import { uciParts } from '../lib/chess.ts'
import { go } from '../lib/router.ts'
import { decodeChallenge } from '../lib/shareLink.ts'
import { play } from '../lib/sound.ts'
import { buildConfig, useGame } from '../store/game.ts'
import { useProfile } from '../store/profile.ts'

export function ChallengeScreen({ payload }: { payload?: string }) {
  const challenge = useMemo(() => (payload ? decodeChallenge(payload) : null), [payload])
  const rating = useProfile((p) => p.rating)
  const [solved, setSolved] = useState(false)
  const [wrong, setWrong] = useState(false)
  const [showHint, setShowHint] = useState(false)
  const [afterFen, setAfterFen] = useState<string | null>(null)

  if (!challenge) {
    return (
      <div className="empty">
        <p>Este enlace de reto no es válido.</p>
        <button className="btn primary" onClick={() => go('jugar')}>Volver</button>
      </div>
    )
  }

  const turn = (challenge.fen.split(' ')[1] === 'b' ? 'b' : 'w') as 'w' | 'b'
  const isPuzzle = !!challenge.best

  const handleMove = (uci: string) => {
    if (!isPuzzle || solved) return
    if (uci === challenge.best) {
      const chess = new Chess(challenge.fen)
      chess.move(uciParts(uci))
      setAfterFen(chess.fen())
      setSolved(true)
      setWrong(false)
      play('win')
    } else {
      setWrong(true)
      play('warn')
    }
  }

  const playFromHere = () => {
    const startFen = afterFen ?? challenge.fen
    const nextTurn = (startFen.split(' ')[1] === 'b' ? 'b' : 'w') as 'w' | 'b'
    useGame.getState().start(buildConfig({
      mode: 'free',
      rival: { name: challenge.title || 'Reto compartido', piece: 'q', elo: challenge.elo ?? rating, mods: [] },
      color: solved ? turn : nextTurn,
      customFen: startFen,
      pure: true,
    }))
    go('partida')
  }

  const shapes: DrawShape[] = showHint && challenge.best && !solved
    ? [{ orig: uciParts(challenge.best).from, dest: uciParts(challenge.best).to, brush: 'blue' }]
    : []

  return (
    <div className="lesson">
      <header className="lesson-top">
        <button className="round" aria-label="Volver" onClick={() => go('jugar')}><Icon name="left" /></button>
        <p className="rival-name"><span><strong>{challenge.title || (isPuzzle ? 'Reto táctico' : 'Posición compartida')}</strong></span></p>
      </header>
      <Board
        fen={afterFen ?? challenge.fen}
        orientation={turn}
        lastMove={solved ? challenge.best : undefined}
        onMove={isPuzzle && !solved ? handleMove : undefined}
        shapes={shapes}
      />
      <aside className="lesson-side">
        <h1>{solved ? '¡Encontrada!' : isPuzzle ? `Juegan ${turn === 'w' ? 'blancas' : 'negras'}` : 'Posición compartida'}</h1>
        <p aria-live="polite">
          {solved
            ? 'Has encontrado la mejor jugada del reto.'
            : wrong
              ? 'No es la mejor jugada. Prueba otra vez o pide una pista.'
              : isPuzzle
                ? 'Encuentra la mejor jugada en esta posición.'
                : 'Puedes jugar esta posición contra el motor desde aquí.'}
        </p>
        <div className="row">
          {isPuzzle && !solved && (
            <button className="btn" disabled={showHint} onClick={() => setShowHint(true)}>Pista</button>
          )}
          <button className="btn primary" onClick={playFromHere}>
            {solved ? 'Seguir jugando' : 'Jugar contra el motor'}
          </button>
        </div>
      </aside>
    </div>
  )
}
