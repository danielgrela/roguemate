import { memo } from 'react'

const ATLAS_COLS = 12
const ATLAS_ROWS = 12

export const ITEM_SPRITES = [
  // 0-35: relics
  'die', 'coffee', 'clover', 'horseshoe', 'hourglass', 'magnifier',
  'coin', 'moneybag', 'piggybank', 'pocketwatch', 'compass', 'mirror',
  'heart', 'bandage', 'firstaid', 'pill', 'syringe', 'poison',
  'manapotion', 'elixir', 'candle', 'matchbox', 'lantern', 'lightbulb',
  'battery', 'magnet', 'key', 'padlock', 'bell', 'whistle',
  'megaphone', 'dicecup', 'acecard', 'eightball', 'duck', 'paperplane',
  // 36-71: weapons
  'dagger', 'sword', 'axe', 'mace', 'crossbow', 'shield',
  'helmet', 'gauntlet', 'bomb', 'dynamite', 'beartrap', 'boomerang',
  'slingshot', 'shuriken', 'grapplinghook', 'whip', 'hammer', 'wrench',
  'scissors', 'sawblade', 'anvil', 'anchor', 'cannonball', 'knuckles',
  'boxingglove', 'bullseye', 'binoculars', 'telescope', 'periscope', 'radar',
  'stopwatch', 'metronome', 'scales', 'quill', 'inkbottle', 'scroll',
  // 72-107: magic
  'crystalball', 'eyeball', 'thirdeye', 'xrayglasses', 'glasses3d', 'monocle',
  'blindfold', 'crown', 'papercrown', 'jesterhat', 'wizardhat', 'tophat',
  'halo', 'devilhorns', 'skull', 'ghost', 'batwings', 'angelwings',
  'phoenixfeather', 'dragonegg', 'lightning', 'tornado', 'snowflake', 'fireball',
  'moon', 'sun', 'shootingstar', 'blackhole', 'ruby', 'diamond',
  'wand', 'spellbook', 'mysticcoin', 'voodoodoll', 'tarot', 'ring',
  // 108-143: misc
  'apple', 'chili', 'garlic', 'mushroom', 'tooth', 'fishbone',
  'cheese', 'teacup', 'sugarcube', 'icecube', 'brick', 'gear',
  'spring', 'paperclip', 'safetypin', 'button', 'spool', 'yarn',
  'sock', 'wingedboot', 'spider', 'scarab', 'owl', 'blackcat',
  'crow', 'snake', 'scorpion', 'octopus', 'turtleshell', 'rabbitfoot',
  'cactus', 'rose', 'trophy', 'medal', 'brasskey', 'radio',
] as const

export type SpriteName = (typeof ITEM_SPRITES)[number]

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
        backgroundPosition: `${xPct}% ${yPct}%`,
      }}
    />
  )
})
