import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { neighbour, pageIndex, swipeTarget, type Page, type Side } from '../lib/pages.ts'

/** La página que asoma junto a la actual mientras se desliza. */
export interface Peek { page: Page; side: Side; top: number; height: number }
export interface Pane<T extends string> { tab: T; peek?: Peek }

/** Lo que recibe una sección: qué pestañas pintar ahora mismo (dos, a mitad de un deslizamiento) y cómo cambiar. */
export interface SectionProps<T extends string> { panes: readonly Pane<T>[]; onTab: (tab: T) => void }

export const activeTab = <T extends string>(panes: readonly Pane<T>[]): T => (panes.find((p) => !p.peek) ?? panes[0]).tab

/** Pinta cada pestaña visible en su hoja; el estado de la sección lo comparten todas. */
export function Panes<T extends string>({ panes, children }: { panes: readonly Pane<T>[]; children: (tab: T) => ReactNode }) {
  return panes.map(({ tab, peek }) => (
    <div
      key={tab}
      className={peek ? 'pane peek' : 'pane'}
      inert={!!peek}
      style={peek && { left: `${peek.side * 100}%`, top: peek.top, height: peek.height }}
    >
      {children(tab)}
    </div>
  ))
}

/** Px que recorre el dedo antes de decidir si el gesto es horizontal. */
const SLOP = 10
const SETTLE = { duration: 260, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }
/** Lo que ya usa el arrastre: controles, tableros donde se mueven piezas y diálogos abiertos. */
const OWN_DRAG = 'input, textarea, select, .overlay, [data-no-swipe]'

const shift = (x: number) => `translateX(${x}px)`

/**
 * Deslizar con el dedo entre páginas. El desplazamiento se escribe directamente en el DOM:
 * React solo interviene al asomar una página y al cambiar de una a otra.
 */
