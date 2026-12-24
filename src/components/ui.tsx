import type { ReactNode } from 'react'
import { CLASS_INFO, type MoveClass } from '../lib/classify.ts'
import type { Rival } from '../lib/rogue.ts'

const ROLES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' } as const

export function Piece({ type, color = 'b', size = 40 }: { type: Rival['piece']; color?: 'w' | 'b'; size?: number }) {
  return (
    // Los estilos de las piezas apuntan a la etiqueta <piece> de Chessground, que React no reconoce.
    <span
      className="cg-wrap piece-icon"
      style={{ width: size, height: size }}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: `<piece class="${ROLES[type]} ${color === 'w' ? 'white' : 'black'}"></piece>` }}
    />
  )
}

export function Points({ value, big }: { value: number; big?: boolean }) {
  return (
    <span className={big ? 'points points-big' : 'points'}>
      <span className="points-coin" aria-hidden="true">!!</span>
      {value.toLocaleString('es-ES')}
      <span className="sr-only"> puntos</span>
    </span>
  )
}

export function ClassBadge({ cls }: { cls: MoveClass }) {
  const info = CLASS_INFO[cls]
  return (
    <span className="class-badge" style={{ background: info.color }} title={info.label} aria-label={info.label}>
      {info.symbol}
    </span>
  )
}

export function EvalBar({ white, label, flipped }: { white: number; label: string; flipped: boolean }) {
  const whiteLeads = white >= 50
  return (
    <div className={`eval-bar${flipped ? ' flipped' : ''}`} role="img" aria-label={`Evaluación ${label}`}>
      <div className="eval-white" style={{ '--white': `${Math.min(97, Math.max(3, white))}%` } as React.CSSProperties} />
      <span className={whiteLeads ? 'eval-label on-white' : 'eval-label on-black'}>{label}</span>
    </div>
  )
}

export function Dialog({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="overlay">
      <div className="dialog" role="dialog" aria-modal="true" aria-label={title}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  )
}
