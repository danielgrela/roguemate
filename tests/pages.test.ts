import { describe, expect, it } from 'vitest'
import { neighbour, pageFor, PAGES, swipeTarget, type Page } from '../src/lib/pages.ts'

const free: Page = { section: 'jugar', tab: 'free' }

describe('páginas', () => {
  it('recorre las pestañas y sigue con la sección vecina', () => {
    const trip: Page[] = [free]
    for (let next = neighbour(free, 1); next; next = neighbour(next, 1)) trip.push(next)
    expect(trip.map((p) => p.tab)).toEqual(PAGES.map((p) => p.tab))
    expect(neighbour({ section: 'mejoras', tab: 'upgrades' }, -1)).toEqual({ section: 'jugadas', tab: 'library' })
    expect(neighbour(free, -1)).toBeUndefined()
  })

  it('abre la pestaña que pide el enlace', () => {
    expect(pageFor('jugar', 'free')).toEqual({ section: 'jugar', tab: 'free' })
    expect(pageFor('jugar', 'semilla:ABC')).toEqual({ section: 'jugar', tab: 'roguelike' })
    expect(pageFor('problemas', 'daily')).toEqual({ section: 'problemas', tab: 'daily' })
    expect(pageFor('problemas')).toEqual({ section: 'problemas', tab: 'free' })
    expect(pageFor('jugadas', 'Siciliana')).toEqual({ section: 'jugadas', tab: 'library' })
    expect(pageFor('jugadas', encodeURIComponent('leccion:Italiana'))).toEqual({ section: 'jugadas', tab: 'road' })
    expect(pageFor('partida')).toBeNull()
  })

  it('sin pestaña en el enlace conserva la actual de la sección o abre la primera', () => {
    const items: Page = { section: 'mejoras', tab: 'items' }
    expect(pageFor('mejoras', undefined, items)).toBe(items)
    expect(pageFor('mejoras', undefined, free)).toEqual({ section: 'mejoras', tab: 'upgrades' })
    expect(pageFor('jugar', undefined, undefined, 'roguelike')).toEqual({ section: 'jugar', tab: 'roguelike' })
    expect(pageFor('jugar', undefined, undefined, 'calibration')).toEqual(free)
  })

  it('pasa de página con un gesto rápido o largo, y vuelve si no', () => {
    expect(swipeTarget(-40, -0.6, 390)).toBe(1)
    expect(swipeTarget(40, 0.6, 390)).toBe(-1)
    expect(swipeTarget(-200, 0, 390)).toBe(1)
    expect(swipeTarget(-60, 0, 390)).toBe(0)
    expect(swipeTarget(-200, 0.6, 390)).toBe(0)
    expect(swipeTarget(0, 1, 390)).toBe(0)
  })
})
