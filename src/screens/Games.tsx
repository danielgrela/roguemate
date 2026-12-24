import { Chess, validateFen } from 'chess.js'
import { useState } from 'react'
import { Points } from '../components/ui.tsx'
import { openingName } from '../lib/openings.ts'
import { go } from '../lib/router.ts'
import { useProfile, type SavedGame } from '../store/profile.ts'

function parseGame(text: string): SavedGame {
  const base = {
    id: crypto.randomUUID(), date: Date.now(), mode: 'imported' as const, playerColor: 'w' as const, reason: '', points: 0,
  }
  const input = text.trim()
  if (validateFen(input).ok) {
    return { ...base, white: 'Blancas', black: 'Negras', startFen: input, moves: [], result: '*', opening: null }
  }
  const chess = new Chess()
  chess.loadPgn(input)
  const moves = chess.history({ verbose: true })
  if (!moves.length) throw new Error('sin jugadas')
  const h = chess.getHeaders()
  return {
    ...base, white: h.White || 'Blancas', black: h.Black || 'Negras', startFen: moves[0].before,
    moves: moves.map((m) => m.lan), result: h.Result || '*', opening: openingName(moves.map((m) => m.after)),
  }
}

export function GamesScreen() {
  const { games, stats, rating, importGame, deleteGame } = useProfile()
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const submit = () => {
    try {
      const game = parseGame(text)
      importGame(game)
      go('analisis', game.id)
    } catch {
      setError('No reconozco ese texto. Pega un PGN completo o una posición FEN.')
    }
  }
  return (
    <div className="page">
      <h1>Partidas</h1>
      <p>Nivel {rating}. {stats.win} ganadas, {stats.draw} en tablas y {stats.loss} perdidas, con {stats.brilliant} jugadas brillantes.</p>
      <details className="import">
        <summary>Analizar una partida de fuera</summary>
        <label className="field">
          <span>PGN o FEN</span>
          <textarea rows={5} value={text} onChange={(e) => { setText(e.target.value); setError('') }} placeholder="1. e4 e5 2. Nf3 Nc6…" />
        </label>
        {error && <p className="alert" role="alert">{error}</p>}
        <button className="btn primary" disabled={!text.trim()} onClick={submit}>Analizar</button>
      </details>
      {!games.length && <p className="note">Cuando termines una partida la tendrás aquí para analizarla.</p>}
      <ul className="games">
        {games.map((g) => (
          <li key={g.id}>
            <button className="game-row" onClick={() => go('analisis', g.id)}>
              <span className={`result ${g.outcome ?? 'none'}`}>{g.outcome === 'win' ? '+' : g.outcome === 'loss' ? '−' : g.outcome === 'draw' ? '=' : '·'}</span>
              <span className="game-names"><strong>{g.white} – {g.black}</strong><span className="muted">{g.opening ?? 'Sin apertura reconocida'}</span></span>
              <span className="muted">{g.rivalElo ?? ''}</span>
              {g.mode !== 'imported' && <Points value={g.points} />}
              <span className="muted game-date">{new Date(g.date).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}</span>
            </button>
            <button className="btn quiet" aria-label={`Borrar ${g.white} – ${g.black}`} onClick={() => deleteGame(g.id)}>Borrar</button>
          </li>
        ))}
      </ul>
    </div>
  )
}
