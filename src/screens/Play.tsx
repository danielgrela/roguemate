import { useState } from 'react'
import { Piece } from '../components/ui.tsx'
import { MAX_ELO, MIN_ELO } from '../lib/bot.ts'
import { eloMultiplier } from '../lib/points.ts'
import type { Rival } from '../lib/rogue.ts'
import { go } from '../lib/router.ts'
import { buildConfig, useGame } from '../store/game.ts'
import { useProfile } from '../store/profile.ts'

const LEVELS: { upTo: number; name: string; piece: Rival['piece']; text: string }[] = [
  { upTo: 499, name: 'Aprendiz', piece: 'p', text: 'Acaba de aprender cómo se mueven las piezas y se las deja a menudo.' },
  { upTo: 899, name: 'Aficionado', piece: 'p', text: 'Ve las capturas evidentes, pero se le escapan amenazas.' },
  { upTo: 1299, name: 'Jugador de café', piece: 'n', text: 'Castiga los despistes y comete los suyos.' },
  { upTo: 1699, name: 'Jugador de club', piece: 'b', text: 'Conoce la táctica básica y no regala piezas.' },
  { upTo: 2199, name: 'Experto', piece: 'r', text: 'Convierte cualquier ventaja que le des.' },
  { upTo: 2699, name: 'Maestro', piece: 'q', text: 'Te hará sufrir en cualquier fase de la partida.' },
  { upTo: MAX_ELO, name: 'Stockfish', piece: 'k', text: 'Nadie gana aquí. Puedes intentarlo.' },
]
const CLOCKS = [[0, 0, 'Sin reloj'], [3, 2, '3 | 2'], [5, 0, '5 min'], [10, 0, '10 min'], [15, 10, '15 | 10']] as const

export function PlayScreen() {
  const rating = useProfile((p) => p.rating)
  const active = useGame((s) => s.status === 'playing' || s.status === 'mated')
  const [elo, setElo] = useState(Math.max(MIN_ELO, Math.round(rating / 50) * 50))
  const [color, setColor] = useState<'w' | 'b' | 'random'>('random')
  const [clock, setClock] = useState(0)
  const [pure, setPure] = useState(false)
  const level = LEVELS.find((l) => elo <= l.upTo)!

  if (active) {
    return (
      <div className="page narrow">
        <h1>Tienes una partida a medias</h1>
        <p>Termínala o abandónala antes de empezar otra.</p>
        <button className="btn primary big" onClick={() => go('partida')}>Continuar la partida</button>
      </div>
    )
  }

  const start = () => {
    const side = color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : color
    const [minutes, increment] = CLOCKS[clock]
    useGame.getState().start(
      buildConfig({ mode: 'free', rival: { name: level.name, piece: level.piece, elo, mods: [] }, color: side, minutes, increment, pure }),
    )
    go('partida')
  }

  return (
    <div className="page narrow">
      <h1>Partida libre</h1>
      <div className="opponent">
        <Piece type={level.piece} size={72} />
        <div>
          <h2>{level.name} <span className="muted">{elo}</span></h2>
          <p>{level.text}</p>
        </div>
      </div>
      <label className="field">
        <span>ELO del rival</span>
        <input type="range" min={MIN_ELO} max={MAX_ELO} step={10} value={elo} onChange={(e) => setElo(Number(e.target.value))} />
        <span className="muted">Multiplica tus puntos por {(eloMultiplier(elo, rating) * (pure ? 1.3 : 1)).toLocaleString('es-ES', { maximumFractionDigits: 2 })}. Tu nivel es {rating}.</span>
      </label>
      <fieldset className="field">
        <legend>Tus piezas</legend>
        <div className="segmented">
          {([['w', 'Blancas'], ['random', 'Al azar'], ['b', 'Negras']] as const).map(([id, label]) => (
            <button key={id} aria-pressed={color === id} onClick={() => setColor(id)}>{label}</button>
          ))}
        </div>
      </fieldset>
      <fieldset className="field">
        <legend>Tiempo</legend>
        <div className="segmented">
          {CLOCKS.map(([, , label], i) => <button key={label} aria-pressed={clock === i} onClick={() => setClock(i)}>{label}</button>)}
        </div>
      </fieldset>
      <label className="check">
        <input type="checkbox" checked={pure} onChange={(e) => setPure(e.target.checked)} />
        <span>Jugar sin ayudas, con un 30 % más de puntos</span>
      </label>
      <button className="btn primary big" onClick={start}>Jugar</button>
    </div>
  )
}
