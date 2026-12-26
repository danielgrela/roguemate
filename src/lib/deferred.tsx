import { useEffect, useState, type ComponentType } from 'react'

/**
 * Un componente que se descarga la primera vez que se usa, o antes con `load`; mientras tanto no pinta nada.
 * Hace lo que `React.lazy`, pero sin `Suspense`: este espera 300 ms antes de quitar el hueco, aunque el
 * código ya esté descargado, y esa espera se notaba al entrar por primera vez en cada sección.
 */
export function deferred<P extends object>(importer: () => Promise<ComponentType<P>>) {
  let Loaded: ComponentType<P> | undefined
  const load = () => importer().then((component) => {
    Loaded = component
  })
  function Deferred(props: P) {
    const [, setReady] = useState(false)
    const [error, setError] = useState<{ cause: unknown }>()
    const Shown = Loaded
    useEffect(() => {
      if (Shown) return
      // Puede haber llegado entre el pintado y este efecto.
      if (Loaded) setReady(true)
      else load().then(() => setReady(true), (cause) => setError({ cause }))
    }, [])
    if (error) throw error.cause
    return Shown ? <Shown {...props} /> : null
  }
  return Object.assign(Deferred, { load })
}
