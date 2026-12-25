import { lazy, Suspense, useEffect, useLayoutEffect } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { ItemToken } from './components/RogueItem.tsx'
import { Piece, Points } from './components/ui.tsx'
import { LAST_RANK, THEMES } from './lib/rogue.ts'
import { rogueItemById } from './lib/roguelike.ts'
import { decodeParam, useRoute, type Route } from './lib/router.ts'
import { HomeScreen, Onboarding } from './screens/Home.tsx'
import { useGame } from './store/game.ts'
import { useProfile, useUnlocks } from './store/profile.ts'

const BookScreen = lazy(() => import('./screens/Book.tsx').then((m) => ({ default: m.BookScreen })))
const GameScreen = lazy(() => import('./screens/Game.tsx').then((m) => ({ default: m.GameScreen })))
const ProfileScreen = lazy(() => import('./screens/Profile.tsx').then((m) => ({ default: m.ProfileScreen })))
const ReviewScreen = lazy(() => import('./screens/Review.tsx').then((m) => ({ default: m.ReviewScreen })))
const ShopScreen = lazy(() => import('./screens/Shop.tsx').then((m) => ({ default: m.ShopScreen })))
const TrainScreen = lazy(() => import('./screens/Train.tsx').then((m) => ({ default: m.TrainScreen })))
const ChallengeScreen = lazy(() => import('./screens/Challenge.tsx').then((m) => ({ default: m.ChallengeScreen })))

const NAV = [
  { route: 'jugar', label: 'Jugar', piece: 'p' },
  { route: 'jugadas', label: 'Jugadas', piece: 'n' },
  { route: 'mejoras', label: 'Mejoras', piece: 'q' },
  { route: 'perfil', label: 'Perfil', piece: 'k' },
] as const

// El cielo cambia con cada peldaño: del amanecer en el rellano al anochecer en la cima.
const SKIES = ['#ffd5c9', '#ffdfb0', '#f5eab0', '#d6eec9', '#c2ebdf', '#bfe3f5', '#c5d6f9', '#d2cbf9', '#e9c8ef']
const CALM = '#e2eeeb'
// Los mismos peldaños de noche: tono parecido y oscuridad suficiente para el texto claro.
const NIGHT_SKIES = ['#2d2136', '#2e2532', '#292837', '#1f2b36', '#1a2c39', '#18293f', '#1b2545', '#241f47', '#2f1f46']
const NIGHT_CALM = '#181f33'

function UnlockToast() {
  const { current, count, dismiss } = useUnlocks(
    useShallow((u) => ({ current: u.queue[0], count: u.queue.length, dismiss: u.dismiss })),
  )
  useEffect(() => {
    if (!current) return
    const t = setTimeout(dismiss, 1800)
    return () => clearTimeout(t)
  }, [current, dismiss])

  if (!current) return null
  return (
    <div role="status">
      <button className="unlock-toast" onClick={dismiss}>
        <ItemToken id={current} size={48} />
        <span><small>Objeto nuevo{count > 1 ? ` y ${count - 1} más` : ''}</small>{rogueItemById(current).name}</span>
      </button>
    </div>
  )
}

function renderScreen(route: Route, param?: string) {
  switch (route) {
    case 'jugadas': return <BookScreen opening={decodeParam(param)} />
    case 'mejoras': return <ShopScreen />
    case 'perfil': return <ProfileScreen />
    case 'partida': return <GameScreen />
    case 'analisis': return <ReviewScreen id={param} />
    case 'repaso': return <TrainScreen rush={param === 'racha'} />
    case 'reto': return <ChallengeScreen key={param} payload={param} />
    default: return <HomeScreen tab={param} />
  }
}

export function App() {
  const [route, param] = useRoute()
  const { onboarded, points, theme, darkMode, runLength, rogueRound } = useProfile(
    useShallow((p) => ({
      onboarded: p.onboarded,
      points: p.points,
      theme: p.theme,
      darkMode: !!p.settings.darkMode,
      runLength: p.run?.path.length ?? 0,
      rogueRound: p.roguelikeRun?.roundsWon ?? 0,
    })),
  )
  const { mode, calibrating } = useGame(
    useShallow((s) => ({
      mode: s.config?.mode,
      calibrating: s.config?.mode === 'calibration' && s.status !== 'idle',
    })),
  )

  const climbing = route === 'jugar' || (route === 'partida' && (mode === 'run' || mode === 'roguelike'))
  const skyIndex = route === 'partida' && mode === 'roguelike' ? rogueRound % SKIES.length : Math.min(LAST_RANK, runLength)
  const sky = darkMode
    ? (climbing ? NIGHT_SKIES[skyIndex] : NIGHT_CALM)
    : (climbing ? SKIES[skyIndex] : CALM)

  useEffect(() => {
    useGame.getState().resume()
  }, [])
  useLayoutEffect(() => {
    const t = THEMES.find((x) => x.id === theme) ?? THEMES[0]
    const root = document.documentElement
    const mode = darkMode ? 'dark' : 'light'
    // Entre día y noche el cielo salta sin transición: a medio camino el texto no se leería.
    const jump = root.dataset.theme !== mode
    if (jump) root.style.transition = 'none'
    root.dataset.theme = mode
    root.style.setProperty('--board-light', t.light)
    root.style.setProperty('--board-dark', t.dark)
    root.style.setProperty('--sky', sky)
    if (jump) {
      // Leer el valor obliga a aplicarlo antes de devolver la transición.
      getComputedStyle(root).getPropertyValue('--sky')
      root.style.transition = ''
    }
  }, [theme, sky, darkMode])
  useEffect(() => {
    scrollTo(0, 0)
  }, [route])

  if (!onboarded) {
    if (calibrating) {
      return (
        <main className="focus">
          <Suspense fallback={null}><GameScreen /></Suspense>
        </main>
      )
    }
    return <Onboarding />
  }

  const screen = <Suspense fallback={null}>{renderScreen(route, param)}</Suspense>

  // Con un tablero delante no hay menús: cada una de estas pantallas tiene su propia salida.
  if (route === 'partida' || route === 'analisis' || route === 'repaso') {
    return (
      <main className="focus">
        {screen}
        <UnlockToast />
      </main>
    )
  }

  return (
    <div className="shell">
      <header className={route === 'mejoras' ? 'wallet' : undefined}>
        <nav aria-label="Secciones">
          {NAV.map((n) => (
            <a key={n.route} href={`#/${n.route}`} aria-current={route === n.route ? 'page' : undefined}>
              <Piece type={n.piece} color="flat" size={24} />
              {n.label}
            </a>
          ))}
        </nav>
        <Points value={points} />
      </header>
      <main>{screen}</main>
      <UnlockToast />
    </div>
  )
}
