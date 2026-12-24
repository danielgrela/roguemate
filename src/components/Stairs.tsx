import type { PieceSymbol } from 'chess.js'
import { memo, useEffect, useState } from 'react'
import { pieceSvg } from '../lib/pieces.ts'

// Escalera isométrica: un rellano de salida y ocho peldaños que se alejan en zigzag.
const HALF_W = 46
const HALF_H = 24
const RISE = 17
const COLUMNS = [0, 1, 2, 3, 2, 1, 0, 1, 2]
const FLOOR = 105

const at = (i: number) => ({ x: COLUMNS[i] * HALF_W, y: -i * (HALF_H + RISE) })
const UPCOMING: PieceSymbol[] = ['p', 'n', 'n', 'q', 'b', 'r', 'r', 'k']

function Standee({ type, color, size }: { type: PieceSymbol; color: 'w' | 'b'; size: number }) {
  const [svg] = useState(() => pieceSvg(type, color))
  return (
    <>
      <ellipse cx="0" cy="2" rx={size * 0.34} ry={size * 0.15} fill="#26304d" opacity="0.28" />
      <g className={color === 'b' ? 'dark-piece' : undefined} transform={`translate(${-size / 2} ${-size * 0.88})`}>
        <svg width={size} height={size} viewBox="0 0 100 100" dangerouslySetInnerHTML={{ __html: svg }} />
      </g>
    </>
  )
}

// Las puertas siguen la inclinación de la cara en la que están.
const door = (side: 'left' | 'right', y: number) => (
  <path className="door" transform={side === 'left' ? `matrix(1 ${HALF_H / HALF_W} 0 1 -34 ${y})` : `matrix(1 ${-HALF_H / HALF_W} 0 1 12 ${y})`}
    d="M0 44V13a11 11 0 0 1 22 0V44Z" />
)
const DOORS: Record<number, React.ReactNode> = { 0: door('right', 40), 3: door('right', 52), 6: door('left', 48), 8: door('right', 60) }

// Se recuerda entre pantallas para que, al volver de una victoria, se vea al peón subir.
let lastSeen = 0

interface Props {
  /** Peldaños superados: 0 es el rellano y 8 la cima. */
  position: number
  rival?: PieceSymbol
  fallen?: boolean
}

export const Stairs = memo(function Stairs({ position, rival, fallen }: Props) {
  const [shown, setShown] = useState(Math.min(lastSeen, position))
  useEffect(() => {
    lastSeen = position
    const t = setTimeout(() => setShown(position), 350)
    return () => clearTimeout(t)
  }, [position])
  const crowned = shown === 8
  const me = at(shown)

  return (
    <svg className="stairs" viewBox="-52 -412 242 520" role="img" aria-label={`Peldaño ${position} de 8`}>
      <defs>
        <linearGradient id="niebla" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--sky)" stopOpacity="0" />
          <stop offset="1" stopColor="var(--sky)" />
        </linearGradient>
      </defs>
      {COLUMNS.map((_, k) => {
        const i = COLUMNS.length - 1 - k
        const { x, y } = at(i)
        const boss = i === 4 || i === 8
        const type = i === position + 1 && rival ? rival : UPCOMING[i - 1]
        return (
          <g key={i} transform={`translate(${x} ${y})`}>
            <path d={`M${-HALF_W} 0L0 ${HALF_H}V${FLOOR - y}H${-HALF_W}Z`} className="face-left" />
            <path d={`M${HALF_W} 0L0 ${HALF_H}V${FLOOR - y}H${HALF_W}Z`} className="face-right" />
            {DOORS[i]}
            <path d={`M0 ${-HALF_H}L${HALF_W} 0L0 ${HALF_H}L${-HALF_W} 0Z`} className={boss ? 'top boss' : i % 2 ? 'top dark' : 'top light'} />
            {i > position && !fallen && <Standee key={type} type={type} color="b" size={boss ? 68 : 54} />}
          </g>
        )
      })}
      <rect x="-52" y="0" width="242" height="108" fill="url(#niebla)" />
      <g className={fallen ? 'me fallen' : 'me'} style={{ transform: `translate(${me.x}px, ${me.y}px)` }}>
        <Standee key={crowned ? 'q' : 'p'} type={crowned ? 'q' : 'p'} color="w" size={crowned ? 70 : 56} />
      </g>
    </svg>
  )
})

export const Pedestal = memo(function Pedestal({ type }: { type: PieceSymbol }) {
  return (
    <svg className="stairs" viewBox="-80 -110 160 215" aria-hidden="true">
      <defs>
        <linearGradient id="niebla-pedestal" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--sky)" stopOpacity="0" />
          <stop offset="0.88" stopColor="var(--sky)" />
        </linearGradient>
      </defs>
      <path d="M-60 0L0 31V110H-60Z" className="face-left" />
      <path d="M60 0L0 31V110H60Z" className="face-right" />
      <path d="M0 -31L60 0L0 31L-60 0Z" className="top dark" />
      <rect x="-80" y="25" width="160" height="90" fill="url(#niebla-pedestal)" />
      <g key={type} className="arrive"><Standee type={type} color="b" size={98} /></g>
    </svg>
  )
})
