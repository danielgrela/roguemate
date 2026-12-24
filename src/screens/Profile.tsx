import { Chess, validateFen } from 'chess.js'
import { useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Icon } from '../components/Icon.tsx'
import { ItemSprite } from '../components/ItemSprite.tsx'
import { Piece, Points } from '../components/ui.tsx'
import { openingName } from '../lib/openings.ts'
import { DEFAULT_TIME_CONTROL, TIME_CONTROLS, timeControlById, type TimeControlId } from '../lib/rogue.ts'
import { dailyDateKey, ROGUE_ITEMS, rogueItemById } from '../lib/roguelike.ts'
import { go } from '../lib/router.ts'
import { buildConfig, useGame } from '../store/game.ts'
import { currentStreak, exportProfile, isPuzzleDue, useProfile, type SavedGame } from '../store/profile.ts'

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
      <label className="check"><input type="checkbox" checked={!!settings.darkMode} onChange={(e) => setSettings({ darkMode: e.target.checked })} />Modo oscuro</label>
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

function EloChart({ history, current, label }: { history: { date: number; elo: number }[]; current: number; label: string }) {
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
    <div className="elo-chart" role="img" aria-label={`Evolución de ELO en ${label}: actual ${current}`}>
      <div className="elo-chart-head">
        <span>Evolución ELO · {label}</span>
        <strong>{current}</strong>
      </div>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        <polyline points={coords} fill="none" stroke="var(--accent)" strokeWidth="3.5" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  )
}

function ActivityStrip({ dates }: { dates: readonly string[] }) {
  const set = new Set(dates)
  const streak = currentStreak(dates)
  const days: { key: string; active: boolean }[] = []
  const now = new Date()
  for (let i = 27; i >= 0; i--) {
    const d = new Date(now)
    d.setDate(now.getDate() - i)
    const key = dailyDateKey(d)
    days.push({ key, active: set.has(key) })
  }
  return (
    <div className="activity-card">
      <div className="elo-chart-head">
        <span>Actividad (28 días)</span>
        <strong>{streak > 0 ? `Racha: ${streak} ${streak === 1 ? 'día' : 'días'}` : 'Sin racha'}</strong>
      </div>
      <div className="activity-grid" role="img" aria-label={`Racha actual de ${streak} días`}>
        {days.map((d) => <i key={d.key} className={d.active ? 'on' : undefined} title={d.key} />)}
      </div>
    </div>
  )
}

export function ProfileScreen() {
  const { name, rename, ratings, peakRatings, eloHistoryByTime, stats, games, puzzles, unlockedRogueItems, activityDates, hallOfFame } = useProfile(
    useShallow((p) => ({
      name: p.name, rename: p.rename, ratings: p.ratings, peakRatings: p.peakRatings, eloHistoryByTime: p.eloHistoryByTime, stats: p.stats,
      games: p.games, puzzles: p.puzzles, unlockedRogueItems: p.unlockedRogueItems, activityDates: p.activityDates, hallOfFame: p.hallOfFame,
    })),
  )
  const [selectedTc, setSelectedTc] = useState<TimeControlId>(DEFAULT_TIME_CONTROL)
  const [all, setAll] = useState(false)
  const activeGame = useGame((s) => s.status === 'playing' || s.status === 'mated')
  const pending = puzzles.filter((p) => isPuzzleDue(p)).length
  const shown = all ? games : games.slice(0, FIRST_GAMES)
  const roguePct = Math.round((unlockedRogueItems.length / ROGUE_ITEMS.length) * 100)
  const tcInfo = timeControlById(selectedTc)
  const currentRating = ratings[selectedTc]
  const currentHistory = eloHistoryByTime[selectedTc] ?? []
  const startRecalibration = () => {
    const config = buildConfig({
      mode: 'calibration',
      timeControl: selectedTc,
      rival: { name: 'Calibración', piece: 'n', elo: currentRating, mods: [] },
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
        <span className="portrait"><Piece type={eloPiece(currentRating)} color="w" size={84} /></span>
        <div>
          <input className="name" aria-label="Tu nombre" placeholder="Tu nombre" value={name} onChange={(e) => rename(e.target.value)} />
          <p><strong>{currentRating} ELO</strong> ({tcInfo.label}) · {stats.win} victorias · {stats.brilliant} brillantes</p>
        </div>
      </header>

      <div className="elo-modes" role="group" aria-label="ELO por ritmo de juego">
        {TIME_CONTROLS.map((tc) => (
          <button key={tc.id} aria-pressed={selectedTc === tc.id} onClick={() => setSelectedTc(tc.id)}>
            <span>{tc.label}</span>
            <strong>{ratings[tc.id]}</strong>
            {peakRatings[tc.id] > ratings[tc.id] && <small>Máx. {peakRatings[tc.id]}</small>}
          </button>
        ))}
      </div>

      <EloChart history={currentHistory} current={currentRating} label={tcInfo.label} />
      <ActivityStrip dates={activityDates} />

      <button
        className="choice with-icon"
        disabled={activeGame}
        title={activeGame ? 'Termina tu partida actual antes de recalibrar.' : `Juega una partida adaptativa para recalibrar tu ELO en ${tcInfo.label}.`}
        onClick={startRecalibration}
      >
        <span className="token"><Icon name="scale" /></span>
        <span>
          Recalibrar ELO ({tcInfo.label})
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

      <button className="choice with-icon" onClick={() => go('repaso')}>
        <span className="token"><Icon name="target" /></span>
        <span>
          Repaso y Racha táctica
          <small>
            {pending > 0
              ? `${pending} ${pending === 1 ? 'ejercicio pendiente hoy' : 'ejercicios pendientes hoy'}`
              : `Racha 3 min (récord: ${stats.bestRush ?? 0})`}
          </small>
        </span>
      </button>

      {(stats.bestUpset || hallOfFame.length > 0) && (
        <section className="hall-of-fame">
          <h2>Salón de la Fama</h2>
          {stats.bestUpset && (
            <p className="upset-card">
              Mayor victoria: <strong>{stats.bestUpset.rivalName}</strong> ({stats.bestUpset.rivalElo} ELO
              {stats.bestUpset.diff > 0 ? `, +${stats.bestUpset.diff} sobre tu ELO` : ''})
            </p>
          )}
          {hallOfFame.length > 0 && (
            <ul className="hof-list">
              {hallOfFame.map((rec, idx) => (
                <li key={`${rec.date}-${idx}`}>
                  <div>
                    <strong>Ronda {rec.round}</strong> · inicio {rec.baseElo} ELO
                  </div>
                  {rec.items.length > 0 && (
                    <span className="hof-items">
                      {rec.items.slice(0, 6).map((id, i) => (
                        <ItemSprite key={`${id}-${i}`} sprite={rogueItemById(id).sprite} size={20} />
                      ))}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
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
                  {g.timeControl && g.mode !== 'roguelike' && g.mode !== 'imported' && ` · ${timeControlById(g.timeControl).label}`}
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
