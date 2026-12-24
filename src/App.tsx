import { useEffect } from 'react'
import { Piece, Points } from './components/ui.tsx'
import { THEMES } from './lib/rogue.ts'
import { go, useRoute, type Route } from './lib/router.ts'
import { GameScreen } from './screens/Game.tsx'
import { GamesScreen } from './screens/Games.tsx'
import { PlayScreen } from './screens/Play.tsx'
import { ReviewScreen } from './screens/Review.tsx'
import { RunScreen } from './screens/Run.tsx'
import { SettingsScreen } from './screens/Settings.tsx'
import { ShopScreen } from './screens/Shop.tsx'
import { TrainScreen } from './screens/Train.tsx'
import { useGame } from './store/game.ts'
import { useProfile } from './store/profile.ts'

const NAV: { route: Route; label: string; piece: 'p' | 'n' | 'b' | 'r' | 'q' | 'k' }[] = [
  { route: 'escalada', label: 'Escalada', piece: 'p' },
  { route: 'jugar', label: 'Jugar', piece: 'n' },
  { route: 'mejoras', label: 'Mejoras', piece: 'q' },
  { route: 'entrenar', label: 'Entrenar', piece: 'b' },
  { route: 'partidas', label: 'Partidas', piece: 'r' },
  { route: 'ajustes', label: 'Ajustes', piece: 'k' },
]

function Onboarding() {
  const onboard = useProfile((p) => p.onboard)
  const levels: [string, string, number][] = [
    ['Estoy aprendiendo', 'Sé mover las piezas, y poco más', 400],
    ['Juego a veces', 'No me dejo la dama casi nunca', 800],
    ['Juego bastante', 'Conozco alguna apertura y táctica', 1200],
    ['Juego en club', 'Llevo años con esto', 1600],
  ]
  return (
    <main className="onboarding">
      <Piece type="p" color="w" size={120} />
      <h1>RogueMate</h1>
      <p>Ajedrez de verdad contra rivales que suben de nivel contigo. Gana puntos con buenas jugadas y gástalos en hacer trampas con permiso.</p>
      <h2>¿Cómo juegas?</h2>
      <div className="offers">
        {levels.map(([title, text, rating]) => (
          <button key={rating} className="offer" onClick={() => { onboard(rating); go('escalada') }}>
            <span><strong>{title}</strong><br />{text}</span>
          </button>
        ))}
      </div>
    </main>
  )
}

export function App() {
  const [route, param] = useRoute()
  const { onboarded, points, theme, puzzles } = useProfile()
  const playing = useGame((s) => s.status === 'playing' || s.status === 'mated')
  const pending = puzzles.filter((p) => !p.solved).length

  useEffect(() => {
    useGame.getState().resume()
  }, [])
  useEffect(() => {
    const t = THEMES.find((x) => x.id === theme) ?? THEMES[0]
    document.documentElement.style.setProperty('--board-light', t.light)
    document.documentElement.style.setProperty('--board-dark', t.dark)
  }, [theme])
  useEffect(() => {
    scrollTo(0, 0)
  }, [route])

  if (!onboarded) return <Onboarding />

  const screens: Record<Route, React.ReactNode> = {
    escalada: <RunScreen />,
    jugar: <PlayScreen />,
    mejoras: <ShopScreen />,
    entrenar: <TrainScreen />,
    partidas: <GamesScreen />,
    ajustes: <SettingsScreen />,
    partida: <GameScreen />,
    analisis: <ReviewScreen id={param} />,
  }
  const section = route === 'analisis' ? 'partidas' : route
  return (
    <div className="shell">
      <header className="side">
        <a className="logo" href="#/escalada"><Piece type="p" color="w" size={30} />RogueMate</a>
        <nav aria-label="Secciones">
          {NAV.map((n) => (
            <a key={n.route} href={`#/${n.route}`} className={`nav-${n.route}`} aria-current={section === n.route ? 'page' : undefined}>
              <Piece type={n.piece} color="w" size={26} />
              <span>{n.label}</span>
              {n.route === 'entrenar' && pending > 0 && <b className="count" aria-label={`${pending} pendientes`}>{pending}</b>}
            </a>
          ))}
        </nav>
        <a className="wallet" href="#/mejoras"><Points value={points} /></a>
        {playing && route !== 'partida' && <a className="btn primary resume" href="#/partida">Volver a la partida</a>}
      </header>
      <main className={`main on-${route}`}>{screens[route] ?? <RunScreen />}</main>
    </div>
  )
}
