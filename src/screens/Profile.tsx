import { Chess, validateFen } from 'chess.js'
import { useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Icon } from '../components/Icon.tsx'
import { Piece, Points } from '../components/ui.tsx'
import { openingName } from '../lib/openings.ts'
import { ROGUE_ITEMS } from '../lib/roguelike.ts'
import { go } from '../lib/router.ts'
import { buildConfig, useGame } from '../store/game.ts'
import { exportProfile, useProfile, type SavedGame } from '../store/profile.ts'

const FIRST_GAMES = 6

function parseGame(text: string): SavedGame {
  const base = { id: crypto.randomUUID(), date: Date.now(), mode: 'imported' as const, playerColor: 'w' as const, reason: '', points: 0 }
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

function Import() {
  const importGame = useProfile((p) => p.importGame)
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
    <details className="fold">
      <summary>Analizar otra partida</summary>
      <textarea rows={4} aria-label="PGN o FEN" placeholder="Pega aquí un PGN o un FEN" value={text} onChange={(e) => { setText(e.target.value); setError('') }} />
      {error && <p role="alert">{error}</p>}
      <button className="btn" disabled={!text.trim()} onClick={submit}>Analizar</button>
    </details>
  )
}

function Settings() {
  const { settings, setSettings, restore, reset } = useProfile(
    useShallow((p) => ({ settings: p.settings, setSettings: p.setSettings, restore: p.restore, reset: p.reset })),
  )
  const [message, setMessage] = useState('')
  const [confirm, setConfirm] = useState(false)
  const download = () => {
    const url = URL.createObjectURL(new Blob([exportProfile()], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `chessrun-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
  }
  const load = async (file?: File) => {
    if (!file) return
    try {
      restore(JSON.parse(await file.text()))
      setMessage('Progreso restaurado.')
    } catch {
      setMessage('Ese archivo no es una copia de ChessRun.')
    }
  }
  return (
    <details className="fold">
      <summary>Ajustes</summary>
      <label className="check"><input type="checkbox" checked={settings.sound} onChange={(e) => setSettings({ sound: e.target.checked })} />Sonido</label>
      <div className="segmented" role="group" aria-label="Profundidad del análisis">
        {([[12, 'Análisis rápido'], [16, 'Normal'], [20, 'A fondo']] as const).map(([d, label]) => (
          <button key={d} aria-pressed={settings.reviewDepth === d} onClick={() => setSettings({ reviewDepth: d })}>{label}</button>
        ))}
      </div>
      <p>Todo se guarda solo en este dispositivo.</p>
      <div className="row">
        <button className="btn" onClick={download}>Guardar copia</button>
        <label className="btn">Restaurar copia
          <input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => void load(e.target.files?.[0])} />
        </label>
      </div>
      <p role="status">{message}</p>
      {confirm ? (
        <p className="confirm">¿Borrar fichas, mejoras y partidas?
          <button className="link" onClick={() => { useGame.getState().close(); reset() }}>Sí, borrar</button>
          <button className="link" onClick={() => setConfirm(false)}>No</button>
        </p>
      ) : <button className="link" onClick={() => setConfirm(true)}>Borrar todo</button>}
    </details>
  )
}

const RESULT = { win: 'Victoria', loss: 'Derrota', draw: 'Tablas' }

function eloPiece(elo: number): 'p' | 'n' | 'b' | 'r' | 'q' | 'k' {
  if (elo < 700) return 'p'
  if (elo < 1100) return 'n'
  if (elo < 1500) return 'b'
  if (elo < 1900) return 'r'
  if (elo < 2300) return 'q'
  return 'k'
}

function EloChart({ history, current }: { history: { date: number; elo: number }[]; current: number }) {
  const pts = history.length >= 2 ? history : [{ date: 0, elo: current }, { date: 1, elo: current }]
  const values = pts.map((p) => p.elo)
  const min = Math.min(...values) - 25
  const max = Math.max(...values) + 25
  const span = Math.max(1, max - min)
  const coords = pts.map((p, i) => {
    const x = (i / Math.max(1, pts.length - 1)) * 100
    const y = 100 - ((p.elo - min) / span) * 100
    return `${x.toFixed(1)},${y.toFixed(1)}`
  }).join(' ')
  return (
    <div className="elo-chart" role="img" aria-label={`Evolución de ELO: actual ${current}`}>
      <div className="elo-chart-head">
        <span>Evolución ELO</span>
        <strong>{current}</strong>
      </div>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        <polyline points={coords} fill="none" stroke="var(--accent)" strokeWidth="3.5" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  )
}

export function ProfileScreen() {
  const { name, rename, rating, eloHistory, stats, games, puzzles, unlockedRogueItems } = useProfile(
    useShallow((p) => ({
      name: p.name, rename: p.rename, rating: p.rating, eloHistory: p.eloHistory, stats: p.stats,
      games: p.games, puzzles: p.puzzles, unlockedRogueItems: p.unlockedRogueItems,
    })),
  )
  const [all, setAll] = useState(false)
  const activeGame = useGame((s) => s.status === 'playing' || s.status === 'mated')
  const pending = puzzles.filter((p) => !p.solved).length
  const shown = all ? games : games.slice(0, FIRST_GAMES)
  const roguePct = Math.round((unlockedRogueItems.length / ROGUE_ITEMS.length) * 100)
  const startRecalibration = () => {
    const config = buildConfig({
      mode: 'calibration',
      rival: { name: 'Calibración', piece: 'n', elo: rating, mods: [] },
      color: Math.random() < 0.5 ? 'w' : 'b',
    })
    useGame.getState().start(config)
    go('partida')
  }

  const playedGames = games.filter((g) => g.mode !== 'imported' && g.outcome)
  const wGames = playedGames.filter((g) => g.playerColor === 'w')
  const bGames = playedGames.filter((g) => g.playerColor === 'b')
  const wPct = wGames.length ? Math.round((wGames.filter((g) => g.outcome === 'win').length / wGames.length) * 100) : null
  const bPct = bGames.length ? Math.round((bGames.filter((g) => g.outcome === 'win').length / bGames.length) * 100) : null

  const openingMap = new Map<string, { total: number; wins: number }>()
  for (const g of playedGames) {
    if (!g.opening) continue
    const cur = openingMap.get(g.opening) ?? { total: 0, wins: 0 }
    cur.total++
    if (g.outcome === 'win') cur.wins++
    openingMap.set(g.opening, cur)
  }
  const topOpenings = Array.from(openingMap.entries())
    .sort((a, b) => b[1].total - a[1].total)
    .slice(0, 3)

  return (
    <div className="page narrow">
      <header className="me-card">
        <span className="portrait"><Piece type={eloPiece(rating)} color="w" size={84} /></span>
        <div>
          <input className="name" aria-label="Tu nombre" placeholder="Tu nombre" value={name} onChange={(e) => rename(e.target.value)} />
          <p><strong>{rating} ELO</strong> · {stats.win} victorias · {stats.brilliant} brillantes</p>
        </div>
      </header>

      <EloChart history={eloHistory} current={rating} />

      <button
        className="choice with-icon"
        disabled={activeGame}
        title={activeGame ? 'Termina tu partida actual antes de recalibrar.' : 'Juega una partida adaptativa para recalibrar tu ELO.'}
        onClick={startRecalibration}
      >
        <span className="token"><Icon name="scale" /></span>
        <span>
          Recalibrar ELO
          <small>{activeGame ? 'Tienes una partida en curso' : 'Partida adaptativa sin reloj ni ayudas'}</small>
        </span>
      </button>

      <dl className="rogue-stats" aria-label="Estadísticas">
        <div><dt>Ronda máx.</dt><dd>{stats.bestRogueRound}</dd></div>
        <div><dt>Colección</dt><dd>{roguePct}%</dd></div>
        <div><dt>Blancas / Negras</dt><dd>{wPct !== null ? `${wPct}%` : '–'} / {bPct !== null ? `${bPct}%` : '–'}</dd></div>
      </dl>

      {topOpenings.length > 0 && (
        <ul className="top-openings">
          {topOpenings.map(([op, st]) => (
            <li key={op}>
              <span>{op}</span>
              <strong>{Math.round((st.wins / st.total) * 100)}% ({st.total})</strong>
            </li>
          ))}
        </ul>
      )}

      {pending > 0 && (
        <button className="choice with-icon" onClick={() => go('repaso')}>
          <span className="token"><Icon name="target" /></span>
          <span>Repasar tus errores<small>{pending === 1 ? 'Una posición pendiente' : `${pending} posiciones pendientes`}</small></span>
        </button>
      )}

      <h2>Partidas</h2>
      {!games.length && <p>Aquí aparecerán cuando juegues la primera.</p>}
      <ul className="history">
        {shown.map((g) => (
          <li key={g.id}>
            <button onClick={() => go('analisis', g.id)}>
              <i className={g.outcome ?? 'none'} />
              <span>{g.mode === 'imported' ? `${g.white} y ${g.black}` : g.playerColor === 'w' ? g.black : g.white}
                <small>
                  {g.mode === 'calibration' ? 'Calibración' : g.outcome ? RESULT[g.outcome] : 'Importada'}
                  {g.mode === 'roguelike' && ' · Roguelike'}
                  {g.opening && `. ${g.opening}`}
                </small>
              </span>
              {g.points > 0 && <Points value={g.points} />}
            </button>
          </li>
        ))}
      </ul>
      {games.length > FIRST_GAMES && !all && <button className="link" onClick={() => setAll(true)}>Ver las {games.length}</button>}
      <Import />
      <Settings />
    </div>
  )
}
