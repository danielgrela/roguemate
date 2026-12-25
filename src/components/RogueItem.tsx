import type { ReactNode } from 'react'
import { QUALITY_INFO, rogueItemById, type RogueItem, type RogueItemId } from '../lib/roguelike.ts'
import { ItemSprite } from './ItemSprite.tsx'

const DURATION = { instant: 'un solo uso', match: 'dura esta partida', run: 'permanente' } as const

/** Calidad y duración por escrito: el color del marco solo las refuerza. */
export const itemMeta = (item: RogueItem) => `${QUALITY_INFO[item.quality].tag}, ${DURATION[item.scope]}`

export function ItemToken({ id, size = 48 }: { id: RogueItemId; size?: number }) {
  const item = rogueItemById(id)
  return (
    <span className="token sprite-token" style={{ borderColor: QUALITY_INFO[item.quality].color, width: size + 14, height: size + 14 }}>
      <ItemSprite sprite={item.sprite} size={size} />
    </span>
  )
}

export function ItemChoice({ id, note, disabled, onClick }: { id: RogueItemId; note?: ReactNode; disabled?: boolean; onClick: () => void }) {
  const item = rogueItemById(id)
  return (
    <button className="choice with-icon" disabled={disabled} onClick={onClick}>
      <ItemToken id={id} />
      <span>{item.name}<small>{item.text}</small><small className="meta">{itemMeta(item)}</small></span>
      {note && <span className="choice-note">{note}</span>}
    </button>
  )
}

export function ItemList({ items }: { items: readonly RogueItemId[] }) {
  return (
    <ul className="rules">
      {items.map((id, i) => {
        const item = rogueItemById(id)
        return <li key={i}><ItemSprite sprite={item.sprite} size={24} /><p><strong>{item.name}.</strong> {item.text}</p></li>
      })}
    </ul>
  )
}
