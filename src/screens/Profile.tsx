import { Chess, validateFen } from 'chess.js'
import { useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Icon } from '../components/Icon.tsx'
import { ItemSprite } from '../components/ItemSprite.tsx'
import { ConfirmLink, Fold, Piece, Points } from '../components/ui.tsx'
import { buildCoachReport } from '../lib/coach.ts'
import { openingName } from '../lib/openings.ts'
import { atPace, DEFAULT_TIME_CONTROL, TIME_CONTROLS, timeControlById, type TimeControlId } from '../lib/rogue.ts'
import { dailyDateKey, ROGUE_ITEMS, rogueItemById } from '../lib/roguelike.ts'
import { go } from '../lib/router.ts'
import { buildConfig, useGame } from '../store/game.ts'
import { currentStreak, exportProfile, isPuzzleDue, useProfile, type SavedGame } from '../store/profile.ts'

const FIRST_GAMES = 5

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
    <Fold title="Analizar otra partida">
      <textarea rows={4} aria-label="PGN o FEN" placeholder="Pega aquí un PGN o un FEN" value={text} onChange={(e) => { setText(e.target.value); setError('') }} />
      {error && <p role="alert">{error}</p>}
      <button className="btn" disabled={!text.trim()} onClick={submit}>Analizar</button>
    </Fold>
  )
}

function Settings() {
  const { settings, setSettings, restore, reset } = useProfile(
    useShallow((p) => ({ settings: p.settings, setSettings: p.setSettings, restore: p.restore, reset: p.reset })),
  )
  const [message, setMessage] = useState('')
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
    <Fold title="Ajustes">
      <label className="check"><input type="checkbox" checked={settings.sound} onChange={(e) => setSettings({ sound: e.target.checked })} />Sonido</label>
      <label className="check"><input type="checkbox" checked={settings.haptics !== false} onChange={(e) => setSettings({ haptics: e.target.checked })} />Vibración háptica</label>
      <label className="check"><input type="checkbox" checked={!!settings.confirmMove} onChange={(e) => setSettings({ confirmMove: e.target.checked })} />Confirmar jugada antes de mover</label>
      <label className="check"><input type="checkbox" checked={!!settings.darkMode} onChange={(e) => setSettings({ darkMode: e.target.checked })} />Modo oscuro</label>
      <label className="field">
        <span>Análisis de partidas</span>
        <select value={settings.reviewDepth} onChange={(e) => setSettings({ reviewDepth: Number(e.target.value) as typeof settings.reviewDepth })}>
          <option value={12}>Rápido</option>
          <option value={16}>Normal</option>
          <option value={20}>A fondo</option>
        </select>
      </label>
      <p>Todo se guarda solo en este dispositivo.</p>
      <div className="row">
        <button className="btn" onClick={download}>Guardar copia</button>
        <label className="btn">Restaurar copia
          <input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => void load(e.target.files?.[0])} />
        </label>
      </div>
      {message && <p role="status">{message}</p>}
      <ConfirmLink label="Borrar todo" question="¿Borrar fichas, mejoras y partidas?" onConfirm={() => { useGame.getState().close(); reset() }} />
    </Fold>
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

const days = (n: number) => `${n} ${n === 1 ? 'día seguido' : 'días seguidos'}`
const percent = (wins: number, total: number) => (total ? `${Math.round((wins / total) * 100)} %` : '–')

function EloChart({ history, current, pace }: { history: { date: number; elo: number }[]; current: number; pace: string }) {
  if (history.length < 2) return <p>Aquí verás cómo cambia tu ELO {pace}.</p>
  const values = history.map((p) => p.elo)
  const min = Math.min(...values) - 25
  const span = Math.max(...values) + 25 - min
  const coords = values.map((elo, i) => `${(i / (values.length - 1)) * 100},${100 - ((elo - min) / span) * 100}`).join(' ')
  return (
    <svg className="elo-chart" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={`Evolución de tu ELO ${pace}. Ahora: ${current}`}>
      <polyline points={coords} />
    </svg>
  )
}

function Activity({ dates }: { dates: readonly string[] }) {
  const active = new Set(dates)
  const now = new Date()
  const keys = Array.from({ length: 28 }, (_, i) => {
    const d = new Date(now)
    d.setDate(now.getDate() - 27 + i)
    return dailyDateKey(d)
  })
  return (
    <div>
      <h3>Últimos 28 días</h3>
      <div className="activity" role="img" aria-label={`Has jugado ${keys.filter((k) => active.has(k)).length} de los últimos 28 días`}>
        {keys.map((k) => <i key={k} className={active.has(k) ? 'on' : undefined} title={k} />)}
      </div>
    </div>
  )
}

