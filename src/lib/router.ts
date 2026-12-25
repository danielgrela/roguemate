import { useSyncExternalStore } from 'react'

export type Route = 'jugar' | 'problemas' | 'jugadas' | 'mejoras' | 'perfil' | 'partida' | 'analisis' | 'repaso' | 'reto'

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

/** Los enlaces compartidos pueden llegar cortados o mal codificados: en ese caso se ignora el parámetro. */
export function decodeParam(param?: string): string | undefined {
  if (!param) return undefined
  try {
    return decodeURIComponent(param)
  } catch {
    return undefined
  }
}

export const go = (route: Route, param?: string) => {
  location.hash = `/${route}${param ? `/${param}` : ''}`
}

let arrival: string | undefined

/** Un enlace compartido abre la app en un reto, un problema o una semilla; las pantallas de partida no cuentan. */
export const isArrival = (hash: string) => /^#\/(reto|problemas|jugar)\/./.test(hash)

/** Guarda el enlace con el que se llegó, porque la prueba de nivel cambia la ruta. */
export function keepArrival() {
  if (isArrival(location.hash)) arrival = location.hash
}

/** Al acabar la bienvenida, lleva a lo que pedía el enlace o, si no había, a Jugar. */
export function goToArrival() {
  location.hash = arrival ?? '/jugar'
  arrival = undefined
}
