import { decodeParam, type Route } from './router.ts'

export const HOME_TABS = [['free', 'Normal'], ['run', 'Escalada'], ['roguelike', 'Roguelike']] as const
export const PROBLEM_TABS = [['free', 'Libre'], ['daily', 'Diario']] as const
export const BOOK_TABS = [['road', 'Camino'], ['library', 'Biblioteca']] as const
export const SHOP_TABS = [['upgrades', 'Ayudas'], ['items', 'Objetos'], ['board', 'Tablero']] as const

export type HomeTab = (typeof HOME_TABS)[number][0]
export type ProblemTab = (typeof PROBLEM_TABS)[number][0]
export type BookTab = (typeof BOOK_TABS)[number][0]
export type ShopTab = (typeof SHOP_TABS)[number][0]

/** Una pantalla a la que se llega deslizando: una pestaña, o la sección entera si no tiene pestañas. */
export type Page =
  | { section: 'jugar'; tab: HomeTab }
  | { section: 'problemas'; tab: ProblemTab }
  | { section: 'jugadas'; tab: BookTab }
  | { section: 'mejoras'; tab: ShopTab }
  | { section: 'perfil'; tab: 'perfil' }
export type Section = Page['section']

/** De izquierda a derecha, en el mismo orden que el menú y las pestañas. */
export const PAGES: readonly Page[] = [
  ...HOME_TABS.map(([tab]) => ({ section: 'jugar', tab }) as const),
  ...PROBLEM_TABS.map(([tab]) => ({ section: 'problemas', tab }) as const),
  ...BOOK_TABS.map(([tab]) => ({ section: 'jugadas', tab }) as const),
  ...SHOP_TABS.map(([tab]) => ({ section: 'mejoras', tab }) as const),
  { section: 'perfil', tab: 'perfil' },
]

/** 1: la página de la derecha, a la que se va moviendo el dedo hacia la izquierda. */
export type Side = -1 | 1

export const pageIndex = (page: Page) => PAGES.findIndex((p) => p.section === page.section && p.tab === page.tab)

export const neighbour = (page: Page, side: Side): Page | undefined => PAGES[pageIndex(page) + side]

export const isHomeTab = (v?: string): v is HomeTab => HOME_TABS.some(([id]) => id === v)

/** Prefijo de ruta de una lección: así «atrás» sale de ella en vez de cerrar la sección. */
export const LESSON = 'leccion:'
/** Prefijo de ruta de una partida Roguelike compartida. */
export const SEED = 'semilla:'

/** Página que abre una ruta. Si el enlace no pide pestaña, se queda en `current` o abre la primera. */
export function pageFor(route: Route, param?: string, current?: Page, playing?: string): Page | null {
  const target = decodeParam(param)
  switch (route) {
    case 'partida': case 'analisis': case 'repaso': case 'reto':
      return null
    case 'jugadas':
      if (target) return { section: 'jugadas', tab: target.startsWith(LESSON) ? 'road' : 'library' }
      return current?.section === 'jugadas' ? current : { section: 'jugadas', tab: 'road' }
    case 'mejoras':
      return current?.section === 'mejoras' ? current : { section: 'mejoras', tab: 'upgrades' }
    case 'problemas':
      if (target === 'daily' || target === 'free') return { section: 'problemas', tab: target }
      if (target && /^\d+$/.test(target)) return { section: 'problemas', tab: 'free' }
      return current?.section === 'problemas' ? current : { section: 'problemas', tab: 'free' }
    case 'perfil':
      return { section: 'perfil', tab: 'perfil' }
    default:
      if (target?.startsWith(SEED)) return { section: 'jugar', tab: 'roguelike' }
      if (isHomeTab(target)) return { section: 'jugar', tab: target }
      if (current?.section === 'jugar') return current
      return { section: 'jugar', tab: isHomeTab(playing) ? playing : 'free' }
  }
}

/** Velocidad (px/ms) a partir de la que un gesto corto ya cuenta como pasar de página. */
const FLICK = 0.3

/** Qué hacer al levantar el dedo tras moverlo `x` px a velocidad `v`: pasar a un lado o volver (0). */
export function swipeTarget(x: number, v: number, width: number): Side | 0 {
  if (!x) return 0
  const side: Side = x < 0 ? 1 : -1
  const speed = -v * side
  if (Math.abs(speed) > FLICK) return speed > 0 ? side : 0
  return Math.abs(x) > width * 0.4 ? side : 0
}
