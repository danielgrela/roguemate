import { Chess, validateFen } from 'chess.js'
import { useEffect, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { EloChart } from '../components/EloChart.tsx'
import { Icon } from '../components/Icon.tsx'
import { ItemSprite } from '../components/ItemSprite.tsx'
import { openShortcutsHelp } from '../components/ShortcutsSheet.tsx'
import { ConfirmLink, Fold, Piece, Points } from '../components/ui.tsx'
import { buildCoachReport } from '../lib/coach.ts'
import { timeControlLabel, type Lang } from '../lib/i18n.ts'
import { openingName } from '../lib/openings.ts'
import { atPace, DEFAULT_TIME_CONTROL, TIME_CONTROLS, timeControlById, type TimeControlId } from '../lib/rogue.ts'
import { dailyDateKey, ROGUE_ITEMS, rogueItemById } from '../lib/roguelike.ts'
import { go } from '../lib/router.ts'
import { useI18n } from '../lib/useI18n.ts'
import { buildConfig, useGame } from '../store/game.ts'
import {
  currentStreak, exportProfile, getProfileEmergencySnapshot, getProfileEmergencySnapshotAsync, isPuzzleDue,
  recoverProfileEmergencySnapshot, useProfile, type ProfileEmergencySnapshot, type SavedGame,
} from '../store/profile.ts'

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
  const { t } = useI18n()
  const importGame = useProfile((p) => p.importGame)
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const submit = () => {
    try {
      const game = parseGame(text)
      importGame(game)
      go('analisis', game.id)
    } catch {
      setError(t('profile.importError'))
    }
  }
  return (
    <Fold title={t('profile.import')}>
      <textarea rows={4} aria-label="PGN / FEN" placeholder={t('profile.importPlaceholder')} value={text} onChange={(e) => { setText(e.target.value); setError('') }} />
      {error && <p role="alert">{error}</p>}
      <button className="btn" disabled={!text.trim()} onClick={submit}>{t('game.analyze')}</button>
    </Fold>
  )
}

function Settings() {
  const { lang, t } = useI18n()
  const { settings, setSettings, restore, reset } = useProfile(
    useShallow((p) => ({ settings: p.settings, setSettings: p.setSettings, restore: p.restore, reset: p.reset })),
  )
  const [message, setMessage] = useState('')
  const [emergency, setEmergency] = useState<ProfileEmergencySnapshot | null>(() => getProfileEmergencySnapshot())

  useEffect(() => {
    let active = true
    void getProfileEmergencySnapshotAsync().then((snap) => {
      if (active) setEmergency(snap)
    })
    return () => { active = false }
  }, [])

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
      const parsed = JSON.parse(await file.text())
      useGame.getState().close()
      restore(parsed)
      setEmergency(getProfileEmergencySnapshot())
      setMessage(t('profile.restored'))
    } catch {
      setMessage(t('profile.restoreError'))
    }
  }
  const recoverEmergency = () => {
    useGame.getState().close()
    if (recoverProfileEmergencySnapshot()) {
      setEmergency(getProfileEmergencySnapshot())
      setMessage(t('profile.emergencyRecovered'))
    } else {
      setMessage(t('profile.restoreError'))
    }
  }
  const emergencyReason = emergency?.reason === 'reset'
    ? t('profile.emergencyReasonReset')
    : emergency?.reason === 'restore'
      ? t('profile.emergencyReasonRestore')
      : t('profile.emergencyReasonAuto')

  return (
    <Fold title={t('profile.settings')}>
      <label className="field">
        <span>{t('profile.language')}</span>
        <select value={lang} onChange={(e) => setSettings({ lang: e.target.value as Lang })}>
          <option value="es">{t('profile.langEs')}</option>
          <option value="en">{t('profile.langEn')}</option>
        </select>
      </label>
      <label className="check"><input type="checkbox" checked={settings.sound} onChange={(e) => setSettings({ sound: e.target.checked })} />{t('profile.sound')}</label>
      <label className="check"><input type="checkbox" checked={settings.haptics !== false} onChange={(e) => setSettings({ haptics: e.target.checked })} />{t('profile.haptics')}</label>
      <label className="check"><input type="checkbox" checked={!!settings.confirmMove} onChange={(e) => setSettings({ confirmMove: e.target.checked })} />{t('profile.confirmMove')}</label>
      <label className="check"><input type="checkbox" checked={!!settings.darkMode} onChange={(e) => setSettings({ darkMode: e.target.checked })} />{t('profile.darkMode')}</label>
      <label className="field">
        <span>{t('profile.reviewDepth')}</span>
        <select value={settings.reviewDepth} onChange={(e) => setSettings({ reviewDepth: Number(e.target.value) as typeof settings.reviewDepth })}>
          <option value={12}>{t('profile.depthFast')}</option>
          <option value={16}>{t('profile.depthNormal')}</option>
          <option value={20}>{t('profile.depthDeep')}</option>
        </select>
      </label>
      <button className="btn" onClick={openShortcutsHelp}>{t('profile.shortcuts')} (?)</button>
      <p>{t('profile.localNote')}</p>
      <div className="row">
        <button className="btn" onClick={download}>{t('profile.export')}</button>
        <label className="btn">{t('profile.restore')}
          <input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => void load(e.target.files?.[0])} />
        </label>
      </div>
      {emergency && (
        <div>
          <p>{t('profile.emergencyNote', { reason: emergencyReason, elo: emergency.rating, games: emergency.games })}</p>
          <button className="btn" onClick={recoverEmergency}>{t('profile.emergencyRecover')}</button>
        </div>
      )}
      {message && <p role="status">{message}</p>}
      <ConfirmLink label={t('profile.reset')} question={t('profile.resetQ')} onConfirm={() => { useGame.getState().close(); reset(); setEmergency(getProfileEmergencySnapshot()) }} />
    </Fold>
  )
}