function CoachInsight() {
  const { games, repertoire } = useProfile(
    useShallow((p) => ({ games: p.games, repertoire: p.repertoire })),
  )
  const report = buildCoachReport(games, repertoire)
  return (
    <Fold title="Informe del entrenador" now={report.weakestPhase?.replace(/^./, (c) => c.toUpperCase())}>
      <p>{report.tip}</p>
      {report.totalGames >= 3 && (
        <dl className="tally">
          <div><dt>Derrotas en apertura (≤12)</dt><dd>{report.lossesByPhase.opening}</dd></div>
          <div><dt>Derrotas en mediojuego</dt><dd>{report.lossesByPhase.middlegame}</dd></div>
          <div><dt>Derrotas en final (29+)</dt><dd>{report.lossesByPhase.endgame}</dd></div>
          {report.timeLosses > 0 && <div><dt>Derrotas por tiempo</dt><dd>{report.timeLosses}</dd></div>}
          {report.bestOpening && (
            <div>
              <dt>Mejor apertura<small>{report.bestOpening.name}</small></dt>
              <dd>{report.bestOpening.rate} %</dd>
            </div>
          )}
          {report.worstOpening && (
            <div>
              <dt>Apertura a reforzar<small>{report.worstOpening.name}</small></dt>
              <dd>{report.worstOpening.rate} %</dd>
            </div>
          )}
        </dl>
      )}
      {report.repertoireStats.length > 0 && (
        <div>
          <h3>Mi repertorio</h3>
          <dl className="tally">
            {report.repertoireStats.map((o) => (
              <div key={o.name}>
                <dt>{o.name}<small>{o.games} {o.games === 1 ? 'partida' : 'partidas'}</small></dt>
                <dd>{o.rate} %</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      {report.action && (
        <button className="btn primary" onClick={() => go(report.action!.route, report.action!.param)}>
          {report.action.label}
        </button>
      )}
    </Fold>
  )
}

function Progress() {
  const { ratings, peakRatings, eloHistoryByTime, activityDates } = useProfile(
    useShallow((p) => ({ ratings: p.ratings, peakRatings: p.peakRatings, eloHistoryByTime: p.eloHistoryByTime, activityDates: p.activityDates })),
  )
  const [selected, setSelected] = useState<TimeControlId>(DEFAULT_TIME_CONTROL)
  const busy = useGame((s) => s.status === 'playing' || s.status === 'mated')
  const pace = atPace(selected)
  const recalibrate = () => {
    useGame.getState().start(buildConfig({
      mode: 'calibration',
      timeControl: selected,
      rival: { name: 'Calibración', piece: 'n', elo: ratings[selected], mods: [] },
      color: Math.random() < 0.5 ? 'w' : 'b',
    }))
    go('partida')
  }
  return (
    <Fold title="Progreso">
      <div className="tiles" role="group" aria-label="Ritmo">
        {TIME_CONTROLS.map((tc) => (
          <button key={tc.id} aria-pressed={selected === tc.id} onClick={() => setSelected(tc.id)}>
            {tc.label}<strong>{ratings[tc.id]}</strong>
          </button>
        ))}
      </div>
      <EloChart history={eloHistoryByTime[selected] ?? []} current={ratings[selected]} pace={pace} />
      <p>Tu máximo {pace}: {Math.max(peakRatings[selected], ratings[selected])} ELO.</p>
      <Activity dates={activityDates} />
      <button className="btn" disabled={busy} onClick={recalibrate}>Volver a medir mi nivel</button>
      <p>{busy ? 'Termina antes la partida que tienes a medias.' : `Una partida sin reloj ni ayudas que ajusta tu ELO ${pace}.`}</p>
    </Fold>
  )
}

function Achievements() {
  const { stats, games, unlockedRogueItems, hallOfFame } = useProfile(
    useShallow((p) => ({ stats: p.stats, games: p.games, unlockedRogueItems: p.unlockedRogueItems, hallOfFame: p.hallOfFame })),
  )
  const played = games.filter((g) => g.mode !== 'imported' && g.outcome)
  const winRate = (list: SavedGame[]) => percent(list.filter((g) => g.outcome === 'win').length, list.length)
  const byOpening = new Map<string, SavedGame[]>()
  for (const g of played) {
    if (g.opening) byOpening.set(g.opening, [...(byOpening.get(g.opening) ?? []), g])
  }
  const topOpenings = [...byOpening].sort((a, b) => b[1].length - a[1].length).slice(0, 3)
  const { bestUpset } = stats
  return (
    <Fold title="Logros">
      <dl className="tally">
        <div><dt>Victorias</dt><dd>{stats.win}</dd></div>
        <div><dt>Jugadas brillantes</dt><dd>{stats.brilliant}</dd></div>
        <div><dt>Victorias con blancas</dt><dd>{winRate(played.filter((g) => g.playerColor === 'w'))}</dd></div>
        <div><dt>Victorias con negras</dt><dd>{winRate(played.filter((g) => g.playerColor === 'b'))}</dd></div>
        <div><dt>Objetos conseguidos</dt><dd>{percent(unlockedRogueItems.length, ROGUE_ITEMS.length)}</dd></div>
        <div><dt>Mejor ronda en Roguelike</dt><dd>{stats.bestRogueRound}</dd></div>
      </dl>
      {topOpenings.length > 0 && (
        <div>
          <h3>Tus aperturas</h3>
          <dl className="tally">
            {topOpenings.map(([name, list]) => (
              <div key={name}><dt>{name}<small>{list.length} {list.length === 1 ? 'partida' : 'partidas'}</small></dt><dd>{winRate(list)}</dd></div>
            ))}
          </dl>
        </div>
      )}
      {(bestUpset || hallOfFame.length > 0) && (
        <div>
          <h3>Salón de la Fama</h3>
          <dl className="tally">
            {bestUpset && (
              <div>
                <dt>Mayor victoria<small>{bestUpset.rivalName}{bestUpset.diff > 0 && `, ${bestUpset.diff} ELO más que tú`}</small></dt>
                <dd>{bestUpset.rivalElo}</dd>
              </div>
            )}
            {hallOfFame.map((rec, i) => (
              <div key={`${rec.date}-${i}`}>
                <dt>Ronda {rec.round}<small>Desde {rec.baseElo} ELO</small></dt>
                <dd>{rec.items.slice(0, 6).map((id, k) => <ItemSprite key={k} sprite={rogueItemById(id).sprite} size={24} />)}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </Fold>
  )
}

const MODE_NAME: Partial<Record<SavedGame['mode'], string>> = { calibration: 'Calibración', roguelike: 'Roguelike', imported: 'Importada' }

function GameRow({ game: g }: { game: SavedGame }) {
  const detail = [
    g.mode !== 'imported' && g.mode !== 'calibration' && g.outcome && RESULT[g.outcome],
    MODE_NAME[g.mode] ?? (g.timeControl && timeControlById(g.timeControl).label),
    g.opening,
  ].filter(Boolean).join(', ')
  return (
    <li>
      <button onClick={() => go('analisis', g.id)}>
        <i className={g.outcome ?? 'none'} />
        <span>{g.mode === 'imported' ? `${g.white} y ${g.black}` : g.playerColor === 'w' ? g.black : g.white}<small>{detail}</small></span>
        {g.points > 0 && <Points value={g.points} />}
      </button>
    </li>
  )
}

export function ProfileScreen() {
  const { name, rename, rating, games, puzzles, bestRush, activityDates } = useProfile(
    useShallow((p) => ({
      name: p.name, rename: p.rename, rating: p.ratings[DEFAULT_TIME_CONTROL], games: p.games, puzzles: p.puzzles,
      bestRush: p.stats.bestRush ?? 0, activityDates: p.activityDates,
    })),
  )
  const [all, setAll] = useState(false)
  const pending = puzzles.filter((p) => isPuzzleDue(p)).length
  const streak = currentStreak(activityDates)

  return (
    <div className="page narrow">
      <header className="me-card">
        <span className="portrait"><Piece type={eloPiece(rating)} color="w" size={76} /></span>
        <div>
          <input className="name" aria-label="Tu nombre" placeholder="Tu nombre" value={name} onChange={(e) => rename(e.target.value)} />
          <p><strong>{rating} ELO</strong>{streak > 0 && `, ${days(streak)} jugando`}</p>
        </div>
      </header>

      <div className="train">
        <button className="choice with-icon" onClick={() => go('repaso')}>
          <span className={pending ? 'token hot' : 'token'}><Icon name="target" /></span>
          <span>Repasar errores<small>{pending ? `${pending} para hoy` : 'Nada para hoy'}</small></span>
        </button>
        <button className="choice with-icon" onClick={() => go('repaso', 'racha')}>
          <span className="token"><Icon name="bolt" /></span>
          <span>Racha de 3 min<small>Tu récord: {bestRush}</small></span>
        </button>
      </div>

      <section>
        <h2>Partidas</h2>
        {!games.length && <p>Aquí aparecerán cuando juegues la primera.</p>}
        <ul className="history">
          {(all ? games : games.slice(0, FIRST_GAMES)).map((g) => <GameRow key={g.id} game={g} />)}
        </ul>
        {games.length > FIRST_GAMES && !all && <button className="link" onClick={() => setAll(true)}>Ver las {games.length}</button>}
      </section>

      <div className="folds">
        <CoachInsight />
        <Progress />
        <Achievements />
        <Import />
        <Settings />
      </div>
    </div>
  )
}
