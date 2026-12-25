import { lazy, Suspense, useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Panes, useSwipe, type Pane, type SectionProps } from './components/Pager.tsx'
import { ItemToken } from './components/RogueItem.tsx'
import { ShortcutsSheet } from './components/ShortcutsSheet.tsx'
import { Piece, Points } from './components/ui.tsx'
import { LESSON, pageFor, pageIndex, SEED, type BookTab, type HomeTab, type Page, type ProblemTab, type ShopTab } from './lib/pages.ts'
import { LAST_RANK, THEMES } from './lib/rogue.ts'
import { rogueItemById } from './lib/roguelike.ts'
import { decodeParam, go, useRoute, type Route } from './lib/router.ts'
import { useI18n } from './lib/useI18n.ts'
import { HomeScreen, Onboarding } from './screens/Home.tsx'
import { initGameProtection, useGame } from './store/game.ts'
import { initProfileProtection, useProfile, useUnlocks } from './store/profile.ts'

const BookScreen = lazy(() => import('./screens/Book.tsx').then((m) => ({ default: m.BookScreen })))
const GameScreen = lazy(() => import('./screens/Game.tsx').then((m) => ({ default: m.GameScreen })))
const ProblemsScreen = lazy(() => import('./screens/Problems.tsx').then((m) => ({ default: m.ProblemsScreen })))
const ProfileScreen = lazy(() => import('./screens/Profile.tsx').then((m) => ({ default: m.ProfileScreen })))
const ReviewScreen = lazy(() => import('./screens/Review.tsx').then((m) => ({ default: m.ReviewScreen })))
const ShopScreen = lazy(() => import('./screens/Shop.tsx').then((m) => ({ default: m.ShopScreen })))
const TrainScreen = lazy(() => import('./screens/Train.tsx').then((m) => ({ default: m.TrainScreen })))
const ChallengeScreen = lazy(() => import('./screens/Challenge.tsx').then((m) => ({ default: m.ChallengeScreen })))

/** Trae por adelantado las secciones a las que se llega deslizando: si no, asomarían vacías la primera vez. */
const preload = () => Promise.all([
  import('./screens/Problems.tsx'), import('./screens/Book.tsx'), import('./screens/Shop.tsx'), import('./screens/Profile.tsx'),
]).catch(() => {}) // Sin conexión y sin caché, `lazy` volverá a intentarlo al abrirlas.

const NAV = [
  { route: 'jugar', key: 'nav.play', piece: 'p' },
  { route: 'problemas', key: 'nav.problems', piece: 'r' },
  { route: 'jugadas', key: 'nav.openings', piece: 'n' },
  { route: 'mejoras', key: 'nav.shop', piece: 'q' },
  { route: 'perfil', key: 'nav.profile', piece: 'k' },
] as const

// El cielo cambia con cada peldaño: del amanecer en el rellano al anochecer en la cima.
const SKIES = ['#ffd5c9', '#ffdfb0', '#f5eab0', '#d6eec9', '#c2ebdf', '#bfe3f5', '#c5d6f9', '#d2cbf9', '#e9c8ef']
const CALM = '#e2eeeb'
// Los mismos peldaños de noche: tono parecido y oscuridad suficiente para el texto claro.
const NIGHT_SKIES = ['#1d1613', '#1d1812', '#1b1912', '#171913', '#151916', '#151819', '#17171a', '#19171a', '#1c1618']
const NIGHT_CALM = '#151311'

function UnlockToast() {
  const { t } = useI18n()
  const { current, count, dismiss } = useUnlocks(
    useShallow((u) => ({ current: u.queue[0], count: u.queue.length, dismiss: u.dismiss })),
  )
  useEffect(() => {
    if (!current) return
    const tmr = setTimeout(dismiss, 1800)
    return () => clearTimeout(tmr)
  }, [current, dismiss])

  if (!current) return null
  return (
    <div role="status">
      <button className="unlock-toast" onClick={dismiss}>
        <ItemToken id={current} size={48} />
        <span>
          <small>{count > 1 ? t('common.newItemsMore', { n: count - 1 }) : t('common.newItem')}</small>
          {rogueItemById(current).name}
        </span>
      </button>
    </div>
  )
}

function renderScreen(route: Route, param?: string) {
  switch (route) {
    case 'partida': return <GameScreen />
    case 'analisis': return <ReviewScreen id={param} />
    case 'repaso': return <TrainScreen rush={param === 'racha'} />
    case 'reto': return <ChallengeScreen key={param} payload={param} />
  }
}

