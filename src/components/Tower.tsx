import { memo, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { pieceSvg } from '../lib/pieces.ts'
import { rivalTierForElo } from '../lib/rivals.ts'
import { useProfile } from '../store/profile.ts'

// Torre isométrica cuya altura es el ELO: la cámara sigue a la cima y las plantas pasan por debajo.
const W = 70
const H = 35
/** Px de torre por punto de ELO. */
const SCALE = 1.6
const FLOOR = 100
const COURSE = 20
const FLOORS_IN_VIEW = 6

/** Cara iluminada y cara en sombra de cada planta; se repiten al pasar de la última. */
const COLORS = [
  ['#5aa39c', '#37706f'], ['#e57f66', '#b24c3a'], ['#f3c05a', '#c98d32'], ['#7196dc', '#4a69ae'], ['#a588d2', '#7558a4'], ['#7fb873', '#528550'],
] as const
/** Del amanecer junto al suelo a la noche clara de las alturas: un color cada 200 puntos. */
const SKIES = ['#ffd9c7', '#ffe3b3', '#dcefc4', '#c3ebdf', '#bfe2f6', '#c6d5fa', '#d5ccfa', '#ecc9ec']

const colorOf = (floor: number) => {
  const [l, d] = COLORS[floor % COLORS.length]
  return { '--l': l, '--d': d } as CSSProperties
}

/** Prisma de media base `w` cuyo techo está en `y`. */
function Prism({ x = 0, y, w, height, cls, style }: { x?: number; y: number; w: number; height: number; cls: string; style?: CSSProperties }) {
  const h = w / 2
  return (
    <g className={cls} style={style}>
      <path className="l" d={`M${x - w} ${y}L${x} ${y + h}V${y + h + height}L${x - w} ${y + height}Z`} />
      <path className="d" d={`M${x + w} ${y}L${x} ${y + h}V${y + h + height}L${x + w} ${y + height}Z`} />
      <path className="t" d={`M${x} ${y - h}L${x + w} ${y}L${x} ${y + h}L${x - w} ${y}Z`} />
    </g>
  )
}

/** Coloca un dibujo plano sobre una cara, a `u` (0–1) del borde exterior al canto central. */
const onFace = (side: 'l' | 'd', u: number, y: number) =>
  side === 'l' ? `matrix(1 0.5 0 1 ${-W + u * W} ${y + u * H})` : `matrix(1 -0.5 0 1 ${W - u * W} ${y + u * H})`

const ARCH = 'M-9 13V-5a9 9 0 0 1 18 0V13Z'
const SLIT = 'M-4 11V-8a4 4 0 0 1 8 0V11Z'

/** Tres fachadas que se alternan para que dos plantas seguidas no sean iguales. */
function Windows({ floor, y }: { floor: number; y: number }) {
  const variant = floor % 3
  const at = (side: 'l' | 'd', u: number, dy: number, d: string, lit = true) =>
    <path key={`${side}${u}${dy}`} className={lit ? 'window lit' : 'window'} transform={onFace(side, u, y + dy)} d={d} />
  if (variant === 0) return <>{at('l', 0.5, 0, ARCH)}{at('d', 0.3, 0, SLIT, false)}{at('d', 0.7, 0, SLIT)}</>
  if (variant === 1) return <>{at('l', 0.28, 0, SLIT)}{at('l', 0.72, 0, SLIT, false)}{at('d', 0.5, 0, ARCH)}</>
  return <>{at('l', 0.5, 0, ARCH, false)}{at('d', 0.5, 0, ARCH)}</>
}

function Floor({ floor, top }: { floor: number; top: number }) {
  const from = floor * FLOOR
  const to = Math.min(top, from + FLOOR)
  const y = -to * SCALE
  const height = (to - from) * SCALE
  let joints = ''
  for (let e = from + COURSE, row = 0; e < to; e += COURSE, row++) {
    const line = -e * SCALE
    joints += `M${-W} ${line}L0 ${line + H}L${W} ${line}`
    // Llagas a tresbolillo, como en un muro de verdad.
    for (const u of row % 2 ? [0.25, 0.75] : [0.5]) {
      for (const x of [-W + u * W, W - u * W]) joints += `M${x} ${line + u * H}v${COURSE * SCALE}`
    }
  }
  return (
    <g style={colorOf(floor)}>
      <Prism y={-from * SCALE - 10} w={W + 9} height={12} cls="ledge" />
      <path className="l" d={`M${-W} ${y}L0 ${y + H}v${height - 10}L${-W} ${y + height - 10}Z`} />
      <path className="d" d={`M${W} ${y}L0 ${y + H}v${height - 10}L${W} ${y + height - 10}Z`} />
      <path className="joints" d={joints} />
      {to - from > 76 && <Windows floor={floor} y={-(from + 56) * SCALE} />}
      {to - from > 26 && <text transform={onFace('l', 0.5, -from * SCALE - 25)}>{from}</text>}
    </g>
  )
}

const BACK: [number, number][] = [[0, -H], [-W / 2, -H / 2], [W / 2, -H / 2], [-W, 0], [W, 0]]
const FRONT: [number, number][] = [[-W / 2, H / 2], [W / 2, H / 2], [0, H]]

const CLOUD = 'M30 70a24 24 0 0 1 0-48 34 34 0 0 1 60-8 30 30 0 0 1 50 14 22 22 0 0 1 30 42Z'
/** Posición (en % del ancho), altura inicial, tamaño y cuánto se mueven al subir: las lejanas, menos. */
const CLOUDS = [[8, 60, 190, 0.5], [52, 300, 150, 0.35], [88, 170, 240, 0.8], [30, 520, 230, 0.7], [70, 610, 170, 0.45]] as const
const SKYLINE = [[40, 250, 26], [130, 160, 34], [250, 300, 22], [390, 120, 40], [540, 230, 28], [690, 310, 24], [800, 170, 36], [930, 270, 26]] as const
/** Trozos de bloque que saltan al acertar: ángulo de salida y tamaño. */
const SPARKS = [[-86, -96, 9], [-54, -140, 7], [-18, -164, 10], [26, -156, 7], [60, -128, 9], [92, -88, 7], [-104, -44, 6], [108, -40, 8]] as const

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** Va del valor anterior al nuevo frenando al final. */
function useGliding(value: number): number {
  const [shown, setShown] = useState(value)
  const current = useRef(value)
  useEffect(() => {
    const from = current.current
    if (from === value) return
    const start = performance.now()
    const duration = calm() ? 1 : 900
    let frame = requestAnimationFrame(function step(now) {
      const t = Math.min(1, Math.max(0, now - start) / duration)
      current.current = from + (value - from) * (1 - (1 - t) ** 3)
      setShown(current.current)
      if (t < 1) frame = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(frame)
  }, [value])
  return shown
}

const Skyline = memo(function Skyline() {
  return (
    <svg className="skyline" viewBox="0 0 1000 420" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      {SKYLINE.map(([x, y, w]) => (
        <g key={x}>
          <Prism x={x} y={y} w={w} height={420} cls="far" />
          <Prism x={x} y={y - 8} w={w * 1.16} height={12} cls="far" />
          {[[0, -0.5], [-1, 0], [1, 0], [0, 0.5]].map(([a, b]) => <Prism key={`${a}${b}`} x={x + a * w} y={y - 18 + b * w} w={w * 0.24} height={12} cls="far" />)}
        </g>
      ))}
    </svg>
  )
})

/** Escenario de Problemas. `mood` dispara el salto o el temblor cuando se decide un problema. */
export function Tower({ elo, mood }: { elo: number; mood?: 'up' | 'down' }) {
  const pieceSet = useProfile((p) => p.pieceSet)
  const top = useGliding(elo)
  const type = rivalTierForElo(elo).piece
  const piece = useMemo(() => ({ __html: pieceSvg(type, 'w', pieceSet) }), [type, pieceSet])
  const floor = Math.max(0, Math.ceil(top / FLOOR) - 1)
  const first = Math.max(0, floor - FLOORS_IN_VIEW)
  const y = -top * SCALE
  const merlon = ([x, dy]: [number, number]) => <Prism key={`${x},${dy}`} x={x} y={y - 34 + dy} w={13} height={20} cls="merlon" />

  return (
    <div className="tower-scene" style={{ '--air': SKIES[Math.min(SKIES.length - 1, Math.floor(elo / 200))] } as CSSProperties} aria-hidden="true">
      <Skyline />
      {CLOUDS.map(([x, start, size, depth], i) => (
        <svg key={x} className={i % 2 ? 'tower-cloud slow' : 'tower-cloud'} width={size} viewBox="0 0 200 80"
          // Al salir por abajo reaparecen por arriba: siempre hay nubes, se esté a la altura que se esté.
          style={{ left: `${x}%`, top: ((start + top * SCALE * depth) % 860) - 100 }}>
          <path d={CLOUD} />
        </svg>
      ))}
      <svg className="tower" viewBox="-150 -170 300 1100">
        <g transform={`translate(0 ${-y})`}>
          {first === 0 && <Prism y={0} w={136} height={26} cls="ground" />}
          {Array.from({ length: floor - first + 1 }, (_, i) => <Floor key={first + i} floor={first + i} top={top} />)}
          <g key={mood} className={mood && `crown ${mood}`} style={colorOf(floor)}>
            <Prism y={y - 14} w={W + 12} height={16} cls="ledge" />
            {BACK.map(merlon)}
            <ellipse className="shadow" cx="0" cy={y - 12} rx="30" ry="14" />
            <g className="climber">
              <svg x="-52" y={y - 104} width="104" height="104" viewBox="0 0 100 100" dangerouslySetInnerHTML={piece} />
            </g>
            {FRONT.map(merlon)}
          </g>
          {mood === 'up' && (
            <g className="sparks" transform={`translate(0 ${y - 30})`}>
              {SPARKS.map(([x, dy, w], i) => (
                <g key={x} style={{ '--x': `${x}px`, '--y': `${dy}px`, ...colorOf(i) } as CSSProperties}><Prism y={0} w={w} height={w} cls="merlon" /></g>
              ))}
            </g>
          )}
        </g>
      </svg>
    </div>
  )
}