function eloPiece(elo: number): 'p' | 'n' | 'b' | 'r' | 'q' | 'k' {
  if (elo < 700) return 'p'
  if (elo < 1100) return 'n'
  if (elo < 1500) return 'b'
  if (elo < 1900) return 'r'
  if (elo < 2300) return 'q'
  return 'k'
}

const percent = (wins: number, total: number) => (total ? `${Math.round((wins / total) * 100)} %` : '–')

function Activity({ dates }: { dates: readonly string[] }) {
  const { lang } = useI18n()
  const active = new Set(dates)
  const now = new Date()
  const keys = Array.from({ length: 28 }, (_, i) => {
    const d = new Date(now)
    d.setDate(now.getDate() - 27 + i)
    return dailyDateKey(d)
  })
  return (
    <div>
      <h3>{lang === 'en' ? 'Last 28 days' : 'Últimos 28 días'}</h3>
      <div className="activity" role="img" aria-label={lang === 'en' ? `${keys.filter((k) => active.has(k)).length} of 28 days` : `${keys.filter((k) => active.has(k)).length} de 28 días`}>
        {keys.map((k) => <i key={k} className={active.has(k) ? 'on' : undefined} title={k} />)}
      </div>
    </div>
  )
}

function CoachInsight() {
  const { lang, t } = useI18n()
  const { games } = useProfile(useShallow((p) => ({ games: p.games })))
  const report = buildCoachReport(games, [])
  return (
    <Fold title={t('profile.coach')} now={report.weakestPhase?.replace(/^./, (c) => c.toUpperCase())}>
      <p>{report.tip}</p>
      {report.totalGames >= 3 && (
        <dl className="tally">
          <div><dt>{lang === 'en' ? 'Opening losses' : 'Derrotas en apertura'}</dt><dd>{report.lossesByPhase.opening}</dd></div>
          <div><dt>{lang === 'en' ? 'Middlegame losses' : 'Derrotas en mediojuego'}</dt><dd>{report.lossesByPhase.middlegame}</dd></div>
          <div><dt>{lang === 'en' ? 'Endgame losses' : 'Derrotas en final'}</dt><dd>{report.lossesByPhase.endgame}</dd></div>
          {report.timeLosses > 0 && <div><dt>{lang === 'en' ? 'Time losses' : 'Por tiempo'}</dt><dd>{report.timeLosses}</dd></div>}
          {report.bestOpening && (
            <div>
              <dt>{lang === 'en' ? 'Best opening' : 'Mejor apertura'}<small>{report.bestOpening.name}</small></dt>
              <dd>{report.bestOpening.rate} %</dd>
            </div>
          )}
          {report.worstOpening && (
            <div>
              <dt>{lang === 'en' ? 'Worst opening' : 'Peor apertura'}<small>{report.worstOpening.name}</small></dt>
              <dd>{report.worstOpening.rate} %</dd>
            </div>
          )}
        </dl>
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
  const { lang, t } = useI18n()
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
      rival: { name: lang === 'en' ? 'Calibration' : 'Calibración', piece: 'n', elo: ratings[selected], mods: [] },
      color: Math.random() < 0.5 ? 'w' : 'b',
    }))
    go('partida')
  }
  return (
    <Fold title={t('problems.progress')}>
      <div className="tiles" role="group" aria-label={t('common.pace')}>
        {TIME_CONTROLS.map((tc) => (
          <button key={tc.id} aria-pressed={selected === tc.id} onClick={() => setSelected(tc.id)}>
            {timeControlLabel(lang, tc.id, tc.label)}<strong>{ratings[tc.id]}</strong>
          </button>
        ))}
      </div>
      <EloChart history={eloHistoryByTime[selected] ?? []} current={ratings[selected]} pace={pace} />
      <p>{lang === 'en' ? `Peak: ${Math.max(peakRatings[selected], ratings[selected])} ELO` : `Máximo: ${Math.max(peakRatings[selected], ratings[selected])} ELO`}</p>
      <Activity dates={activityDates} />
      <button className="btn" disabled={busy} onClick={recalibrate}>{t('home.free.calibrate')}</button>
    </Fold>
  )
}