function renderSection(section: Page['section'], props: SectionProps<string>, param?: string): ReactNode {
  // Las pestañas salen siempre de PAGES, así que cada sección recibe solo las suyas.
  const own = <T extends string>() => props as unknown as SectionProps<T>
  const target = decodeParam(param)
  switch (section) {
    case 'jugar': return <HomeScreen {...own<HomeTab>()} seed={target?.startsWith(SEED) ? target.slice(SEED.length) : undefined} />
    case 'problemas': return <ProblemsScreen {...own<ProblemTab>()} number={Number(target) || undefined} />
    case 'jugadas': return <BookScreen {...own<BookTab>()} opening={target} />
    case 'mejoras': return <ShopScreen {...own<ShopTab>()} />
    case 'perfil': return <Panes panes={props.panes}>{() => <ProfileScreen />}</Panes>
  }
}

/** La ruta decide la sección; la pestaña se guarda aquí para poder pasar de una sección a otra deslizando. */
function usePage() {
  const [route, param] = useRoute()
  const arrive = (current?: Page) => ({ route, param, page: pageFor(route, param, current, useGame.getState().config?.mode) })
  const [saved, setSaved] = useState(() => arrive())
  let place = saved
  if (saved.route !== route || saved.param !== param) {
    place = arrive(saved.page ?? undefined)
    setSaved(place)
  }
  const setPage = (page: Page) => {
    if (page.section === place.page?.section) return setSaved({ ...place, page })
    // El hash se cambia antes para que el siguiente render ya encuentre la ruta nueva.
    go(page.section)
    setSaved({ route: page.section, param: undefined, page })
  }
  return { route, param, page: place.page, setPage }
}

export function App() {
  const { lang, t } = useI18n()
  const { route, param, page, setPage } = usePage()
  const [showKeys, setShowKeys] = useState(false)
  // Una lección es una pantalla propia dentro de Jugadas: ahí el arrastre es para las piezas.
  const inLesson = route === 'jugadas' && !!decodeParam(param)?.startsWith(LESSON)
  const { main, peek, onPointerDown } = useSwipe(inLesson ? null : page, setPage)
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
    document.documentElement.lang = lang
  }, [lang])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if ((e.target as HTMLElement)?.closest('input, textarea, select')) return
      if (e.key === '?') {
        e.preventDefault()
        setShowKeys((v) => !v)
      }
    }
    const onOpen = () => setShowKeys(true)
    addEventListener('keydown', onKey)
    addEventListener('chessrun:shortcuts', onOpen)
    return () => {
      removeEventListener('keydown', onKey)
      removeEventListener('chessrun:shortcuts', onOpen)
    }
  }, [])

  useEffect(() => {
    initProfileProtection()
    initGameProtection()
    useGame.getState().resume()
    const tmr = setTimeout(preload, 1000)
    return () => clearTimeout(tmr)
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
        {showKeys && <ShortcutsSheet onClose={() => setShowKeys(false)} />}
      </main>
    )
  }

  // Siempre en el orden de PAGES: así ninguna página cambia de sitio en el DOM y conserva su desplazamiento.
  const sections: { section: Page['section']; panes: Pane<string>[] }[] = []
  const visible = [page && { page }, peek && { page: peek.page, peek }].filter((v) => !!v)
  for (const v of visible.sort((a, b) => pageIndex(a.page) - pageIndex(b.page))) {
    const pane = { tab: v.page.tab, peek: 'peek' in v ? v.peek : undefined }
    if (sections.at(-1)?.section === v.page.section) sections.at(-1)!.panes.push(pane)
    else sections.push({ section: v.page.section, panes: [pane] })
  }

  return (
    <div className="shell">
      <header className={route === 'mejoras' ? 'wallet' : undefined}>
        <nav aria-label={t('nav.play')}>
          {NAV.map((n) => (
            <a key={n.route} href={`#/${n.route}`} aria-current={route === n.route ? 'page' : undefined}>
              <Piece type={n.piece} color="flat" size={24} />
              {t(n.key)}
            </a>
          ))}
        </nav>
        <Points value={points} />
      </header>
      <main ref={main} onPointerDown={onPointerDown}>
        {sections.map(({ section, panes }) => (
          <Suspense key={section} fallback={null}>
            {renderSection(section, { panes, onTab: (tab) => setPage({ section, tab } as Page) }, section === page?.section ? param : undefined)}
          </Suspense>
        ))}
        {!page && <div className="pane">{screen}</div>}
      </main>
      <UnlockToast />
      {showKeys && <ShortcutsSheet onClose={() => setShowKeys(false)} />}
    </div>
  )
}