export function useSwipe(page: Page | null, goTo: (page: Page) => void) {
  const main = useRef<HTMLElement>(null)
  const [peek, setPeek] = useState<Peek | null>(null)
  const latest = useRef({ page, goTo })
  latest.current = { page, goTo }
  const tracking = useRef<AbortController>(undefined)
  const settling = useRef<() => void>(undefined)

  useEffect(() => () => {
    tracking.current?.abort()
    settling.current?.()
  }, [])

  // Con la página ampliada, el arrastre horizontal tiene que servir para moverse por ella.
  useEffect(() => {
    const viewport = window.visualViewport
    const update = () => main.current?.style.setProperty('--pan', viewport!.scale > 1.01 ? 'auto' : 'pan-y pinch-zoom')
    viewport?.addEventListener('resize', update)
    return () => viewport?.removeEventListener('resize', update)
  }, [])

  const onPointerDown = (down: ReactPointerEvent) => {
    if (down.pointerType === 'mouse' || !down.isPrimary || !latest.current.page) return
    if ((down.target as Element).closest(OWN_DRAG) || (window.visualViewport?.scale ?? 1) > 1.01) return

    tracking.current?.abort()
    const tracker = (tracking.current = new AbortController())
    const { signal } = tracker
    const root = main.current!
    const width = root.clientWidth
    let origin = down.clientX
    let locked = false
    let x = 0
    let side: Side | 0 = 0
    let next: Page | undefined
    let samples: { t: number; x: number }[] = []
    /** Pestañas que se quedan quietas mientras el contenido pasa por debajo. */
    let pinned: HTMLElement | null = null

    // Dentro de una sección las pestañas de las dos hojas coinciden: se deja fija una y se oculta la otra.
    // Si no coinciden (página desplazada, o tableta con otra composición) viaja cada una con su hoja.
    const pin = () => {
      const find = (pane: string) => root.querySelector<HTMLElement>(`${pane} > * > .tabs`)
      const mine = find('.pane:not(.peek)')
      const other = find('.pane.peek')
      for (const tabs of [mine, other]) tabs?.style.removeProperty('transform')
      for (const tabs of [mine, other]) tabs?.style.removeProperty('visibility')
      pinned = null
      if (!mine || !other || mine.getAttribute('aria-label') !== other.getAttribute('aria-label')) return
      const offset = (el: HTMLElement) => {
        const box = el.firstElementChild!.getBoundingClientRect()
        return [box.left - el.closest('.pane')!.getBoundingClientRect().left, box.top]
      }
      const [a, b] = [offset(mine), offset(other)]
      if (Math.abs(a[0] - b[0]) > 2 || Math.abs(a[1] - b[1]) > 2) return
      pinned = mine
      other.style.visibility = 'hidden'
    }
    const place = () => {
      root.style.transform = x ? shift(x) : ''
      if (pinned) pinned.style.transform = x ? shift(-x) : ''
    }

    /** Alto visible de una página: lo que hay entre la cabecera y el menú inferior. */
    const viewHeight = () =>
      window.innerHeight - root.offsetTop - parseFloat(getComputedStyle(root.parentElement!).paddingBottom)

    const settle = () => {
      const animations: Animation[] = []
      const finish = () => {
        settling.current = undefined
        for (const a of animations) a.cancel()
        pinned?.style.removeProperty('transform')
        root.style.transform = ''
        root.querySelector<HTMLElement>('.pane:not(.peek) > * > .tabs')?.style.removeProperty('visibility')
        setPeek(null)
      }
      if (!x || matchMedia('(prefers-reduced-motion: reduce)').matches) return finish()
      settling.current = finish
      animations.push(root.animate([{ transform: shift(x) }, { transform: shift(0) }], SETTLE))
      if (pinned) animations.push(pinned.animate([{ transform: shift(-x) }, { transform: shift(0) }], SETTLE))
      animations[0].onfinish = finish
    }

    const move = (e: PointerEvent) => {
      if (e.pointerId !== down.pointerId) return
      if (!locked) {
        const dx = e.clientX - origin
        const dy = e.clientY - down.clientY
        if (Math.hypot(dx, dy) < SLOP) return
        if (Math.abs(dx) <= Math.abs(dy)) return tracker.abort()
        settling.current?.()
        locked = true
        // Se cuenta desde aquí para que la página no pegue un salto al engancharse.
        origin = e.clientX - Math.sign(dx)
      }
      const dx = Math.max(-width, Math.min(width, e.clientX - origin))
      const toward: Side | 0 = dx < 0 ? 1 : dx > 0 ? -1 : side
      if (toward && toward !== side) {
        side = toward
        next = neighbour(latest.current.page!, toward)
        const shown: Peek | null = next ? { page: next, side: toward, top: window.scrollY, height: viewHeight() } : null
        flushSync(() => setPeek(shown))
        pin()
      }
      // En los extremos no hay más páginas: cede un poco y vuelve.
      x = next ? dx : dx * 0.2
      place()
      samples = [...samples.filter((s) => e.timeStamp - s.t < 100), { t: e.timeStamp, x: dx }]
    }

    const release = (e: PointerEvent) => {
      if (e.pointerId !== down.pointerId) return
      tracker.abort()
      if (!locked) return
      const recent = samples.filter((s) => e.timeStamp - s.t < 100)
      const [first, last] = [recent[0], recent.at(-1)]
      const speed = first && last && last.t > first.t ? (last.x - first.x) / (last.t - first.t) : 0
      const to = e.type === 'pointerup' && next ? swipeTarget(x, speed, width) : 0
      if (to) {
        // Se cambia de página ya, para que menú y pestañas respondan al soltar; lo que falta por
        // recorrer es solo animación, con la página anterior asomando por el otro lado.
        const leaving = latest.current.page!
        const scrolled = window.scrollY
        const gone: Peek = { page: leaving, side: -to as Side, top: -scrolled, height: viewHeight() + scrolled }
        flushSync(() => {
          latest.current.goTo(next!)
          setPeek(gone)
        })
        window.scrollTo(0, 0)
        pin()
        x += to * width
        place()
      }
      settle()
    }

    window.addEventListener('pointermove', move, { signal })
    window.addEventListener('pointerup', release, { signal })
    window.addEventListener('pointercancel', release, { signal })
  }

  // Un «atrás» a mitad de la animación puede traer de vuelta la página que se estaba yendo.
  const shown = page && peek && pageIndex(peek.page) !== pageIndex(page) ? peek : null
  return { main, peek: shown, onPointerDown }
}
