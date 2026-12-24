import { memo, useEffect, useRef } from 'react'
import { figurine } from '../lib/chess.ts'
import type { MoveClass } from '../lib/classify.ts'
import { ClassBadge } from './ui.tsx'

interface Props {
  sans: string[]
  blackStarts?: boolean
  classes?: (MoveClass | undefined)[]
  /** Índice de la jugada seleccionada (−1 = posición inicial). */
  current: number
  onSelect?: (index: number) => void
}

export const MoveList = memo(function MoveList({ sans, blackStarts, classes, current, onSelect }: Props) {
  const list = useRef<HTMLOListElement>(null)
  useEffect(() => {
    const el = list.current
    const active = el?.querySelector<HTMLElement>('.active')
    if (!el || !active) return
    // Se desplaza solo la lista: scrollIntoView movería también la página en el móvil.
    el.scrollTo({
      top: active.offsetTop - el.clientHeight / 2,
      left: active.offsetLeft - el.clientWidth / 2,
    })
  }, [current, sans.length])

  const offset = blackStarts ? 1 : 0
  const rows = Math.ceil((sans.length + offset) / 2)
  const cell = (index: number) => {
    if (index < 0 || index >= sans.length) return <span className="move">{index < 0 ? '…' : ''}</span>
    const cls = classes?.[index]
    const content = (
      <>
        {cls && <ClassBadge cls={cls} />}
        {figurine(sans[index])}
      </>
    )
    const name = index === current ? 'move active' : 'move'
    return onSelect
      ? <button className={name} onClick={() => onSelect(index)} aria-current={index === current}>{content}</button>
      : <span className={name}>{content}</span>
  }
  return (
    <ol className="moves" ref={list}>
      {Array.from({ length: rows }, (_, r) => (
        <li key={r}>
          <span className="move-number">{r + 1}.</span>
          {cell(r * 2 - offset)}
          {cell(r * 2 + 1 - offset)}
        </li>
      ))}
    </ol>
  )
})
