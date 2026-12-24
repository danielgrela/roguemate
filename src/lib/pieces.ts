import type { Color, PieceSymbol } from 'chess.js'

// Juego de piezas propio: siluetas planas partidas por la luz, que llega siempre desde la izquierda
// igual que en la escalera. Todas en un lienzo de 100 × 100 y simétricas, salvo el caballo.
const SHAPES: Record<PieceSymbol, string> = {
  p: '<circle cx="50" cy="33" r="16"/><path d="M50 40C62 50 56 66 72 81H28C44 66 38 50 50 40Z"/><rect x="34" y="47" width="32" height="8" rx="4"/><rect x="24" y="79" width="52" height="13" rx="5"/>',
  r: '<path d="M27 20a3 3 0 0 1 3-3h8v9h7v-9h10v9h7v-9h8a3 3 0 0 1 3 3v16a8 8 0 0 1-8 8H35a8 8 0 0 1-8-8Z"/><path d="M36 42H64L70 81H30Z"/><rect x="22" y="79" width="56" height="13" rx="5"/>',
  b: '<circle cx="50" cy="13" r="6"/><path d="M50 17C66 28 70 40 64 49C61 54 39 54 36 49C30 40 34 28 50 17Z"/><path d="M42 52H58C58 67 64 74 72 81H28C36 74 42 67 42 52Z"/><rect x="33" y="50" width="34" height="8" rx="4"/><rect x="22" y="79" width="56" height="13" rx="5"/>',
  n: '<path d="M32 82C32 67 51 62 50 48C45 53 39 52 35 57C31 62 24 61 20 55C18 51 21 47 23 43C27 32 34 24 44 20L46 9L55 18C74 23 80 46 72 82Z"/><rect x="22" y="79" width="56" height="13" rx="5"/>',
  q: '<circle cx="18" cy="29" r="5.5"/><circle cx="38" cy="18" r="5.5"/><circle cx="62" cy="18" r="5.5"/><circle cx="82" cy="29" r="5.5"/><path d="M18 30L34 47L38 19L50 42L62 19L66 47L82 30L71 65H29Z"/><path d="M34 66H66L73 81H27Z"/><rect x="28" y="61" width="44" height="8" rx="4"/><rect x="21" y="79" width="58" height="13" rx="5"/>',
  k: '<path d="M46 6h8v7h7v8h-7v12h-8V21h-7v-8h7Z"/><path d="M50 33C58 22 82 27 78 45C76 55 68 58 67 65H33C32 58 24 55 22 45C18 27 42 22 50 33Z"/><path d="M34 66H66L73 81H27Z"/><rect x="29" y="62" width="42" height="8" rx="4"/><rect x="21" y="79" width="58" height="13" rx="5"/>',
}

const DETAILS: Partial<Record<PieceSymbol, string>> = {
  b: '<path d="M55 27L47 39" fill="none" stroke-width="4.5" stroke-linecap="round"/>',
  n: '<circle cx="42" cy="34" r="3.2" stroke="none"/>',
}

export type PieceSetId = 'classic' | 'wood' | 'minimal'

export interface PieceSetMeta {
  id: PieceSetId
  name: string
  cost: number
}

export const PIECE_SETS: readonly PieceSetMeta[] = [
  { id: 'classic', name: 'Clásico', cost: 0 },
  { id: 'wood', name: 'Madera', cost: 180 },
  { id: 'minimal', name: 'Minimal', cost: 280 },
]

const PALETTES: Record<PieceSetId, {
  ink: string
  strokeWidth: number
  w: { light: string; shade: string; detail: string }
  b: { light: string; shade: string; detail: string }
}> = {
  classic: {
    ink: '#26304d',
    strokeWidth: 6,
    w: { light: '#ffffff', shade: '#d9dfee', detail: '#26304d' },
    b: { light: '#46527c', shade: '#333d62', detail: '#c9d2f0' },
  },
  wood: {
    ink: '#3a2414',
    strokeWidth: 6,
    w: { light: '#fff6e4', shade: '#e3cba6', detail: '#5c3b20' },
    b: { light: '#7a4b2a', shade: '#58331a', detail: '#f2d9b8' },
  },
  minimal: {
    ink: '#151b2d',
    strokeWidth: 3.5,
    w: { light: '#fdfdfd', shade: '#eef2f7', detail: '#151b2d' },
    b: { light: '#232c43', shade: '#192033', detail: '#9eb0d6' },
  },
}

let ids = 0

export function pieceSvg(type: PieceSymbol, color: Color, setId: PieceSetId = 'classic'): string {
  const pal = PALETTES[setId] ?? PALETTES.classic
  const { light, shade, detail } = pal[color]
  // Los id de clip son globales al documento cuando el SVG va incrustado.
  const id = `luz${ids++}`
  const shapes = SHAPES[type]
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><clipPath id="${id}"><rect x="50" width="50" height="100"/></clipPath>` +
    `<g fill="${pal.ink}" stroke="${pal.ink}" stroke-width="${pal.strokeWidth}" stroke-linejoin="round">${shapes}</g>` +
    `<g fill="${light}">${shapes}</g><g fill="${shade}" clip-path="url(#${id})">${shapes}</g>` +
    `<g fill="${detail}" stroke="${detail}">${DETAILS[type] ?? ''}</g></svg>`
  )
}

const SILHOUETTES: Partial<Record<PieceSymbol, string>> = {}

export function silhouetteSvg(type: PieceSymbol): string {
  return (SILHOUETTES[type] ??= `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" fill="currentColor">${SHAPES[type]}</svg>`)
}

const ROLES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' } as const

/** Chessground pinta las piezas con fondos CSS; se generan aquí para tener un único dibujo de cada una. */
export function installBoardPieces(setId: PieceSetId = 'classic') {
  let style = document.getElementById('chessrun-pieces') as HTMLStyleElement | null
  if (!style) {
    style = document.createElement('style')
    style.id = 'chessrun-pieces'
    document.head.append(style)
  }
  style.textContent = (['w', 'b'] as const)
    .flatMap((color) =>
      (Object.keys(ROLES) as PieceSymbol[]).map(
        (type) =>
          `.cg-wrap piece.${ROLES[type]}.${color === 'w' ? 'white' : 'black'}{background-image:url("data:image/svg+xml,${encodeURIComponent(pieceSvg(type, color, setId))}")}`,
      ),
    )
    .join('')
}
