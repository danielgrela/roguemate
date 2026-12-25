import type { PieceSymbol } from 'chess.js'
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { BIOMES, buildIsland, buildIslet, type Biome } from '../lib/island.ts'
import type { Lesson, Unit } from '../lib/road.ts'
import { nextLesson, ROAD } from '../lib/road.ts'
import { Icon } from './Icon.tsx'
import { Piece } from './ui.tsx'

const STATUES: PieceSymbol[] = ['p', 'n', 'b', 'r', 'q', 'k']
const statueOf = (unit: number) => STATUES[unit % STATUES.length]

// El paisaje no cambia nunca: se calcula una vez por sesión.
let world: ReturnType<typeof buildIsland>[] | undefined
const islands = () => (world ??= ROAD.map((unit, u) => buildIsland(u, unit.lessons.length, statueOf(u))))

const palette = (b: Biome) => ({
  '--c-grass0': b.grass[0], '--c-grass1': b.grass[1], '--c-soil': b.soil, '--c-leaf': b.leaf, '--c-bloom': b.bloom,
  '--c-roof': b.roof, '--c-wall': b.wall, '--c-water': b.water, '--c-tile': b.tile,
}) as CSSProperties

function Block({ big }: { big?: boolean }) {
  return (
    <svg className="road-block" width={big ? 116 : 96} height={big ? 96 : 80} viewBox="-48 -28 96 80" aria-hidden="true">
      <path d="M-46 0L0 26V50L-46 24Z" className="face-left" />
      <path d="M46 0L0 26V50L46 24Z" className="face-right" />
      <path d="M0 -26L46 0L0 26L-46 0Z" className="top" />
      <path d="M0 -18L32 0L0 18L-32 0Z" className="inlay" />
    </svg>
  )
}

const Cloud = ({ x, y, size, slow }: { x: number; y: number; size: number; slow?: boolean }) => (
  <svg className={slow ? 'cloud slow' : 'cloud'} style={{ '--x': `${x}px`, top: y } as CSSProperties} width={size} viewBox="0 0 200 80" aria-hidden="true">
    <path d="M30 70a24 24 0 0 1 0-48 34 34 0 0 1 60-8 30 30 0 0 1 50 14 22 22 0 0 1 30 42Z" />
    <path className="belly" d="M30 70a24 24 0 0 1-22-16q30 10 62 2t58 4 60-6a22 22 0 0 1-18 16Z" />
  </svg>
)

const Land = memo(function Land({ unit, walked }: { unit: number; walked: number }) {
  const island = islands()[unit]
  const html = useMemo(() => ({ __html: island.land(walked) }), [island, walked])
  return <svg className="land" width="800" height={island.height} viewBox={`-400 0 800 ${island.height}`} aria-hidden="true" dangerouslySetInnerHTML={html} />
})

const Islet = memo(function Islet({ unit, side, top }: { unit: number; side: number; top: number }) {
  const html = useMemo(() => ({ __html: buildIslet(unit, statueOf(unit + 1)) }), [unit])
  return <svg className="land islet" style={{ '--x': `${side * 372}px`, top } as CSSProperties} width="190" height="240" viewBox="-95 -120 190 240" aria-hidden="true" dangerouslySetInnerHTML={html} />
})

