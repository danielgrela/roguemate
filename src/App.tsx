import { lazy, Suspense, useEffect } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { ItemSprite } from './components/ItemSprite.tsx'
import { Piece, Points } from './components/ui.tsx'
import { LAST_RANK, THEMES } from './lib/rogue.ts'
import { QUALITY_INFO, rogueItemById } from './lib/roguelike.ts'
import { useRoute, type Route } from './lib/router.ts'
import { HomeScreen, Onboarding } from './screens/Home.tsx'
import { useGame } from './store/game.ts'
import { useProfile, useUnlocks } from './store/profile.ts'

const BookScreen = lazy(() => import('./screens/Book.tsx').then((m) => ({ default: m.BookScreen })))
const GameScreen = lazy(() => import('./screens/Game.tsx').then((m) => ({ default: m.GameScreen })))
const ProfileScreen = lazy(() => import('./screens/Profile.tsx').then((m) => ({ default: m.ProfileScreen })))
const ReviewScreen = lazy(() => import('./screens/Review.tsx').then((m) => ({ default: m.ReviewScreen })))
const ShopScreen = lazy(() => import('./screens/Shop.tsx').then((m) => ({ default: m.ShopScreen })))
const TrainScreen = lazy(() => import('./screens/Train.tsx').then((m) => ({ default: m.TrainScreen })))

const NAV = [
  { route: 'jugar', label: 'Jugar', piece: 'p' },
  { route: 'jugadas', label: 'Jugadas', piece: 'n' },
  { route: 'mejoras', label: 'Mejoras', piece: 'q' },
  { route: 'perfil', label: 'Perfil', piece: 'k' },
] as const

// El cielo cambia con cada peldaño: del amanecer en el rellano al anochecer en la cima.
const SKIES = ['#ffd5c9', '#ffdfb0', '#f5eab0', '#d6eec9', '#c2ebdf', '#bfe3f5', '#c5d6f9', '#d2cbf9', '#e9c8ef']
const CALM = '#e2eeeb'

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
  const item = rogueItemById(current)
  const q = QUALITY_INFO[item.quality]
  return (
    <div className="unlock-toast" role="status" aria-live="polite" onClick={dismiss}>
      <span className="token sprite-token" style={{ borderColor: q.color }}>
        <ItemSprite sprite={item.sprite} size={32} />
      </span>
      <div className="unlock-toast-body">
        <span className="draft-meta">
          <span className="q-badge" style={{ background: q.color }}>{q.tag}</span>
          <span className="unlock-label">Desbloqueado{count > 1 ? ` +${count - 1}` : ''}</span>
        </span>
        <strong>{item.name}</strong>
      </div>
    </div>
  )
}

function renderScreen(route: Route, param?: string) {
  switch (route) {
    case 'jugadas': return <BookScreen opening={param ? decodeURIComponent(param) : undefined} />
    case 'mejoras': return <ShopScreen />
    case 'perfil': return <ProfileScreen />
    case 'partida': return <GameScreen />
    case 'analisis': return <ReviewScreen id={param} />
    case 'repaso': return <TrainScreen />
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
  const sky = climbing ? SKIES[skyIndex] : CALM

  useEffect(() => {
    useGame.getState().resume()
  }, [])
  useEffect(() => {
    const t = THEMES.find((x) => x.id === theme) ?? THEMES[0]
    const root = document.documentElement
    root.dataset.theme = darkMode ? 'dark' : 'light'
    root.style.setProperty('--board-light', t.light)
    root.style.setProperty('--board-dark', t.dark)
    root.style.setProperty('--sky', darkMode ? '#181f33' : sky)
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
      <header>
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
