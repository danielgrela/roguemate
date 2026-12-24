import type { DrawShape } from '@lichess-org/chessground/draw'
import type { Key } from '@lichess-org/chessground/types'
import { Chess } from 'chess.js'
import { useMemo, useState } from 'react'
import { Board } from '../components/Board.tsx'
import { MoveList } from '../components/MoveList.tsx'
import { Dialog, EvalBar, Piece, Points } from '../components/ui.tsx'
import { formatScore, materialDiff, uciParts } from '../lib/chess.ts'
import { CLASS_INFO, type MoveClass } from '../lib/classify.ts'
import { openingName } from '../lib/openings.ts'
import { MODS, UPGRADES, type ChargeId } from '../lib/rogue.ts'
import { go } from '../lib/router.ts'
import { hangingPieces } from '../lib/see.ts'
import { currentFen, useGame } from '../store/game.ts'
import { useProfile } from '../store/profile.ts'

// Durante la partida solo se celebran los aciertos: saber que has fallado es algo que se desbloquea.
const PRAISED: MoveClass[] = ['brillante', 'genial', 'mejor', 'excelente', 'libro']
const POWERS: ChargeId[] = ['rewind', 'warn', 'hint', 'intent']

function clockText(ms: number) {
  const s = Math.ceil(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function PlayerStrip({ side }: { side: 'player' | 'rival' }) {
  const s = useGame()
  const rating = useProfile((p) => p.rating)
  const config = s.config!
  const color = side === 'player' ? config.color : config.color === 'w' ? 'b' : 'w'
  const fen = currentFen(s)
  const { taken, diff } = materialDiff(fen)
  const lead = color === 'w' ? diff : -diff
  const showClock = s.clocks && (side === 'player' || config.clock!.rival > 0)
  return (
    <div className="strip">
      <span className="avatar"><Piece type={side === 'player' ? 'p' : config.rival.piece} color={color} size={34} /></span>
      <div className="strip-name">
        <strong>{side === 'player' ? 'Tú' : config.rival.name}</strong>
        <span className="muted">{side === 'player' ? rating : config.rival.elo}</span>
        <div className="taken" aria-hidden="true">
          {taken[color].map((p, i) => <Piece key={i} type={p as 'p'} color={color === 'w' ? 'b' : 'w'} size={16} />)}
          {lead > 0 && <span>+{lead}</span>}
        </div>
      </div>
      {side === 'rival' && s.thinking && <span className="thinking">Pensando…</span>}
      {showClock && (
        <span className={`clock${s.clocks![color] < 30_000 ? ' low' : ''}${fen.split(' ')[1] === color && s.status === 'playing' ? ' running' : ''}`}>
          {clockText(s.clocks![color])}
        </span>
      )}
    </div>
  )
}

function Powers() {
  const s = useGame()
  const silenced = s.config!.pureBonus || s.config!.rival.mods.includes('silence')
  const busy = s.thinking || !!s.tentative
  if (silenced) return <p className="note">Partida sin ayudas: aquí solo cuentas tú.</p>
  return (
    <div className="powers">
      {POWERS.map((id) => {
        const up = UPGRADES.find((u) => u.id === id)!
        const left = s.charges[id]
        const pendingHint = id === 'hint' && s.hint && !s.hint.full
        const over = s.status !== 'playing' && !(id === 'rewind' && s.status === 'mated')
        const passive = id === 'warn'
        const disabled = passive ? left < 1 : over || busy || (left < 1 && !pendingHint) || (id === 'rewind' && !s.moves.length)
        return (
          <button key={id} className="power" disabled={disabled} title={up.text}
            aria-pressed={passive ? s.warnOn && left > 0 : undefined}
            onClick={() => (id === 'warn' ? s.toggleWarn() : void s.use(id))}>
            <span className="power-icon" aria-hidden="true">{up.icon}</span>
            <span className="power-name">{pendingHint ? 'Ver casilla' : up.name}</span>
            <span className="power-count">{passive && left > 0 && !s.warnOn ? 'off' : left}</span>
          </button>
        )
      })}
    </div>
  )
}

function Result() {
  const s = useGame()
  const run = useProfile((p) => p.run)
  const rating = useProfile((p) => p.rating)
  const config = s.config!
  const title = s.outcome === 'win' ? 'Has ganado' : s.outcome === 'draw' ? 'Tablas' : 'Has perdido'
  const counts = new Map<MoveClass, number>()
  for (const m of s.moves) {
    if (m.cls && m.points > 0) counts.set(m.cls, (counts.get(m.cls) ?? 0) + 1)
  }
  const leave = (action: () => void) => () => {
    action()
    s.close()
  }
  return (
    <Dialog title={title}>
      <p className="muted">Por {s.reason}, contra {config.rival.name} ({config.rival.elo}).</p>
      {!s.reward ? (
        <p className="note">Contando tus puntos…</p>
      ) : (
        <>
          <dl className="tally">
            <div><dt>Resultado</dt><dd>{s.reward.result}</dd></div>
            <div>
              <dt>Jugadas
                <small>{[...counts].map(([c, n]) => `${n} ${CLASS_INFO[c].label.toLowerCase()}`).join(', ')}</small>
              </dt>
              <dd>{s.reward.moves}</dd>
            </div>
            {s.reward.factors.map((f) => (
              <div key={f.label}><dt>{f.label}</dt><dd>×{f.value.toLocaleString('es-ES', { maximumFractionDigits: 2 })}</dd></div>
            ))}
          </dl>
          <div className="tally-total"><Points value={s.reward.total} big /></div>
          <p className="muted">
            Tu nivel: {rating}
            {s.ratingChange !== 0 && ` (${s.ratingChange > 0 ? '+' : '−'}${Math.abs(s.ratingChange)})`}
          </p>
          {config.mode === 'run' && run && <p>{run.stage === 'lost' ? 'Era tu última vida: la escalada termina aquí.' : run.stage === 'won' ? 'Tu peón ha coronado.' : run.lives === 1 ? 'Te queda una vida.' : `Te quedan ${run.lives} vidas.`}</p>}
          <div className="actions">
            <button className="btn primary" onClick={leave(() => go(config.mode === 'run' ? 'escalada' : 'jugar'))}>
              {config.mode === 'run' ? 'Volver a la escalada' : 'Otra partida'}
            </button>
            <button className="btn" onClick={leave(() => go('analisis', config.id))}>Analizar</button>
          </div>
        </>
      )}
    </Dialog>
  )
}

export function GameScreen() {
  const s = useGame()
  const { upgrades, run } = useProfile()
  const [confirmResign, setConfirmResign] = useState(false)
  const { config } = s
  const fen = currentFen(s)
  const xray = upgrades.xray > 0 && config && !config.pureBonus && !config.rival.mods.includes('silence')

  const shownFen = useMemo(() => {
    if (!s.tentative) return fen
    const chess = new Chess(fen)
    chess.move(uciParts(s.tentative))
    return chess.fen()
  }, [fen, s.tentative])

  const hanging = useMemo(
    () => (xray ? [...hangingPieces(shownFen, 'w').map((h) => ({ ...h, color: 'w' })), ...hangingPieces(shownFen, 'b').map((h) => ({ ...h, color: 'b' }))] : []),
    [shownFen, xray],
  )

  if (!config) {
    return (
      <div className="empty">
        <p>No hay ninguna partida en marcha.</p>
        <button className="btn primary" onClick={() => go('escalada')}>Ir a la escalada</button>
      </div>
    )
  }

  const myTurn = fen.split(' ')[1] === config.color
  const canMove = s.status === 'playing' && myTurn && !s.thinking && !s.tentative
  const shapes: DrawShape[] = hanging.map((h) => ({ orig: h.square as Key, brush: h.color === config.color ? 'red' : 'green' }))
  if (s.hint) {
    const { from, to } = uciParts(s.hint.uci)
    shapes.push({ orig: from, dest: s.hint.full ? to : undefined, brush: 'blue' })
  }
  if (s.intent) {
    const { from, to } = uciParts(s.intent)
    shapes.push({ orig: from, dest: to, brush: 'yellow' })
  }

  const mineIndex = s.moves.findLastIndex((m) => m.before.split(' ')[1] === config.color)
  const mine = s.moves[mineIndex]
  const praised = !s.tentative && mine?.cls && PRAISED.includes(mine.cls) ? mine : null
  const silenced = config.pureBonus || config.rival.mods.includes('silence')
  const showEval = !silenced && (upgrades.evalbar > 0 || (config.mode === 'run' && run?.relics.includes('crystal')))
  const earned = s.moves.reduce((t, m) => t + m.points, 0)
  const opening = openingName(s.moves.map((m) => m.after))

  return (
    <div className="table">
      <div className="table-board">
        <PlayerStrip side="rival" />
        <div className="board-row">
          {showEval && <EvalBar white={s.whiteWin} label={formatScore(s.whiteScore)} flipped={config.color === 'b'} />}
          <Board
            fen={shownFen}
            orientation={config.color}
            lastMove={s.tentative ?? s.moves.at(-1)?.uci}
            onMove={canMove ? (uci) => void s.playerMove(uci) : undefined}
            shapes={shapes}
            badge={praised ? { square: uciParts(praised.uci).to, cls: praised.cls! } : undefined}
          />
        </div>
        <PlayerStrip side="player" />
      </div>

      <aside className="panel game-panel">
        {s.error && <p className="alert" role="alert">{s.error}</p>}
        {s.warning && (
          <div className="alert" role="alert">
            <strong>{s.warning.loss >= 20 ? 'Eso es un error grave.' : 'Eso es un error.'}</strong>
            <p>Te cuesta un {Math.round(s.warning.loss)} % de opciones de ganar.</p>
            <div className="actions">
              <button className="btn primary" autoFocus onClick={() => s.confirmWarning(false)}>Cambiar jugada</button>
              <button className="btn" onClick={() => s.confirmWarning(true)}>Jugarla igual</button>
            </div>
          </div>
        )}
        {s.status === 'mated' && (
          <div className="alert" role="alert">
            <strong>Te han dado mate.</strong>
            <p>Aún puedes rebobinar y buscar otra defensa.</p>
            <div className="actions">
              <button className="btn primary" onClick={() => void s.use('rewind')}>Rebobinar</button>
              <button className="btn" onClick={s.acceptMate}>Aceptar la derrota</button>
            </div>
          </div>
        )}
        <Powers />
        <div className="game-info">
          <div className="praise" key={praised ? `${mineIndex}-${praised.cls}` : 'none'}>
            {praised
              ? <span style={{ color: CLASS_INFO[praised.cls!].color }}>{CLASS_INFO[praised.cls!].label}{praised.points > 0 && ` +${praised.points}`}</span>
              : <span className="muted">{canMove ? 'Te toca' : ''}</span>}
          </div>
          <span className="muted">En juego</span> <Points value={earned} />
        </div>
        {config.rival.mods.length > 0 && (
          <ul className="mods">{config.rival.mods.map((m) => <li key={m}><strong>{MODS[m].name}.</strong> {MODS[m].text}</li>)}</ul>
        )}
        <p className="opening">{opening ?? ''}</p>
        <MoveList sans={s.moves.map((m) => m.san)} current={s.moves.length - 1} />
        {s.status === 'playing' && (
          confirmResign ? (
            <div className="actions">
              <button className="btn danger" onClick={() => { setConfirmResign(false); s.resign() }}>Sí, abandonar</button>
              <button className="btn" onClick={() => setConfirmResign(false)}>Seguir jugando</button>
            </div>
          ) : (
            <button className="btn quiet" onClick={() => setConfirmResign(true)}>Abandonar</button>
          )
        )}
      </aside>
      {s.status === 'over' && <Result />}
    </div>
  )
}
