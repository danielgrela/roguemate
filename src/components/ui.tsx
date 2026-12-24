import type { Color, PieceSymbol } from 'chess.js'
import { memo, useMemo, type ReactNode } from 'react'
import { CLASS_INFO, type MoveClass } from '../lib/classify.ts'
import { pieceSvg, silhouetteSvg } from '../lib/pieces.ts'
import { useProfile } from '../store/profile.ts'

export const Piece = memo(function Piece({ type, color = 'b', size = 40 }: { type: PieceSymbol; color?: Color | 'flat'; size?: number }) {
  const pieceSet = useProfile((p) => p.pieceSet)
  const html = useMemo(
    () => ({ __html: color === 'flat' ? silhouetteSvg(type) : pieceSvg(type, color, pieceSet) }),
    [type, color, pieceSet],
  )
  return <span className="piece-art" style={{ width: size, height: size }} aria-hidden="true" dangerouslySetInnerHTML={html} />
})

export const Points = memo(function Points({ value, big }: { value: number; big?: boolean }) {
  return (
    <span className={big ? 'points points-big' : 'points'}>
      <span className="coin" aria-hidden="true">!!</span>
      {value.toLocaleString('es-ES')}
      <span className="sr-only"> fichas</span>
    </span>
  )
})

export const ClassBadge = memo(function ClassBadge({ cls }: { cls: MoveClass }) {
  const info = CLASS_INFO[cls]
  return <span className="class-badge" style={{ background: info.color }} title={info.label} aria-label={info.label}>{info.symbol}</span>
})

/** Barra fina sobre el tablero: la parte clara es la probabilidad de ganar de las blancas. */
export const EvalBar = memo(function EvalBar({ white, label, flipped }: { white: number; label: string; flipped: boolean }) {
  return (
    <div className={flipped ? 'eval flipped' : 'eval'} role="img" aria-label={`Evaluación ${label}`}>
      <i style={{ width: `${white}%` }} />
    </div>
  )
})

export function Sheet({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="overlay">
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <h1>{title}</h1>
        {children}
      </div>
    </div>
  )
}
