import { memo } from 'react'
import { ATLAS_COLS, ATLAS_ROWS, ITEM_SPRITES, type SpriteName } from '../lib/itemSprites.ts'

const SPRITE_INDEX = new Map<SpriteName, number>(ITEM_SPRITES.map((name, i) => [name, i]))

export const ItemSprite = memo(function ItemSprite({
  sprite,
  size = 36,
}: {
  sprite: SpriteName
  size?: number
}) {
  const idx = SPRITE_INDEX.get(sprite) ?? 0
  const col = idx % ATLAS_COLS
  const row = Math.floor(idx / ATLAS_COLS)
  const xPct = (col / (ATLAS_COLS - 1)) * 100
  const yPct = (row / (ATLAS_ROWS - 1)) * 100
  return (
    <span
      className="item-sprite"
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        backgroundImage: "url('./items-atlas.png')",
        backgroundSize: `${ATLAS_COLS * 100}% ${ATLAS_ROWS * 100}%`,
        backgroundPosition: `${xPct}% ${yPct}%`,
      }}
    />
  )
})
