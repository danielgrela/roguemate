import { useSyncExternalStore } from 'react'

export type Route = 'jugar' | 'jugadas' | 'mejoras' | 'perfil' | 'partida' | 'analisis' | 'repaso'

const subscribe = (cb: () => void) => {
  window.addEventListener('hashchange', cb)
  return () => window.removeEventListener('hashchange', cb)
}

// Rutas en el hash: funcionan sin servidor y el botón «atrás» de Android hace lo esperado.
export function useRoute(): [route: Route, param: string | undefined] {
  const hash = useSyncExternalStore(subscribe, () => location.hash)
  const [route = 'jugar', param] = hash.replace(/^#\/?/, '').split('/')
  return [(route || 'jugar') as Route, param]
}

export const go = (route: Route, param?: string) => {
  location.hash = `/${route}${param ? `/${param}` : ''}`
}