function Achievements() {
  const { lang, t } = useI18n()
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
    <Fold title={t('profile.achievements')}>
      <dl className="tally">
        <div><dt>{lang === 'en' ? 'Wins' : 'Victorias'}</dt><dd>{stats.win}</dd></div>
        <div><dt>{lang === 'en' ? 'Brilliants' : 'Brillantes'}</dt><dd>{stats.brilliant}</dd></div>
        <div><dt>{lang === 'en' ? 'White wins' : 'Con blancas'}</dt><dd>{winRate(played.filter((g) => g.playerColor === 'w'))}</dd></div>
        <div><dt>{lang === 'en' ? 'Black wins' : 'Con negras'}</dt><dd>{winRate(played.filter((g) => g.playerColor === 'b'))}</dd></div>
        <div><dt>{lang === 'en' ? 'Items' : 'Objetos'}</dt><dd>{percent(unlockedRogueItems.length, ROGUE_ITEMS.length)}</dd></div>
        <div><dt>{lang === 'en' ? 'Best Roguelike' : 'Mejor Roguelike'}</dt><dd>{stats.bestRogueRound}</dd></div>
      </dl>
      {topOpenings.length > 0 && (
        <div>
          <h3>{lang === 'en' ? 'Top openings' : 'Tus aperturas'}</h3>
          <dl className="tally">
            {topOpenings.map(([name, list]) => (
              <div key={name}><dt>{name}<small>{list.length}</small></dt><dd>{winRate(list)}</dd></div>
            ))}
          </dl>
        </div>
      )}
      {(bestUpset || hallOfFame.length > 0) && (
        <div>
          <h3>{t('profile.hallOfFame')}</h3>
          <dl className="tally">
            {bestUpset && (
              <div>
                <dt>{lang === 'en' ? 'Biggest upset' : 'Mayor victoria'}<small>{bestUpset.rivalName}{bestUpset.diff > 0 && ` (+${bestUpset.diff})`}</small></dt>
                <dd>{bestUpset.rivalElo}</dd>
              </div>
            )}
            {hallOfFame.map((rec, i) => (
              <div key={`${rec.date}-${i}`}>
                <dt>{t('common.round', { n: rec.round })}<small>{rec.baseElo} ELO</small></dt>
                <dd>{rec.items.slice(0, 6).map((id, k) => <ItemSprite key={k} sprite={rogueItemById(id).sprite} size={24} />)}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </Fold>
  )
}

function GameRow({ game: g }: { game: SavedGame }) {
  const { lang, t } = useI18n()
  const resultLabel = g.outcome === 'win' ? t('common.win') : g.outcome === 'loss' ? t('common.loss') : g.outcome === 'draw' ? t('common.draw') : ''
  const modeLabel = g.mode === 'calibration'
    ? (lang === 'en' ? 'Calibration' : 'Calibración')
    : g.mode === 'roguelike'
      ? 'Roguelike'
      : g.mode === 'imported'
        ? (lang === 'en' ? 'Imported' : 'Importada')
        : g.timeControl ? timeControlLabel(lang, g.timeControl, timeControlById(g.timeControl).label) : ''
  const detail = [
    g.mode !== 'imported' && g.mode !== 'calibration' && resultLabel,
    modeLabel,
    g.opening,
  ].filter(Boolean).join(', ')
  return (
    <li>
      <button onClick={() => go('analisis', g.id)}>
        <i className={g.outcome ?? 'none'} />
        <span>{g.mode === 'imported' ? `${g.white} – ${g.black}` : g.playerColor === 'w' ? g.black : g.white}<small>{detail}</small></span>
        {g.points > 0 && <Points value={g.points} />}
      </button>
    </li>
  )
}

export function ProfileScreen() {
  const { lang, t } = useI18n()
  const { name, rename, rating, games, puzzles, bestRush, activityDates } = useProfile(
    useShallow((p) => ({
      name: p.name, rename: p.rename, rating: p.ratings[DEFAULT_TIME_CONTROL], games: p.games, puzzles: p.puzzles,
      bestRush: p.stats.bestRush ?? 0, activityDates: p.activityDates,
    })),
  )
  const [all, setAll] = useState(false)
  const pending = puzzles.filter((p) => isPuzzleDue(p)).length
  const streak = currentStreak(activityDates)
  const streakText = streak === 1 ? t('common.dayStreakOne') : t('common.dayStreakMany', { n: streak })

  return (
    <div className="page narrow">
      <header className="me-card">
        <span className="portrait"><Piece type={eloPiece(rating)} color="w" size={76} /></span>
        <div>
          <input className="name" aria-label={lang === 'en' ? 'Your name' : 'Tu nombre'} placeholder={lang === 'en' ? 'Your name' : 'Tu nombre'} value={name} onChange={(e) => rename(e.target.value)} />
          <p><strong>{rating} ELO</strong>{streak > 0 && `, ${streakText}`}</p>
        </div>
      </header>

      <div className="train">
        <button className="choice with-icon" onClick={() => go('repaso')}>
          <span className={pending ? 'token hot' : 'token'}><Icon name="target" /></span>
          <span>{t('profile.reviewMistakes')}<small>{pending ? (lang === 'en' ? `${pending} due` : `${pending} hoy`) : (lang === 'en' ? 'All done' : 'Al día')}</small></span>
        </button>
        <button className="choice with-icon" onClick={() => go('repaso', 'racha')}>
          <span className="token"><Icon name="bolt" /></span>
          <span>{t('profile.rush')}<small>{lang === 'en' ? `Best: ${bestRush}` : `Récord: ${bestRush}`}</small></span>
        </button>
      </div>

      <section>
        <h2>{t('profile.games')}</h2>
        {!games.length && <p>{t('profile.noGames')}</p>}
        <ul className="history">
          {(all ? games : games.slice(0, FIRST_GAMES)).map((g) => <GameRow key={g.id} game={g} />)}
        </ul>
        {games.length > FIRST_GAMES && !all && <button className="link" onClick={() => setAll(true)}>{lang === 'en' ? `Show all ${games.length}` : `Ver las ${games.length}`}</button>}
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
