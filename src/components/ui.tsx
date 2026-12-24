import type { Color, PieceSymbol } from 'chess.js'
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { CLASS_INFO, type MoveClass } from '../lib/classify.ts'
import { pieceSvg, silhouetteSvg } from '../lib/pieces.ts'
import { useProfile } from '../store/profile.ts'

export const Piece = memo(function Piece({ type, color = 'b', size = 40 }: { type: PieceSymbol; color?: Color | 'flat'; size?: number }) {
  const pieceSet = useProfile((p) => p.pieceSet)
  const html = useMemo(
    () => ({ __html: color === 'flat' ? silhouetteSvg(type) : pieceSvg(type, color, pieceSet) }),
    [type, color, pieceSet],
  )
  return <span className={`piece-art piece-${color}`} style={{ width: size, height: size }} aria-hidden="true" dangerouslySetInnerHTML={html} />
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

export function Tabs<T extends string>({ label, tabs, value, onChange }: {
  label: string
  tabs: readonly (readonly [id: T, name: string])[]
  value: T
  onChange: (id: T) => void
}) {
  return (
    <div className="tabs" role="group" aria-label={label}>
      {tabs.map(([id, name]) => (
        <button key={id} aria-pressed={value === id} onClick={() => onChange(id)}>{name}</button>
      ))}
    </div>
  )
}

/** Lo secundario va plegado; `now` enseña el valor actual para no tener que abrirlo. */
export function Fold({ title, now, children }: { title: string; now?: ReactNode; children: ReactNode }) {
  return (
    <details className="fold">
      <summary>{title}{now && <span className="fold-now">{now}</span>}</summary>
      <div className="fold-body">{children}</div>
    </details>
  )
}

/** Acción que borra progreso: pide confirmación en el mismo sitio. */
export function ConfirmLink({ label, question, onConfirm }: { label: string; question: string; onConfirm: () => void }) {
  const [asking, setAsking] = useState(false)
  if (!asking) return <button className="link" onClick={() => setAsking(true)}>{label}</button>
  return (
    <p className="confirm">
      {question}
      <button className="link" onClick={() => { setAsking(false); onConfirm() }}>Sí</button>
      <button className="link" autoFocus onClick={() => setAsking(false)}>No</button>
    </p>
  )
}

/** Sin `onClose` es una decisión obligatoria y no se puede cerrar. */
export function Sheet({ title, onClose, children }: { title: string; onClose?: () => void; children: ReactNode }) {
  const sheet = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    sheet.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current?.()
      if (e.key !== 'Tab' || !sheet.current) return
      const items = [...sheet.current.querySelectorAll<HTMLElement>('button:not(:disabled), summary, input, a[href]')]
        .filter((el) => el.offsetParent)
      const edge = e.shiftKey ? items[0] : items.at(-1)
      if (document.activeElement === edge || !sheet.current.contains(document.activeElement)) {
        e.preventDefault()
        ;(e.shiftKey ? items.at(-1) : items[0])?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      previous?.focus()
    }
  }, [])
  return (
    <div className="overlay" onClick={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={sheet}>
        <h1>{title}</h1>
        {children}
      </div>
    </div>
  )
}