function Region({ unit, index, done, next, onOpen, onLocked }: {
  unit: Unit
  index: number
  done: ReadonlySet<string>
  next?: Lesson
  onOpen: (lesson: Lesson) => void
  onLocked: (lesson: Lesson) => void
}) {
  const { lessons } = unit
  const island = islands()[index]
  const count = lessons.filter((l) => done.has(l.name)).length
  const reached = lessons.findIndex((l) => !done.has(l.name))
  // Con todas hechas, el camino dorado llega hasta la estatua.
  const walked = reached < 0 ? lessons.length + 1 : reached
  const complete = count === lessons.length
  const side = index % 2 ? 1 : -1
  // Entre todas las islas suman miles de trazos: solo se dibujan las que están cerca de la vista.
  const region = useRef<HTMLElement>(null)
  const [near, setNear] = useState(!!next && lessons.includes(next))
  useEffect(() => {
    const watcher = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { root: region.current!.parentElement, rootMargin: '900px 0px' })
    watcher.observe(region.current!)
    return () => watcher.disconnect()
  }, [])
  return (
    <section
      ref={region}
      className="region"
      style={{ ...palette(BIOMES[index]), '--air': BIOMES[index].air, '--air-next': BIOMES[(index + 1) % BIOMES.length].air, height: island.height } as CSSProperties}
    >
      {near && (
        <>
          <Cloud x={-330} y={150} size={170} slow />
          <Cloud x={300} y={island.height * 0.52} size={210} />
          <Islet unit={index} side={side} top={island.height * 0.3} />
          <Islet unit={(index + 3) % BIOMES.length} side={-side} top={island.height * 0.66} />
          <Land unit={index} walked={walked} />
          <Cloud x={island.mist.x} y={island.mist.y - 52} size={230} />
          <Cloud x={-island.mist.x} y={island.height - 110} size={150} slow />
        </>
      )}
      <header className="region-title">
        <h2>{unit.title}</h2>
        <p>{complete ? 'Unidad completada' : `${count} de ${lessons.length} lecciones`}</p>
      </header>
      <ol>
        {lessons.map((lesson, i) => {
          const state = done.has(lesson.name) ? 'done' : lesson === next ? 'next' : 'locked'
          const { x, y } = island.spots[i]
          return (
            <li key={lesson.name} className={state} style={{ '--x': `${x}px`, top: y } as CSSProperties}>
              <button
                aria-current={state === 'next' ? 'step' : undefined}
                onClick={() => (state === 'locked' ? onLocked(lesson) : onOpen(lesson))}
              >
                <Block big={state === 'next'} />
                <span className="road-mark">
                  {state === 'done' && <Icon name="check" size={28} />}
                  {state === 'next' && <Piece type="p" color="w" size={64} />}
                  {state === 'locked' && <Icon name="lock" size={22} />}
                </span>
                <span className="road-name">
                  {lesson.name}
                  <span className="sr-only">{state === 'done' ? ', aprendida' : state === 'locked' ? ', bloqueada' : ', siguiente lección'}</span>
                </span>
              </button>
            </li>
          )
        })}
      </ol>
      <span className={complete ? 'road-goal won' : 'road-goal'} style={{ '--x': `${island.goal.x}px`, top: island.goal.y } as CSSProperties}>
        <Block big />
        <Piece type={statueOf(index)} color={complete ? 'w' : 'flat'} size={104} />
      </span>
    </section>
  )
}

export function Road({ done, onOpen, onLocked }: {
  done: ReadonlySet<string>
  onOpen: (lesson: Lesson) => void
  onLocked: (lesson: Lesson) => void
}) {
  const next = nextLesson(done)
  const map = useRef<HTMLDivElement>(null)
  const [astray, setAstray] = useState(false)
  // Sin `scrollIntoView`: también movería la página entera, y el mapa puede montarse mientras asoma al deslizar.
  const find = (behavior: ScrollBehavior) => {
    const target = map.current?.querySelector('.next')
    if (!map.current || !target) return
    const view = map.current.getBoundingClientRect()
    const box = target.getBoundingClientRect()
    void map.current.scrollBy({ top: box.top + box.height / 2 - view.top - view.height / 2, behavior })
  }

  useLayoutEffect(() => { find('instant') }, [])
  useEffect(() => {
    const target = map.current?.querySelector('.next button')
    if (!target) return
    const watcher = new IntersectionObserver(([entry]) => setAstray(!entry.isIntersecting), { root: map.current })
    watcher.observe(target)
    return () => watcher.disconnect()
  }, [next])

  return (
    <div className="road">
      <div className="road-map" ref={map} tabIndex={-1}>
        {ROAD.map((unit, u) => <Region key={unit.title} unit={unit} index={u} done={done} next={next} onOpen={onOpen} onLocked={onLocked} />)}
      </div>
      {astray && (
        <button className="btn road-back" onClick={() => find(matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth')}>
          <Icon name="target" size={22} />Mi lección
        </button>
      )}
    </div>
  )
}
