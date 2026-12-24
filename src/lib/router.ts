import { useSyncExternalStore } from 'react'

export type Route = 'escalada' | 'jugar' | 'mejoras' | 'entrenar' | 'partidas' | 'ajustes' | 'partida' | 'analisis'

const subscribe = (cb: () => void) => {
  window.addEventListener('hashchange', cb)
  return () => window.removeEventListener('hashchange', cb)
}

// Rutas en el hash: funcionan sin servidor y el botón «atrás» de Android hace lo esperado.
export function useRoute(): [route: Route, param: string | undefined] {
  const hash = useSyncExternalStore(subscribe, () => location.hash)
  const [route = 'escalada', param] = hash.replace(/^#\/?/, '').split('/')
  return [(route || 'escalada') as Route, param]
}

export const go = (route: Route, param?: string) => {
  location.hash = `/${route}${param ? `/${param}` : ''}`
}
